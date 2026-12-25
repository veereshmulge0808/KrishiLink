import uuid
import hashlib
import hmac
import secrets
from datetime import date, datetime, timezone, timedelta
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from app.core.clock import IST, ist_today
from app.config import settings
from app.models.order import Order, OrderItem
from app.models.user import Buyer
from app.models.crop import Crop
from app.models.hub import Hub
from app.models.stock import StockLedger
from app.models.payment import Payment
from app.models.platform import AuditLog
from app.models.enums import OrderStatus, PaymentDirection, PaymentMode, PaymentStatus, LedgerReason, StopStatus, TripStatus, UserRole
from app.models.trip import Trip, TripStop
from app.models.user import User
from app.schemas.order import OrderCreate, DeliveryItemReport
from app.services.stock_service import get_hub_physical_stock, lock_hub_inventory
from app.services.audit_service import audit
from app.services.pricing_service import quoted_prices
from app.services.settings_service import fee_rate, get_setting, get_time_setting
from app.core.exceptions import NotFoundException, OutOfStockException, CutoffPassedException, KrishiLinkException, ForbiddenException, BusinessRuleException, ConflictException

MAX_WRONG_DELIVERY_CODES = 5


def get_locked_price_paise(db: Session, crop: Crop, today: date) -> int:
    """The published price the buyer was quoted, in paise per kg. Never a made-up default."""
    published = quoted_prices(db, [crop.id], today).get(crop.id)
    if published is None:
        raise ConflictException(f"No published price is available for {crop.name_en}")
    return int(round(float(published.reference) * 100))


def _delivery_fee_paise(db: Session, total_kg: float) -> int:
    return int(round(total_kg * fee_rate(db, total_kg)))


def create_buyer_order(
    db: Session,
    buyer_id: uuid.UUID,
    data: OrderCreate,
    idempotency_key: Optional[str] = None,
    *,
    checkout_quote_date: date | None = None,
) -> Order:
    # 1. Idempotency check
    if idempotency_key:
        existing = db.query(Order).filter(Order.idempotency_key == idempotency_key).with_for_update().first()
        if existing:
            if existing.buyer_id != buyer_id:
                raise ConflictException("Idempotency key is not available")
            return existing

    buyer = db.query(Buyer).filter(Buyer.user_id == buyer_id).first()
    if not buyer:
        raise NotFoundException("Buyer profile", buyer_id)

    delivery_hub_id = data.delivery_hub_id or buyer.delivery_hub_id
    if delivery_hub_id:
        hub = db.query(Hub).filter(Hub.id == delivery_hub_id).first()
        if not hub:
            raise NotFoundException("Delivery Hub", delivery_hub_id)

    today = ist_today()
    is_same_day = data.delivery_date == today

    # 2. Cutoff validation for next-day orders
    if data.delivery_date > today:
        now_utc = datetime.now(timezone.utc)
        cutoff_dt = datetime.combine(
            data.delivery_date - timedelta(days=1),
            get_time_setting(db, "order_cutoff_time"),
            tzinfo=IST,
        )
        if now_utc >= cutoff_dt:
            raise CutoffPassedException(
                cutoff_time=f"D-1 {get_setting(db, 'order_cutoff_time')} IST",
                action="placing next-day orders"
            )

    order_id = uuid.uuid4()
    total_qty = 0.0
    subtotal_paise = 0
    order_items: List[OrderItem] = []

    # 3. Item processing & atomic physical stock verification
    for item_data in data.items:
        crop = db.query(Crop).filter(Crop.id == item_data.crop_id, Crop.active == True).first()
        if not crop:
            raise NotFoundException("Crop", item_data.crop_id)

        if item_data.qty_kg < crop.min_order_kg:
            raise KrishiLinkException(
                status_code=400,
                code="MIN_ORDER_QTY_NOT_MET",
                message=f"Minimum order for {crop.name_en} is {crop.min_order_kg} kg (requested: {item_data.qty_kg} kg)",
                details={"crop": crop.name_en, "min_order_kg": float(crop.min_order_kg)}
            )

        # For same-day orders, verify actual physical stock in the serving hub
        if is_same_day:
            if not delivery_hub_id:
                raise KrishiLinkException(
                    status_code=400,
                    code="HUB_REQUIRED",
                    message="Delivery hub must be specified for same-day delivery stock checks"
                )
            lock_hub_inventory(db, delivery_hub_id)
            physical_stock = get_hub_physical_stock(db, delivery_hub_id, crop.id)
            if physical_stock < item_data.qty_kg:
                raise OutOfStockException(
                    crop_name=crop.name_en,
                    available_kg=physical_stock,
                    requested_kg=item_data.qty_kg
                )

        price_locked = get_locked_price_paise(db, crop, checkout_quote_date or today)
        item_subtotal = int(round(price_locked * item_data.qty_kg))
        subtotal_paise += item_subtotal
        total_qty += item_data.qty_kg

        order_item = OrderItem(
            order_id=order_id,
            crop_id=crop.id,
            qty_kg=item_data.qty_kg,
            confirmed_kg=0 if checkout_quote_date is not None and not is_same_day else item_data.qty_kg,
            price_per_kg_locked=price_locked
        )
        order_items.append(order_item)

    delivery_fee_paise = _delivery_fee_paise(db, total_qty)
    total_paise = subtotal_paise + delivery_fee_paise

    initial_status = OrderStatus.CONFIRMED if is_same_day else OrderStatus.PLACED

    order = Order(
        id=order_id,
        buyer_id=buyer_id,
        delivery_hub_id=delivery_hub_id,
        delivery_date=data.delivery_date,
        slot_start=data.slot_start,
        slot_end=data.slot_end,
        status=initial_status,
        subtotal=subtotal_paise,
        delivery_fee=delivery_fee_paise,
        total=total_paise,
        payment_mode=data.payment_mode,
        delivery_address=data.delivery_address,
        idempotency_key=idempotency_key
    )
    delivery_code = _new_delivery_code()
    order.delivery_code_hash = _delivery_code_hash(delivery_code)
    order.delivery_code = delivery_code

    db.add(order)
    if checkout_quote_date is not None:
        db.add(Payment(party_id=buyer_id, direction=PaymentDirection.IN, amount=total_paise,
                       status=PaymentStatus.PENDING, order_id=order_id))
    for oi in order_items:
        db.add(oi)

    # For same-day orders, immediately record the stock deduction in the ledger
    if is_same_day and delivery_hub_id:
        for item_data in data.items:
            ledger_entry = StockLedger(
                hub_id=delivery_hub_id,
                crop_id=item_data.crop_id,
                delta_kg=-item_data.qty_kg,
                reason=LedgerReason.SALE,
                ref_type="order",
                ref_id=order_id
            )
            db.add(ledger_entry)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if idempotency_key:
            existing = db.query(Order).filter(Order.idempotency_key == idempotency_key).first()
            if existing:
                if existing.buyer_id != buyer_id:
                    raise ConflictException("Idempotency key is not available")
                return existing
        raise
    db.refresh(order)
    return order


def _new_delivery_code() -> str:
    return f"{secrets.randbelow(10_000):04d}"


def _delivery_code_hash(code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()


def _wrong_codes(db: Session, order: Order) -> int:
    """Wrong delivery codes entered since the buyer last asked for a new one."""
    rows = db.query(AuditLog.id).filter(AuditLog.entity == "order", AuditLog.entity_id == order.id)
    renewed = rows.filter(AuditLog.action == "order.new_code").order_by(AuditLog.id.desc()).limit(1).scalar() or 0
    return rows.filter(AuditLog.action == "order.wrong_code", AuditLog.id > renewed).count()


def _check_delivery_code(db: Session, order: Order, actor: User, code: str) -> None:
    locked = "Too many wrong codes. Ask the buyer to get a new code on their order page"
    wrong = _wrong_codes(db, order)
    if wrong >= MAX_WRONG_DELIVERY_CODES:
        raise ConflictException(locked)
    if order.delivery_code_hash and hmac.compare_digest(order.delivery_code_hash, _delivery_code_hash(code)):
        return
    audit(db, actor, "order.wrong_code", "order", order.id)
    db.commit()  # keep the count although this request fails
    left = MAX_WRONG_DELIVERY_CODES - wrong - 1
    if left == 0:
        raise ConflictException(locked)
    raise BusinessRuleException(f"This delivery code is wrong. {left} {'try' if left == 1 else 'tries'} left")


def _refund(db: Session, order: Order, amount: int) -> None:
    """Money to give back to the buyer. It stays PENDING until it has been sent."""
    db.add(Payment(party_id=order.buyer_id, direction=PaymentDirection.OUT, amount=amount,
                   status=PaymentStatus.PENDING, order_id=order.id))


def _bill_accepted_kg(db: Session, order: Order, actor: User) -> None:
    """The buyer pays only for the kg they accepted, and for the same share of the delivery fee."""
    sent = sum(float(item.confirmed_kg if item.confirmed_kg is not None else item.qty_kg) for item in order.items)
    accepted = sum(float(item.delivered_kg) for item in order.items)
    if accepted >= sent - 1e-6:
        return
    before = {"total": order.total}
    order.subtotal = sum(int(round((item.price_per_kg_locked or 0) * float(item.delivered_kg))) for item in order.items)
    order.delivery_fee = int(round((order.delivery_fee or 0) * accepted / sent))
    order.total = order.subtotal + order.delivery_fee

    refund = 0
    for payment in db.query(Payment).filter_by(order_id=order.id, direction=PaymentDirection.IN).all():
        if payment.status == PaymentStatus.SUCCESS:
            refund += max(0, payment.amount - order.total)
        elif payment.status == PaymentStatus.PENDING:
            payment.amount = order.total
            if order.total == 0:
                payment.status = PaymentStatus.FAILED  # nothing accepted, so nothing to pay
    if refund:
        _refund(db, order, refund)
    audit(db, actor, "order.bill_accepted", "order", order.id, before,
          {"total": order.total, "accepted_kg": accepted, "refund": refund})


def confirm_order_delivery(
    db: Session,
    *,
    order_id: uuid.UUID,
    actor: User,
    otp: str,
    items: list[DeliveryItemReport],
    trip_stop: TripStop | None = None,
) -> Order:
    order = db.query(Order).filter(Order.id == order_id).with_for_update().first()
    if not order:
        raise NotFoundException("Order", order_id)
    if actor.role == UserRole.BUYER and order.buyer_id != actor.id:
        raise ForbiddenException("Buyer may only confirm their own delivery")
    if actor.role == UserRole.DRIVER:
        trip = db.query(Trip).filter(Trip.id == trip_stop.trip_id).first() if trip_stop is not None else None
        if trip_stop is None or trip_stop.buyer_order_id != order.id or trip_stop.type.value != "DELIVERY" or not trip or trip.driver_id != actor.id:
            raise ForbiddenException("Driver is not assigned to this delivery")
    elif order.status != OrderStatus.OUT_FOR_DELIVERY:
        raise ConflictException("Delivery confirmation is only available once the order is out for delivery")
    _check_delivery_code(db, order, actor, otp)
    if not items:
        raise BusinessRuleException("Verified delivered quantities are required")

    if trip_stop is None:
        trip_stop = (
            db.query(TripStop).join(Trip)
            .filter(TripStop.buyer_order_id == order.id, Trip.status == TripStatus.STARTED,
                    TripStop.status.notin_([StopStatus.COMPLETED, StopStatus.SKIPPED]))
            .first()
        )

    expected = {item.crop_id: item for item in order.items}
    reported = {item.crop_id: item for item in items}
    if len(reported) != len(items) or set(reported) != set(expected):
        raise BusinessRuleException("Report one delivered quantity for every ordered crop, without duplicates")
    for crop_id, line in reported.items():
        ordered_line = expected[crop_id]
        delivered = float(line.received_kg)
        rejected = float(line.rejected_kg)
        maximum = float(ordered_line.confirmed_kg if ordered_line.confirmed_kg is not None else ordered_line.qty_kg)
        if delivered + rejected > maximum + 1e-6:
            raise BusinessRuleException(f"Delivered and rejected quantity exceeds the confirmed quantity for crop {crop_id}")
        if order.status == OrderStatus.DELIVERED and (float(ordered_line.delivered_kg or 0) != delivered or float(ordered_line.rejected_kg or 0) != rejected):
            raise ConflictException("Order was already confirmed with different quantities")

    if order.status != OrderStatus.DELIVERED:
        if order.status not in (OrderStatus.ASSIGNED, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CONFIRMED, OrderStatus.PLACED):
            raise ConflictException(f"Order cannot be delivered from status {order.status.value}")
        for crop_id, line in reported.items():
            order_line = expected[crop_id]
            order_line.delivered_kg = line.received_kg
            order_line.rejected_kg = line.rejected_kg
            order_line.reject_reason = line.reason
        _bill_accepted_kg(db, order, actor)
        order.status = OrderStatus.DELIVERED
    if trip_stop is not None and trip_stop.status != StopStatus.COMPLETED:
        if actor.role == UserRole.DRIVER and trip_stop.status not in (StopStatus.ARRIVED, StopStatus.IN_PROGRESS):
            raise ConflictException("Delivery stop must be arrived before confirmation")
        trip_stop.status = StopStatus.COMPLETED
        trip_stop.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(order)
    return order


def renew_delivery_code(db: Session, order: Order, actor: User) -> str:
    """
    Give the buyer a new code, which also unlocks a delivery after too many wrong codes.

    Only the hash is stored, so an old code cannot be shown again.
    """
    if order.status in (OrderStatus.DELIVERED, OrderStatus.CANCELLED):
        raise ConflictException("This order no longer needs a delivery code")
    code = _new_delivery_code()
    order.delivery_code_hash = _delivery_code_hash(code)
    audit(db, actor, "order.new_code", "order", order.id)
    db.commit()
    return code


def allocate_order(db: Session, order_id: uuid.UUID, actor: User, confirmed: dict[uuid.UUID, float],
                   payment_reference: Optional[str]) -> Order:
    """
    Confirm how much of each crop will be delivered, and record that the buyer has paid.

    The order becomes CONFIRMED, which makes it ready for dispatch. The total follows the confirmed kg.
    """
    order = db.query(Order).filter(Order.id == order_id).with_for_update().first()
    if not order:
        raise NotFoundException("Order", order_id)
    if order.status != OrderStatus.PLACED:
        raise ConflictException(f"Only new orders can be allocated (this one is {order.status.value})")
    lines = {item.crop_id: item for item in order.items}
    if set(confirmed) != set(lines):
        raise BusinessRuleException("Give a confirmed quantity for every crop in the order")
    for crop_id, kg in confirmed.items():
        if not 0 <= kg <= float(lines[crop_id].qty_kg) + 1e-6:
            raise BusinessRuleException("Confirmed quantity must be between zero and the ordered quantity")
    if sum(confirmed.values()) <= 0:
        raise BusinessRuleException("Nothing is confirmed. Cancel the order instead")

    payment = (
        db.query(Payment)
        .filter_by(order_id=order.id, direction=PaymentDirection.IN)
        .order_by(Payment.created_at.desc())
        .first()
    )
    reference = (payment_reference or "").strip()
    unpaid = payment is not None and payment.status != PaymentStatus.SUCCESS
    if unpaid and order.payment_mode == PaymentMode.PREPAID and not reference:
        raise BusinessRuleException("Record the buyer's payment reference before allocating a prepaid order")

    before = {"status": order.status, "total": order.total}
    for crop_id, kg in confirmed.items():
        lines[crop_id].confirmed_kg = kg
    order.subtotal = sum(int(round((lines[c].price_per_kg_locked or 0) * kg)) for c, kg in confirmed.items())
    # The rate stays the one the buyer ordered at, even when we can bring less than they asked for
    ordered = sum(float(item.qty_kg) for item in order.items)
    order.delivery_fee = int(round((order.delivery_fee or 0) * sum(confirmed.values()) / ordered))
    order.total = order.subtotal + order.delivery_fee
    order.status = OrderStatus.CONFIRMED
    if unpaid:
        payment.amount = order.total
        if reference:
            payment.status, payment.gateway_ref = PaymentStatus.SUCCESS, reference[:80]
    audit(db, actor, "order.allocate", "order", order.id, before,
          {"status": order.status, "total": order.total, "confirmed_kg": sum(confirmed.values()),
           "payment_reference": reference or None})
    db.commit()
    db.refresh(order)
    return order


def cancel_order(db: Session, order: Order, actor: User) -> Order:
    """Cancel an order that is not on a vehicle yet, and undo its stock and payment effects."""
    if order.status not in (OrderStatus.PLACED, OrderStatus.CONFIRMED):
        raise ForbiddenException(f"Cannot cancel order in status '{order.status.value}'")
    return_order_stock(db, order, actor)
    for payment in db.query(Payment).filter_by(order_id=order.id, direction=PaymentDirection.IN).all():
        if payment.status == PaymentStatus.PENDING:
            payment.status = PaymentStatus.FAILED
        elif payment.status == PaymentStatus.SUCCESS:
            _refund(db, order, payment.amount)
    audit(db, actor, "order.cancel", "order", order.id, {"status": order.status}, {"status": "CANCELLED"})
    order.status = OrderStatus.CANCELLED
    db.commit()
    return order


def _order_stock(db: Session, order: Order) -> dict[tuple[uuid.UUID, uuid.UUID], float]:
    """Net kg this order has taken out of each hub, by crop."""
    taken: dict[tuple[uuid.UUID, uuid.UUID], float] = {}
    for row in db.query(StockLedger).filter_by(ref_type="order", ref_id=order.id).all():
        key = (row.hub_id, row.crop_id)
        taken[key] = taken.get(key, 0.0) - float(row.delta_kg)
    return {key: kg for key, kg in taken.items() if kg > 1e-6}


def record_order_shipped(db: Session, order: Order, origin_hub_id: Optional[uuid.UUID], actor: User) -> None:
    """Take the confirmed kg out of the hub when the delivery vehicle leaves. Same-day orders already did."""
    if _order_stock(db, order):
        return
    hub_id = origin_hub_id or order.delivery_hub_id
    if hub_id is None:
        raise BusinessRuleException("Choose the hub this delivery leaves from")
    hub = lock_hub_inventory(db, hub_id)
    for item in order.items:
        kg = float(item.confirmed_kg if item.confirmed_kg is not None else item.qty_kg)
        if kg <= 0:
            continue
        available = get_hub_physical_stock(db, hub_id, item.crop_id)
        if available + 1e-6 < kg:
            raise ConflictException(
                f"{hub.name} has {available:g} kg of {item.crop.name_en} in stock, but this delivery needs {kg:g} kg. "
                "Record the hub weigh-in first"
            )
        db.add(StockLedger(hub_id=hub_id, crop_id=item.crop_id, delta_kg=-kg, reason=LedgerReason.SALE,
                           ref_type="order", ref_id=order.id, created_by=actor.id))
    db.flush()


def return_order_stock(db: Session, order: Order, actor: User) -> None:
    for (hub_id, crop_id), kg in _order_stock(db, order).items():
        db.add(StockLedger(hub_id=hub_id, crop_id=crop_id, delta_kg=kg, reason=LedgerReason.RETURN,
                           ref_type="order", ref_id=order.id, created_by=actor.id))
    db.flush()
