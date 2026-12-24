"""Control Tower figures and alerts, worked out from recorded data only."""
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.clock import IST
from app.models.base import utc_now
from app.models.crop import Crop
from app.models.enums import (
    ListingStatus, OrderStatus, PaymentDirection, PaymentStatus, StockStatus, StopStatus, StopType, TripStatus,
)
from app.models.hub import Hub
from app.models.listing import FarmerListing, PickupReceipt
from app.models.order import Order
from app.models.payment import Payment, Settlement
from app.models.platform import Incident
from app.models.pricing import PublishedPrice
from app.models.stock import HubStockStatus
from app.models.trip import HubReceipt, Trip, TripStop
from app.schemas.admin import AlertOut
from app.services.settings_service import get_setting

_SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=IST).astimezone(timezone.utc)


def operations_summary(db: Session, today: date) -> dict:
    orders = db.query(Order).filter(Order.delivery_date == today, Order.status != OrderStatus.CANCELLED).all()
    collected = (
        db.query(func.coalesce(func.sum(PickupReceipt.kg_received), 0))
        .filter(PickupReceipt.recorded_at >= _day_start(today)).scalar()
    )
    since = _day_start(today - timedelta(days=30))
    delivered = (
        db.query(TripStop.arrived_at, TripStop.completed_at, Order.delivery_date, Order.slot_end)
        .join(Order, Order.id == TripStop.buyer_order_id)
        .filter(TripStop.type == StopType.DELIVERY, TripStop.status == StopStatus.COMPLETED,
                TripStop.completed_at >= since, Order.slot_end.isnot(None))
        .all()
    )
    on_time = sum(
        _aware(arrived or done) <= datetime.combine(day, slot_end, tzinfo=IST)
        for arrived, done, day, slot_end in delivered
    )
    received, rejected = db.query(
        func.coalesce(func.sum(HubReceipt.kg_hub), 0), func.coalesce(func.sum(HubReceipt.reject_kg), 0)
    ).filter(HubReceipt.recorded_at >= since).one()
    return {
        "orders_today": len(orders),
        "order_value_today": sum(order.total or 0 for order in orders),
        "kg_collected_today": float(collected),
        "on_time_pct": round(100 * on_time / len(delivered), 1) if delivered else None,
        "deliveries_measured": len(delivered),
        "wastage_pct": round(100 * float(rejected) / float(received), 1) if received else None,
    }


def list_alerts(db: Session, today: date) -> list[AlertOut]:
    now = utc_now()
    alerts: list[AlertOut] = []

    def add(kind: str, severity: str, key, title: str, message: str, at: datetime | None = None,
            entity: str | None = None, action: tuple[str, str] | None = None) -> None:
        alerts.append(AlertOut(
            id=f"{kind}:{key}", type=kind, severity=severity, title=title, message=message,
            timestamp=_aware(at) if at else now, entity_id=str(key), entity_type=entity,
            action_label=action[0] if action else None, action_route=action[1] if action else None,
        ))

    for incident in db.query(Incident).filter(Incident.resolved.is_(False)).all():
        add("INCIDENT", "critical", incident.id, f"Incident: {incident.type.title()}", incident.notes or "No details given",
            incident.created_at, "trip", ("Open trip", f"/admin/trips/{incident.trip_id}") if incident.trip_id else None)

    waiting = db.query(Order).filter(Order.status == OrderStatus.PLACED, Order.delivery_date >= today).all()
    for order in waiting:
        urgent = order.delivery_date <= today + timedelta(days=1)
        add("ORDER", "high" if urgent else "medium", order.id, f"Order waiting: {order.buyer.business_name}",
            f"Confirm payment and quantities for delivery on {order.delivery_date:%d %b}.",
            order.created_at, "order", ("Open orders", "/admin/orders"))

    late_cutoff = now - timedelta(minutes=15)
    for trip in db.query(Trip).filter(Trip.status.in_([TripStatus.ASSIGNED, TripStatus.ACKNOWLEDGED])).all():
        if trip.planned_start and _aware(trip.planned_start) < late_cutoff:
            add("DELAY", "high", trip.id, "Trip has not started",
                f"{trip.driver.user.name or 'The driver'} was due to start at {_aware(trip.planned_start).astimezone(IST):%H:%M}.",
                trip.planned_start, "trip", ("Open trip", f"/admin/trips/{trip.id}"))

    tolerance = float(get_setting(db, "variance_tolerance_pct"))
    crops = dict(db.query(Crop.id, Crop.name_en).all())
    recent = db.query(HubReceipt).filter(HubReceipt.recorded_at >= now - timedelta(days=2), HubReceipt.kg_driver.isnot(None))
    for row in recent.all():
        if not row.kg_driver:
            continue
        gap = 100 * (float(row.kg_hub) - float(row.kg_driver)) / float(row.kg_driver)
        if abs(gap) > tolerance:
            add("VARIANCE", "high", row.id, f"Weight difference: {crops.get(row.crop_id, 'crop')}",
                f"Driver recorded {float(row.kg_driver):g} kg, hub weighed {float(row.kg_hub):g} kg ({gap:+.1f}%).",
                row.recorded_at, "trip", ("Open trip", f"/admin/trips/{row.trip_id}") if row.trip_id else None)

    marks = (
        db.query(HubStockStatus, Hub.name).join(Hub, Hub.id == HubStockStatus.hub_id)
        .filter(HubStockStatus.status.in_([StockStatus.OUT, StockStatus.LOW]), Hub.active.is_(True)).all()
    )
    for mark, hub_name in marks:
        out = mark.status == StockStatus.OUT
        add("STOCK_OUT" if out else "STOCK_LOW", "medium" if out else "low", f"{mark.hub_id}:{mark.crop_id}",
            f"{crops.get(mark.crop_id, 'Crop')} {'is out' if out else 'is low'} at {hub_name}",
            "Request a transfer or plan a collection.", mark.set_at, "hub", ("Open transfers", "/admin/transfers"))

    small = db.query(FarmerListing).filter(
        FarmerListing.listing_date >= today, FarmerListing.status == ListingStatus.INELIGIBLE).count()
    if small:
        add("THRESHOLD_WARNING", "low", "listings", f"{small} listing{'s' if small > 1 else ''} below the minimum weight",
            "Group them with a nearby pickup, or ask the farmer to bring them to the hub.", None, "farmer",
            ("Open dispatch", "/admin/dispatch"))

    refunds = db.query(Payment).filter(
        Payment.direction == PaymentDirection.OUT, Payment.status == PaymentStatus.PENDING, Payment.order_id.isnot(None)).all()
    cancelled = {row.id for row in db.query(Order.id).filter(
        Order.id.in_([refund.order_id for refund in refunds]), Order.status == OrderStatus.CANCELLED)}
    for refund in refunds:
        why = "it was cancelled after payment" if refund.order_id in cancelled else "the buyer did not accept everything"
        add("PAYMENT", "high", refund.id, "Refund due",
            f"Return ₹{refund.amount / 100:,.2f} for order {str(refund.order_id)[:8]}: {why}.",
            refund.created_at, "order", ("Open payments", "/admin/payments"))
    unpaid = db.query(Settlement).filter(Settlement.status.in_(["DRAFT", "APPROVED"]), Settlement.settle_date < today).count()
    if unpaid:
        add("PAYMENT", "high", "settlements", f"{unpaid} farmer payout{'s' if unpaid > 1 else ''} pending",
            "Farmers are promised payment the day after pickup.", None, "farmer", ("Open payments", "/admin/payments"))

    never_priced = db.query(Crop.id).filter(
        Crop.active.is_(True), Crop.id.notin_(db.query(PublishedPrice.crop_id))).count()
    if never_priced:
        add("PRICING", "medium", "new-crops", f"{never_priced} new crop{'s' if never_priced > 1 else ''} without a price",
            "Buyers cannot order until you set the first price.", None, None, ("Open pricing", "/admin/pricing"))
    active = db.query(Crop.id).filter(Crop.active.is_(True)).count() - never_priced
    current = db.query(PublishedPrice.crop_id).filter(PublishedPrice.date >= today).distinct().count()
    if current < active:
        add("PRICING", "medium", "prices", f"{active - current} of {active} crops have no current price",
            "Buyers see an older price until a new one is published.", None, None, ("Open pricing", "/admin/pricing"))

    alerts.sort(key=lambda a: (_SEVERITY_ORDER[a.severity], -a.timestamp.timestamp()))
    return alerts


def receivables(db: Session) -> dict:
    """Unpaid buyer money by age. Paise."""
    buckets = {"0_7": 0, "8_15": 0, "16_30": 0, "over_30": 0}
    rows = db.query(Payment).filter(Payment.direction == PaymentDirection.IN, Payment.status == PaymentStatus.PENDING).all()
    for payment in rows:
        age = (utc_now() - _aware(payment.created_at)).days
        buckets["0_7" if age <= 7 else "8_15" if age <= 15 else "16_30" if age <= 30 else "over_30"] += payment.amount
    return {"buckets": buckets, "total": sum(buckets.values()), "count": len(rows)}
