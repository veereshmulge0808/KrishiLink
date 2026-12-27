"""
Driver and dispatch router.

Driver routes   : /driver/me/*  (role=driver)
Admin routes    : /admin/drivers/*, /admin/assign, /admin/trips/*  (role=admin)
Shared lifecycle: /trips/{id}/*  (driver or admin)
"""
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session, object_session

from app.database import get_db
from app.core.dependencies import get_current_user, require_roles
from app.core.exceptions import ConflictException, ForbiddenException, NotFoundException
from app.models.user import Driver, Farmer, User
from app.models.listing import FarmerListing
from app.models.hub import HubStaff
from app.models.enums import UserRole, TripStatus, TripType, StopStatus, TransferStatus
from app.models.trip import HubReceipt, TransferRequest
from app.schemas.trip import (
    TripSummary, TripDetail, TripStopOut,
    AssignTripIn, DriverAvailableOut,
    ArriveStopIn, ReceiptIn, ReceiptOut,
    DeliverStopIn, SkipStopIn, HubReceiveIn,
    DutyUpdate, LocationPingIn,
)
from app.services import route_line, trip_service
from app.services.settings_service import get_setting

router = APIRouter(tags=["Dispatch & Driver"])

# ─────────────────────────── DRIVER ENDPOINTS ────────────────────────────────

def _driver_profile(db: Session, user: User) -> dict:
    driver = db.get(Driver, user.id)
    if driver is None:
        raise NotFoundException("Driver profile", user.id)
    vehicle = driver.vehicle
    return {
        "licence_no": driver.licence_no, "on_duty": driver.on_duty,
        "home_hub_name": driver.home_hub.name if driver.home_hub else None,
        "vehicle": {"reg_no": vehicle.reg_no, "type": vehicle.type, "capacity_kg": float(vehicle.capacity_kg)}
        if vehicle else None,
    }


@router.get("/driver/me")
def get_driver_profile(db: Session = Depends(get_db), current_user: User = Depends(require_roles(UserRole.DRIVER))):
    return _driver_profile(db, current_user)


@router.put("/driver/me/duty")
def set_duty(data: DutyUpdate, db: Session = Depends(get_db), current_user: User = Depends(require_roles(UserRole.DRIVER))):
    """Drivers switch duty on and off. Licence, vehicle and hub are managed by the operations team."""
    profile = _driver_profile(db, current_user)
    db.get(Driver, current_user.id).on_duty = data.on_duty
    db.commit()
    return {**profile, "on_duty": data.on_duty}


@router.get("/driver/me/trips", response_model=List[TripDetail])
def get_my_trips(
    active: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.DRIVER))
):
    """The driver's trips, newest first. active=true gives unfinished trips, active=false finished ones."""
    return [trip_detail(trip) for trip in trip_service.get_driver_trips(db, current_user.id, active)]


@router.get("/driver/me/trips/{trip_id}", response_model=TripDetail)
def get_my_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.DRIVER))
):
    trip = trip_service.get_trip_or_404(db, trip_id)
    trip_service.assert_driver_owns_trip(trip, current_user.id)
    return trip_detail(trip)


@router.post("/driver/location", status_code=status.HTTP_204_NO_CONTENT)
def post_location(
    payload: LocationPingIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.DRIVER))
):
    trip_service.record_location_ping(
        db,
        trip_id=payload.trip_id,
        driver_id=current_user.id,
        lat=payload.lat,
        lng=payload.lng,
        speed_kmh=payload.speed_kmh,
        heading=payload.heading,
        accuracy_m=payload.accuracy_m,
        client_ts=payload.ts,
    )


# ─────────────────────────── ADMIN ENDPOINTS ─────────────────────────────────

@router.get("/admin/drivers/available", response_model=List[DriverAvailableOut])
def list_available_drivers(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN))
):
    return trip_service.list_available_drivers(db)


@router.post("/admin/assign", response_model=TripDetail, status_code=status.HTTP_201_CREATED)
def assign_trip(
    payload: AssignTripIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN))
):
    trip = trip_service.create_and_assign_trip(
        db,
        admin_user_id=current_user.id,
        driver_user_id=payload.driver_user_id,
        vehicle_id=payload.vehicle_id,
        trip_type=payload.type,
        origin_hub_id=payload.origin_hub_id,
        dest_hub_id=payload.dest_hub_id,
        planned_start=payload.planned_start,
        planned_km=payload.planned_km,
        planned_minutes=payload.planned_minutes,
        stops_data=[stop.model_dump(exclude_none=True) for stop in payload.stops],
    )
    return trip_detail(trip)


@router.get("/admin/trips/{trip_id}", response_model=TripDetail)
def admin_get_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN))
):
    trip = trip_service.get_trip_or_404(db, trip_id)
    return trip_detail(trip)


@router.post("/admin/trips/{trip_id}/cancel", response_model=TripSummary)
def cancel_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN))
):
    """Cancel a trip that has not started. Its pickups and orders go back to the dispatch pool."""
    return _trip_to_summary(trip_service.transition_trip(db, trip_id, TripStatus.CANCELLED, current_user))


@router.post("/admin/trips/{trip_id}/hub-receive", status_code=status.HTTP_201_CREATED)
def hub_receive(
    trip_id: uuid.UUID,
    hub_id: uuid.UUID,
    payload: HubReceiveIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN))
):
    from app.models.enums import UserRole
    from app.models.trip import Trip
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, hub_id)):
        raise ForbiddenException("Hub staff may only receive stock at an assigned hub")
    if not trip or trip.dest_hub_id != hub_id:
        raise ForbiddenException("Hub must match the assigned trip destination")
    if trip.status != TripStatus.AT_HUB:
        raise ForbiddenException("Trip must reach the assigned hub before weigh-in")
    if trip.type != TripType.FIRST_MILE or not any(
        row.crop_id == payload.crop_id and row.farmer_confirmed
        for stop in trip.stops if stop.status == StopStatus.COMPLETED for row in stop.receipts
    ):
        raise ConflictException("Hub weigh-in requires a completed pickup for this crop")
    receipt = trip_service.hub_receive(
        db,
        trip_id=trip_id,
        hub_id=hub_id,
        crop_id=payload.crop_id,
        kg_hub=payload.kg_hub,
        kg_driver=payload.kg_driver,
        grade_a_kg=payload.grade_a_kg,
        grade_b_kg=payload.grade_b_kg,
        reject_kg=payload.reject_kg,
        actor=current_user,
    )
    return {"id": str(receipt.id), "kg_hub": float(receipt.kg_hub)}


# ───────────────────────── TRIP LIFECYCLE (shared) ───────────────────────────

@router.get("/trips/{trip_id}/route")
def trip_route(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """The road ahead of the vehicle as [lat, lng] points. Buyers and farmers get only the part to their own address."""
    return route_line.route_ahead(db, trip_service.get_trip_or_404(db, trip_id), current_user)


@router.post("/trips/{trip_id}/acknowledge", response_model=TripSummary)
def acknowledge_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = trip_service.transition_trip(db, trip_id, TripStatus.ACKNOWLEDGED, current_user)
    return _trip_to_summary(trip)


@router.post("/trips/{trip_id}/start", response_model=TripSummary)
def start_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = trip_service.transition_trip(db, trip_id, TripStatus.STARTED, current_user)
    return _trip_to_summary(trip)


@router.post("/trips/{trip_id}/reached-hub", response_model=TripSummary)
def reached_hub(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = trip_service.get_trip_or_404(db, trip_id)
    if current_user.role == UserRole.DRIVER:
        trip_service.assert_driver_owns_trip(trip, current_user.id)
    if trip.type == TripType.FIRST_MILE and any(
        stop.status not in (StopStatus.COMPLETED, StopStatus.SKIPPED) for stop in trip.stops
    ):
        raise ConflictException("Resolve the remaining pickup stops before reaching the hub")
    trip = trip_service.transition_trip(db, trip_id, TripStatus.AT_HUB, current_user)
    return _trip_to_summary(trip)


@router.post("/trips/{trip_id}/return", response_model=TripSummary)
def return_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = trip_service.get_trip_or_404(db, trip_id)
    if current_user.role == UserRole.DRIVER:
        trip_service.assert_driver_owns_trip(trip, current_user.id)
    if trip.type == TripType.FIRST_MILE:
        collected = {receipt.crop_id for stop in trip.stops for receipt in stop.receipts}
        weighed = {row.crop_id for row in db.query(HubReceipt).filter_by(trip_id=trip.id)}
        if collected - weighed:
            raise ConflictException("Complete hub weigh-in before returning this trip")
    if trip.type == TripType.LAST_MILE and any(
        stop.status not in (StopStatus.COMPLETED, StopStatus.SKIPPED) for stop in trip.stops
    ):
        raise ConflictException("Deliver or skip the remaining stops before returning")
    if trip.type == TripType.TRANSFER and db.query(TransferRequest).filter(
        TransferRequest.trip_id == trip.id, TransferRequest.status != TransferStatus.RECEIVED,
    ).first():
        raise ConflictException("Complete measured transfer receipt before returning this trip")
    trip = trip_service.transition_trip(db, trip_id, TripStatus.RETURNED, current_user)
    return _trip_to_summary(trip)


@router.post("/trips/{trip_id}/close", response_model=TripSummary)
def close_trip(
    trip_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    trip = trip_service.transition_trip(db, trip_id, TripStatus.CLOSED, current_user)
    return _trip_to_summary(trip)


# ───────────────────────── STOP LIFECYCLE ────────────────────────────────────

@router.post("/trips/{trip_id}/stops/{stop_id}/arrive", response_model=TripStopOut)
def arrive_stop(
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    payload: ArriveStopIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    stop = trip_service.arrive_stop(
        db, trip_id, stop_id,
        lat=payload.lat, lng=payload.lng, accuracy_m=payload.accuracy_m,
        actor=current_user,
        admin_override=payload.admin_override,
        override_reason=payload.override_reason,
    )
    return _stop_to_out(stop)


@router.post("/trips/{trip_id}/stops/{stop_id}/receipt", response_model=ReceiptOut, status_code=status.HTTP_201_CREATED)
def receipt_stop(
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    payload: ReceiptIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    receipt, is_dup = trip_service.record_receipt(
        db, trip_id, stop_id,
        crop_id=payload.crop_id,
        kg_received=payload.kg_received,
        client_event_id=payload.client_event_id,
        actor=current_user,
        grade=payload.grade,
        listing_id=payload.listing_id,
        farmer_confirmed=payload.farmer_confirmed,
        photo_url=payload.photo_url,
    )
    return ReceiptOut(
        id=receipt.id,
        trip_stop_id=receipt.trip_stop_id,
        crop_id=receipt.crop_id,
        kg_received=float(receipt.kg_received),
        grade=receipt.grade,
        farmer_confirmed=receipt.farmer_confirmed,
        client_event_id=receipt.client_event_id,
        recorded_at=receipt.recorded_at,
        duplicate=is_dup,
    )


@router.post("/trips/{trip_id}/stops/{stop_id}/complete-pickup", response_model=TripStopOut)
def complete_pickup(
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _stop_to_out(trip_service.complete_stop(db, trip_id, stop_id, current_user))


@router.post("/trips/{trip_id}/stops/{stop_id}/deliver", response_model=TripStopOut)
def deliver_stop(
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    payload: DeliverStopIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    stop = trip_service.deliver_stop(
        db, trip_id, stop_id,
        otp=payload.otp,
        items=payload.items,
        actor=current_user,
    )
    return _stop_to_out(stop)


@router.post("/trips/{trip_id}/stops/{stop_id}/skip", response_model=TripStopOut)
def skip_stop(
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    payload: SkipStopIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    stop = trip_service.skip_stop(
        db, trip_id, stop_id,
        reason=payload.reason,
        actor=current_user,
    )
    return _stop_to_out(stop)


# ─────────────────────────── Helpers ─────────────────────────────────────────

def _trip_to_summary(trip) -> TripSummary:
    return TripSummary(
        id=trip.id, type=trip.type, status=trip.status,
        driver_id=trip.driver_id, vehicle_id=trip.vehicle_id,
        origin_hub_id=trip.origin_hub_id, dest_hub_id=trip.dest_hub_id,
        planned_start=trip.planned_start, started_at=trip.started_at,
        ended_at=trip.ended_at, planned_km=trip.planned_km,
        planned_minutes=trip.planned_minutes, created_at=trip.created_at,
        stop_count=len(trip.stops) if trip.stops else 0,
    )


def trip_detail(trip) -> TripDetail:
    return TripDetail(
        id=trip.id, type=trip.type, status=trip.status,
        driver_id=trip.driver_id, vehicle_id=trip.vehicle_id,
        origin_hub_id=trip.origin_hub_id, dest_hub_id=trip.dest_hub_id,
        planned_start=trip.planned_start, started_at=trip.started_at,
        ended_at=trip.ended_at, planned_km=trip.planned_km,
        planned_minutes=trip.planned_minutes, created_at=trip.created_at,
        stop_count=len(trip.stops) if trip.stops else 0,
        stops=[_stop_to_out(s) for s in (trip.stops or [])],
        vehicle={"id": trip.vehicle.id, "reg_no": trip.vehicle.reg_no, "type": trip.vehicle.type,
                 "capacity_kg": float(trip.vehicle.capacity_kg), "ownership": trip.vehicle.ownership,
                 "active": trip.vehicle.active} if trip.vehicle else None,
        origin={"name": trip.origin_hub.name, "address": trip.origin_hub.address} if trip.origin_hub else None,
        destination={"name": trip.dest_hub.name, "address": trip.dest_hub.address} if trip.dest_hub else None,
        driver={"id": trip.driver_id, "name": trip.driver.user.name, "phone": trip.driver.user.phone},
        current_location=trip_service.last_known_location(object_session(trip), trip)
        if trip.status == TripStatus.STARTED else None,
        hub_receipts=[
            {"crop_id": row.crop_id, "kg_driver": float(row.kg_driver) if row.kg_driver is not None else None,
             "kg_hub": float(row.kg_hub), "reject_kg": float(row.reject_kg or 0)}
            for row in object_session(trip).query(HubReceipt).filter_by(trip_id=trip.id)
        ],
        farmer_wait_minutes=round(get_setting(object_session(trip), "farmer_wait_minutes")),
    )


def _stop_to_out(stop) -> TripStopOut:
    db = object_session(stop)
    listing = db.get(FarmerListing, stop.listing_id) if stop.listing_id else None
    farmer = db.get(Farmer, stop.farmer_id) if stop.farmer_id else None
    name = farmer.user.name if farmer else None
    address = farmer.village if farmer else None
    phone = farmer.user.phone if farmer else None
    expected_kg = float(listing.est_kg) if listing else None
    if stop.buyer_order:
        name = stop.buyer_order.buyer.business_name
        address = stop.buyer_order.delivery_address or stop.buyer_order.buyer.address
        phone = stop.buyer_order.buyer.user.phone
        expected_kg = sum(float(i.confirmed_kg if i.confirmed_kg is not None else i.qty_kg) for i in stop.buyer_order.items)
    return TripStopOut(
        id=stop.id, seq=stop.seq, type=stop.type, status=stop.status,
        farmer_id=stop.farmer_id, buyer_order_id=stop.buyer_order_id,
        listing_id=stop.listing_id, crop_id=listing.crop_id if listing else None,
        name=name, address=address, phone=phone, expected_kg=expected_kg,
        receipt_lines=[{"id": row.id, "crop_id": row.crop_id, "kg_received": float(row.kg_received),
                        "grade": row.grade} for row in stop.receipts],
        hub_id=stop.hub_id, location=stop.location,
        eta=stop.eta, arrived_at=stop.arrived_at,
        completed_at=stop.completed_at, skip_reason=stop.skip_reason,
        order_items=[
            {"crop_id": item.crop_id, "crop_name": item.crop.name_en if item.crop else None,
             "qty_kg": float(item.qty_kg), "confirmed_kg": float(item.confirmed_kg) if item.confirmed_kg is not None else None,
             "delivered_kg": float(item.delivered_kg) if item.delivered_kg is not None else None,
             "rejected_kg": float(item.rejected_kg)}
            for item in (stop.buyer_order.items if stop.buyer_order else [])
        ],
    )
