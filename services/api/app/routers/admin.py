import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.core.clock import ist_today
from app.database import get_db
from app.models.user import User, Farmer
from app.models.hub import Hub
from app.models.crop import Crop
from app.models.order import Order, OrderItem
from app.models.listing import FarmerListing
from app.models.trip import Trip, TripStop
from app.models.payment import Payment, Settlement
from app.models.platform import Setting
from app.models.pricing import PublishedPrice
from app.models.enums import UserRole, OrderStatus, ListingStatus, TripStatus, PaymentDirection, PaymentStatus
from app.schemas.admin import (
    AdminOverviewResponse, AdminSettingsResponse, AdminSettingsUpdate, MarkPaidRequest, PublishPricesRequest,
)
from app.schemas.order import AdminOrderResponse, AllocateOrderRequest
from app.schemas.settlement import SettlementResponse, SettlementsResponse
from app.core.dependencies import require_roles
from app.core.exceptions import NotFoundException
from app.routers.driver import trip_detail
from app.routers.orders import buyer_order_response
from app.services.audit_service import audit
from app.services.insight_service import list_alerts, operations_summary, receivables
from app.services.order_service import allocate_order, cancel_order
from app.services.pricing_service import crops_without_price, day_trade, order_fees, promised_crops, publish_prices
from app.services.refund_service import list_refunds, mark_refund_sent, refund_out
from app.services.settings_service import check_fee_steps, get_settings, validate_settings
from app.services.settlement_service import (
    approve_settlement, calculate_settlements, mark_settlement_paid, payout_references,
)
from app.services.trip_service import last_known_location

router = APIRouter(prefix="/admin", tags=["Admin Control Tower"])


def _settlement_out(s: Settlement, utr: Optional[str] = None) -> dict:
    return SettlementResponse.from_record(s, utr).model_dump(mode="json")


def _admin_order(db: Session, order: Order) -> AdminOrderResponse:
    crops = {item.crop_id: item.crop.name_en for item in order.items}
    response = AdminOrderResponse(
        **buyer_order_response(db, order).model_dump(exclude={"delivery_code"}),
        buyer_name=order.buyer.business_name,
        buyer_phone=order.buyer.user.phone,
        delivery_hub_name=order.delivery_hub.name if order.delivery_hub else None,
        payment_reference=db.query(Payment.gateway_ref).filter_by(
            order_id=order.id, direction=PaymentDirection.IN, status=PaymentStatus.SUCCESS).limit(1).scalar(),
    )
    for item in response.items:
        item.crop_name = crops[item.crop_id]
    return response


@router.get("/settlements", response_model=SettlementsResponse)
def list_settlements(current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)), db: Session = Depends(get_db)):
    items = db.query(Settlement).order_by(Settlement.settle_date.desc()).all()
    references = payout_references(db)
    return {"items": [_settlement_out(item, references.get(item.id)) for item in items], "total": len(items)}


@router.post("/settlements/{settlement_id}/mark-paid", response_model=SettlementResponse)
def mark_settlement_record_paid(settlement_id: uuid.UUID, data: MarkPaidRequest, current_user: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    """Record a payout already sent by bank or UPI, with its reference number."""
    return _settlement_out(mark_settlement_paid(db, settlement_id, current_user, data.reference), data.reference)


@router.get("/refunds", response_model=dict)
def api_refunds(_: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    """Money to give back to buyers, and what was already sent."""
    items = list_refunds(db)
    return {"items": items, "total": len(items)}


@router.post("/refunds/{refund_id}/mark-sent", response_model=dict)
def api_mark_refund_sent(refund_id: uuid.UUID, data: MarkPaidRequest, current_user: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    """Record a refund already sent by bank or UPI, with its reference number."""
    return refund_out(db, mark_refund_sent(db, refund_id, current_user, data.reference))


@router.get("/receivables")
def api_receivables(_: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    return receivables(db)


@router.get("/alerts")
def api_alerts(_: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    items = list_alerts(db, ist_today())
    return {"items": items, "total": len(items)}


@router.get("/prices", response_model=dict)
def api_published_prices(
    day: Optional[date] = Query(None, alias="date"),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Prices already published for a day, and the crops that still need one. Default day: tomorrow.

    Every crop shows what is ordered and listed for the day. ``fees`` is what these orders pay us.
    """
    day = day or ist_today() + timedelta(days=1)
    trade, promised = day_trade(db, day), promised_crops(db, day)
    nothing = {"ordered_kg": 0, "ordered_price": None, "listed_kg": 0}
    rows = db.query(PublishedPrice, Crop).join(Crop, Crop.id == PublishedPrice.crop_id).filter(PublishedPrice.date == day).all()
    items = [{
        "crop_id": crop.id, "slug": crop.slug, "name_en": crop.name_en, "name_kn": crop.name_kn, "published_at": price.published_at, "override_reason": price.override_reason,
        **{name: round(float(getattr(price, name)) * 100) for name in ("low", "high", "reference")},  # paise
        **trade.get(crop.id, nothing), "can_go_down": crop.id not in promised,
    } for price, crop in rows]
    missing = [{**row, **trade.get(row["crop_id"], nothing)} for row in crops_without_price(db, day)]
    return {"date": day, "items": items, "total": len(items), "missing": missing, "fees": order_fees(db, day)}


@router.post("/prices")
def api_publish_prices(data: PublishPricesRequest, current_user: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    """Publish the price range buyers and farmers see. Default day: tomorrow."""
    price_date = data.date or ist_today() + timedelta(days=1)
    rows = publish_prices(db, current_user, price_date, data.items)
    return {"date": price_date, "published": len(rows)}


@router.post("/settlements/calculate", response_model=SettlementsResponse)
def calculate_settlement_records(settle_date: date = Query(...), current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)), db: Session = Depends(get_db)):
    items = calculate_settlements(db, settle_date)
    return {"items": [_settlement_out(item) for item in items], "total": len(items)}


@router.post("/settlements/{settlement_id}/approve", response_model=SettlementResponse)
def approve_settlement_record(settlement_id: uuid.UUID, current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)), db: Session = Depends(get_db)):
    return _settlement_out(approve_settlement(db, settlement_id, current_user))


@router.get("/overview", response_model=AdminOverviewResponse)
def api_admin_overview(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    today = ist_today()

    active_orders_count = db.query(Order).filter(
        Order.status.in_([OrderStatus.PLACED, OrderStatus.CONFIRMED, OrderStatus.ASSIGNED, OrderStatus.OUT_FOR_DELIVERY])
    ).count()

    total_kg_ordered = db.query(func.coalesce(func.sum(OrderItem.qty_kg), 0.0)).join(Order).filter(
        Order.status != OrderStatus.CANCELLED
    ).scalar()

    total_kg_collected = db.query(func.coalesce(func.sum(FarmerListing.est_kg), 0.0)).filter(
        FarmerListing.status == ListingStatus.COLLECTED
    ).scalar()

    active_trips_count = db.query(Trip).filter(
        Trip.status.in_([TripStatus.ASSIGNED, TripStatus.ACKNOWLEDGED, TripStatus.STARTED])
    ).count()

    hubs_count = db.query(Hub).filter(Hub.active == True).count()

    return AdminOverviewResponse(
        active_orders=active_orders_count,
        total_kg_ordered=float(total_kg_ordered),
        total_kg_collected=float(total_kg_collected),
        active_trips=active_trips_count,
        hubs_count=hubs_count,
        **operations_summary(db, today),
        critical_alerts=[alert for alert in list_alerts(db, today) if alert.severity in ("critical", "high")],
    )


@router.get("/dispatch/pool", response_model=dict)
def api_dispatch_pool(
    date: Optional[date] = Query(None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db),
    upcoming: bool = False,
):
    target_date = date or ist_today()

    # Eligible listings ready for collection
    listings = db.query(FarmerListing).filter(
        FarmerListing.listing_date >= target_date if upcoming else FarmerListing.listing_date == target_date,
        FarmerListing.status.in_([ListingStatus.ELIGIBLE, ListingStatus.INELIGIBLE]) if upcoming else FarmerListing.status == ListingStatus.ELIGIBLE,
    ).all()

    pickup_stops = []
    for l in listings:
        farmer = db.query(Farmer).filter(Farmer.user_id == l.farmer_id).first()
        crop = db.query(Crop).filter(Crop.id == l.crop_id).first()
        loc = farmer.location if farmer else {}
        pickup_stops.append({
            "listing_id": l.id,
            "id": l.id,
            "listing_date": l.listing_date,
            "created_at": l.created_at,
            "status": l.status,
            "min_kg_applied": float(l.min_kg_applied) if l.min_kg_applied is not None else None,
            "farmer_id": l.farmer_id,
            "farmer_name": farmer.user.name if farmer else None,
            "nearest_hub_id": farmer.nearest_hub_id if farmer else None,
            "crop_id": l.crop_id,
            "crop_name": crop.name_en if crop else None,
            "est_kg": float(l.est_kg),
            "village": farmer.village if farmer else None,
            "location": loc,
            "ready_by": l.ready_by
        })

    # Orders for last-mile delivery. PLACED orders still need payment and allocation.
    orders = db.query(Order).filter(
        Order.delivery_date >= target_date if upcoming else Order.delivery_date == target_date,
        Order.status.in_([OrderStatus.PLACED, OrderStatus.CONFIRMED])
    ).order_by(Order.delivery_date, Order.slot_start).all()

    return {
        "date": str(target_date),
        "pending_pickups": pickup_stops,
        "pending_deliveries": [
            {**_admin_order(db, order).model_dump(mode="json"), "order_id": str(order.id), "item_count": len(order.items)}
            for order in orders
        ],
    }


@router.get("/orders", response_model=dict)
def api_admin_orders(
    date: Optional[date] = Query(None),
    status: Optional[OrderStatus] = Query(None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    q = db.query(Order)
    if date:
        q = q.filter(Order.delivery_date == date)
    if status:
        q = q.filter(Order.status == status)
    orders = q.order_by(Order.created_at.desc()).all()

    items = [
        {**_admin_order(db, order).model_dump(mode="json"), "total_paise": order.total, "item_count": len(order.items)}
        for order in orders
    ]
    return {"items": items, "total": len(items)}


@router.post("/orders/{order_id}/allocate", response_model=AdminOrderResponse)
def api_allocate_order(order_id: uuid.UUID, data: AllocateOrderRequest, current_user: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    """Confirm payment and the quantity of each crop. The order is then ready for dispatch."""
    confirmed = {item.crop_id: item.confirmed_kg for item in data.items}
    return _admin_order(db, allocate_order(db, order_id, current_user, confirmed, data.payment_reference))


@router.post("/orders/{order_id}/cancel", response_model=AdminOrderResponse)
def api_admin_cancel_order(order_id: uuid.UUID, current_user: User = Depends(require_roles(UserRole.ADMIN)), db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).with_for_update().first()
    if order is None:
        raise NotFoundException("Order", order_id)
    return _admin_order(db, cancel_order(db, order, current_user))


@router.get("/trips", response_model=dict)
def api_admin_trips(
    status: Optional[TripStatus] = Query(None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db),
    detail: bool = False,
    limit: int = Query(200, ge=1, le=500),
):
    q = db.query(Trip)
    if status:
        q = q.filter(Trip.status == status)
    trips = q.order_by(Trip.created_at.desc()).limit(limit).all() if detail else q.order_by(Trip.created_at.desc()).all()
    if detail:
        return {"items": [trip_detail(trip).model_dump(mode="json") for trip in trips], "total": len(trips)}

    items = []
    for t in trips:
        items.append({
            "id": t.id,
            "type": t.type,
            "status": t.status,
            "driver_id": t.driver_id,
            "vehicle_id": t.vehicle_id,
            "origin_hub_id": t.origin_hub_id,
            "dest_hub_id": t.dest_hub_id,
            "planned_km": float(t.planned_km) if t.planned_km else None,
            "stop_count": len(t.stops),
            "created_at": t.created_at
        })
    return {"items": items, "total": len(items)}


@router.get("/map/live", response_model=dict)
def api_admin_map_live(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    hubs = db.query(Hub).filter(Hub.active == True).all()
    hub_markers = []
    for h in hubs:
        loc = h.location or {}
        hub_markers.append({
            "id": h.id,
            "name": h.name,
            "type": h.type,
            "lat": loc.get("lat"),
            "lng": loc.get("lng")
        })

    active_trips = db.query(Trip).filter(
        Trip.status.in_([TripStatus.ASSIGNED, TripStatus.STARTED])
    ).all()
    vehicles = []
    for t in active_trips:
        v = t.vehicle
        position = last_known_location(db, t)
        if position is None:
            continue  # no GPS report yet, so there is nothing true to draw
        vehicles.append({
            "trip_id": t.id,
            "vehicle_id": t.vehicle_id,
            "reg_no": v.reg_no if v else "",
            **position,
        })

    return {
        "hubs": hub_markers,
        "vehicles": vehicles
    }


@router.get("/settings", response_model=AdminSettingsResponse)
def api_get_settings(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    return AdminSettingsResponse(settings=get_settings(db))


@router.put("/settings", response_model=AdminSettingsResponse)
def api_update_settings(
    data: AdminSettingsUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    values = validate_settings(data.settings)
    current = get_settings(db)
    check_fee_steps({**current, **values})
    before = {key: value for key, value in current.items() if key in values}
    for k, v in values.items():
        rec = db.query(Setting).filter(Setting.key == k).first()
        if not rec:
            rec = Setting(key=k, value=v, updated_by=current_user.id)
            db.add(rec)
        else:
            rec.value = v
            rec.updated_by = current_user.id
            rec.updated_at = datetime.now(timezone.utc)
    audit(db, current_user, "settings.update", "settings", None, before, values)
    db.commit()
    return api_get_settings(current_user=current_user, db=db)
