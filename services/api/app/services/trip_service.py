"""
Trip service — business logic for driver dispatch, state transitions,
geofence checks, receipt idempotency, and stock ledger updates.

All public methods accept a SQLAlchemy Session and return ORM objects or
raise KrishiLinkException subclasses. No async I/O here.
"""
import uuid
import math
from datetime import datetime, timezone
from typing import Optional, List

from sqlalchemy import func, select, and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.enums import (
    TripStatus, StopStatus, StopType, LedgerReason, Grade, UserRole, OrderStatus, TripType, ListingStatus
)
from app.models.trip import Trip, TripStop, LocationPing, HubReceipt
from app.models.listing import FarmerListing, PickupReceipt
from app.models.stock import StockLedger, HubStockStatus
from app.models.user import Driver, Farmer, Vehicle, User
from app.models.hub import Hub
from app.models.order import Order, OrderItem
from app.core.exceptions import (
    NotFoundException, ConflictException, ForbiddenException,
    BusinessRuleException
)
from app.services.stock_service import lock_hub_inventory
from app.services.order_service import confirm_order_delivery, record_order_shipped, return_order_stock
from app.services.settings_service import get_setting

MAX_SPEED_KMH = 150.0

# ── Allowed state transitions ─────────────────────────────────────────────────
TRIP_TRANSITIONS = {
    TripStatus.ASSIGNED:     [TripStatus.ACKNOWLEDGED, TripStatus.CANCELLED],
    TripStatus.ACKNOWLEDGED: [TripStatus.STARTED,     TripStatus.CANCELLED],
    TripStatus.STARTED:      [TripStatus.AT_HUB,      TripStatus.RETURNED, TripStatus.INCIDENT],
    TripStatus.AT_HUB:       [TripStatus.RETURNED,    TripStatus.CLOSED],
    TripStatus.RETURNED:     [TripStatus.CLOSED],
}

STOP_TRANSITIONS = {
    StopStatus.PLANNED:     [StopStatus.EN_ROUTE, StopStatus.ARRIVED, StopStatus.SKIPPED],
    StopStatus.EN_ROUTE:    [StopStatus.ARRIVED,  StopStatus.SKIPPED],
    StopStatus.ARRIVED:     [StopStatus.IN_PROGRESS, StopStatus.SKIPPED],
    StopStatus.IN_PROGRESS: [StopStatus.COMPLETED, StopStatus.SKIPPED],
}


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in metres between two WGS84 points."""
    R = 6_371_000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _assert_trip_transition(trip: Trip, to: TripStatus) -> None:
    allowed = TRIP_TRANSITIONS.get(trip.status, [])
    if to not in allowed:
        raise BusinessRuleException(
            f"Trip {trip.id}: cannot transition {trip.status} → {to}. "
            f"Allowed: {[s.value for s in allowed]}"
        )


def _assert_stop_transition(stop: TripStop, to: StopStatus) -> None:
    allowed = STOP_TRANSITIONS.get(stop.status, [])
    if to not in allowed:
        raise BusinessRuleException(
            f"Stop {stop.id}: cannot transition {stop.status} → {to}. "
            f"Allowed: {[s.value for s in allowed]}"
        )


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


# ── Trip Queries ──────────────────────────────────────────────────────────────

def get_driver_trips(db: Session, driver_user_id: uuid.UUID, active: Optional[bool] = None) -> List[Trip]:
    query = db.query(Trip).filter(Trip.driver_id == driver_user_id)
    if active is not None:
        finished = Trip.status.in_([TripStatus.RETURNED, TripStatus.CLOSED, TripStatus.CANCELLED])
        query = query.filter(~finished if active else finished)
    return query.order_by(Trip.created_at.desc()).limit(100).all()


def get_trip_or_404(db: Session, trip_id: uuid.UUID) -> Trip:
    trip = db.query(Trip).filter(Trip.id == trip_id).first()
    if not trip:
        raise NotFoundException("Trip", trip_id)
    return trip


def last_known_location(db: Session, trip: Trip) -> Optional[dict]:
    """The assigned driver's latest GPS report for this trip, or None if there is none."""
    ping = (
        db.query(LocationPing)
        .filter(LocationPing.trip_id == trip.id, LocationPing.driver_id == trip.driver_id)
        .order_by(LocationPing.ts.desc())
        .first()
    )
    if not ping or not ping.location or not {"lat", "lng"} <= ping.location.keys():
        return None
    return {
        "lat": ping.location["lat"], "lng": ping.location["lng"],
        "heading": ping.heading or 0, "speed_kmh": ping.speed_kmh or 0, "updated_at": ping.ts,
    }


def get_stop_or_404(db: Session, trip_id: uuid.UUID, stop_id: uuid.UUID) -> TripStop:
    stop = db.query(TripStop).filter(
        TripStop.trip_id == trip_id,
        TripStop.id == stop_id
    ).first()
    if not stop:
        raise NotFoundException("TripStop", stop_id)
    return stop


def assert_driver_owns_trip(trip: Trip, driver_user_id: uuid.UUID) -> None:
    if trip.driver_id != driver_user_id:
        raise ForbiddenException("You are not assigned to this trip")


# ── Admin: Available Drivers ──────────────────────────────────────────────────

def list_available_drivers(db: Session) -> list:
    """Drivers with an active account, whether they are on duty, and how many unfinished trips they have."""
    unfinished = dict(
        db.query(Trip.driver_id, func.count(Trip.id))
        .filter(Trip.status.in_([TripStatus.ASSIGNED, TripStatus.ACKNOWLEDGED, TripStatus.STARTED, TripStatus.AT_HUB]))
        .group_by(Trip.driver_id).all()
    )
    drivers = (
        db.query(Driver).join(User, User.id == Driver.user_id).filter(User.is_active.is_(True))
        .options(joinedload(Driver.user), joinedload(Driver.vehicle)).order_by(User.name).all()
    )
    return [
        {
            "user_id": d.user_id,
            "name": d.user.name or "",
            "phone": d.user.phone,
            "licence_no": d.licence_no,
            "on_duty": d.on_duty,
            "vehicle_id": d.vehicle_id,
            "vehicle_reg": d.vehicle.reg_no if d.vehicle else None,
            "vehicle_capacity_kg": float(d.vehicle.capacity_kg) if d.vehicle else None,
            "active_trips": unfinished.get(d.user_id, 0),
            "vehicle": {"id": d.vehicle.id, "reg_no": d.vehicle.reg_no, "type": d.vehicle.type,
                        "capacity_kg": float(d.vehicle.capacity_kg), "ownership": d.vehicle.ownership,
                        "active": True} if d.vehicle and d.vehicle.active else None,
        }
        for d in drivers
    ]


# ── Admin: Create & Assign Trip ───────────────────────────────────────────────

def create_and_assign_trip(
    db: Session,
    *,
    admin_user_id: uuid.UUID,
    driver_user_id: uuid.UUID,
    vehicle_id: uuid.UUID,
    trip_type,
    origin_hub_id: Optional[uuid.UUID] = None,
    dest_hub_id: Optional[uuid.UUID] = None,
    planned_start: Optional[datetime] = None,
    planned_km: Optional[float] = None,
    planned_minutes: Optional[int] = None,
    stops_data: List[dict] = None,
) -> Trip:
    # Validate driver exists
    driver = db.query(Driver).filter(Driver.user_id == driver_user_id).first()
    if not driver or not driver.user.is_active:
        raise NotFoundException("Driver", driver_user_id)

    # Validate vehicle
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.active == True).first()
    if not vehicle:
        raise NotFoundException("Vehicle", vehicle_id)

    # Prevent overlap: driver must not have STARTED or AT_HUB trips
    overlap = db.query(Trip).filter(
        Trip.driver_id == driver_user_id,
        Trip.status.in_([TripStatus.STARTED, TripStatus.AT_HUB])
    ).first()
    if overlap:
        raise ConflictException(f"Driver already has an active trip: {overlap.id}")

    # Prevent same vehicle on two active trips
    vehicle_overlap = db.query(Trip).filter(
        Trip.vehicle_id == vehicle_id,
        Trip.status.in_([TripStatus.STARTED, TripStatus.AT_HUB])
    ).first()
    if vehicle_overlap:
        raise ConflictException(f"Vehicle already in use on trip: {vehicle_overlap.id}")

    trip = Trip(
        type=trip_type,
        status=TripStatus.ASSIGNED,
        driver_id=driver_user_id,
        vehicle_id=vehicle_id,
        origin_hub_id=origin_hub_id,
        dest_hub_id=dest_hub_id,
        assigned_by=admin_user_id,
        planned_start=planned_start,
        planned_km=planned_km,
        planned_minutes=planned_minutes,
    )
    db.add(trip)
    db.flush()  # get trip.id

    # Link delivery orders atomically with dispatch so buyer status follows the trip.
    planned_pickup_kg = 0.0
    for seq, stop_def in enumerate(stops_data or []):
        # Route payloads are validated as UUIDs by Pydantic, but direct service
        # callers and internal jobs may pass strings. Normalize at this boundary
        # before binding values to SQLAlchemy UUID columns.
        def optional_uuid(value):
            if value is None or isinstance(value, uuid.UUID):
                return value
            return uuid.UUID(str(value))

        stop = TripStop(
            trip_id=trip.id,
            seq=seq,
            type=StopType(stop_def.get("type", StopType.PICKUP.value)),
            status=StopStatus.PLANNED,
            farmer_id=optional_uuid(stop_def.get("farmer_id")),
            listing_id=optional_uuid(stop_def.get("listing_id")),
            buyer_order_id=optional_uuid(stop_def.get("buyer_order_id")),
            hub_id=optional_uuid(stop_def.get("hub_id")),
            location=stop_def.get("location"),
            eta=stop_def.get("eta"),
        )
        if stop.listing_id is not None:
            listing = db.query(FarmerListing).filter_by(id=stop.listing_id).with_for_update().first()
            if not listing:
                raise NotFoundException("Farmer listing", stop.listing_id)
            if stop.type != StopType.PICKUP or listing.status != ListingStatus.ELIGIBLE:
                raise ConflictException("Only eligible listings may be assigned to pickup stops")
            if stop.farmer_id is not None and stop.farmer_id != listing.farmer_id:
                raise BusinessRuleException("Pickup farmer does not match the assigned listing")
            stop.farmer_id = listing.farmer_id
            farmer = db.get(Farmer, listing.farmer_id)
            if farmer and farmer.location:
                stop.location = farmer.location
            if not stop.location:
                raise BusinessRuleException("Pickup assignment requires a recorded farm location")
            planned_pickup_kg += float(listing.est_kg)
            if planned_pickup_kg > float(vehicle.capacity_kg):
                raise BusinessRuleException("Pickup load exceeds vehicle capacity")
            listing.status = ListingStatus.SCHEDULED
            db.flush()
        db.add(stop)
        if stop.buyer_order_id is not None:
            order = db.query(Order).filter(Order.id == stop.buyer_order_id).with_for_update().first()
            if not order:
                raise NotFoundException("Order", stop.buyer_order_id)
            if order.delivery_address is not None and order.status == OrderStatus.PLACED:
                raise ConflictException("Checkout order must be paid and allocated before dispatch")
            if order.status not in (OrderStatus.PLACED, OrderStatus.CONFIRMED, OrderStatus.ASSIGNED):
                raise ConflictException(f"Order {order.id} cannot be dispatched from status {order.status.value}")
            order.status = OrderStatus.ASSIGNED

    db.commit()
    db.refresh(trip)
    return trip


# ── Trip Lifecycle ────────────────────────────────────────────────────────────

def _assert_trip_actor(trip: Trip, actor: User) -> None:
    if actor.role == UserRole.DRIVER:
        assert_driver_owns_trip(trip, actor.id)
    elif actor.role not in (UserRole.ADMIN, UserRole.SUPER_ADMIN):
        raise ForbiddenException("Only the assigned driver or an administrator may operate this trip")


def transition_trip(db: Session, trip_id: uuid.UUID, to: TripStatus, actor: User) -> Trip:
    trip = get_trip_or_404(db, trip_id)

    # Drivers can only change their own trips; admins can change any
    _assert_trip_actor(trip, actor)

    _assert_trip_transition(trip, to)
    trip.status = to
    now = _now_utc()
    if to == TripStatus.STARTED:
        trip.started_at = now
        if trip.type == TripType.LAST_MILE:
            for stop in trip.stops:
                if stop.buyer_order_id:
                    order = db.query(Order).filter(Order.id == stop.buyer_order_id).with_for_update().first()
                    if order and order.status == OrderStatus.ASSIGNED:
                        record_order_shipped(db, order, trip.origin_hub_id, actor)
                        order.status = OrderStatus.OUT_FOR_DELIVERY
    elif to == TripStatus.CANCELLED:
        for stop in trip.stops:
            _release_stop(db, stop, actor)
            stop.status = StopStatus.SKIPPED
            stop.skip_reason = "Trip cancelled"
        trip.ended_at = now
    elif to in (TripStatus.RETURNED, TripStatus.CLOSED):
        if trip.ended_at is None:
            trip.ended_at = now
    db.commit()
    db.refresh(trip)
    return trip


# ── Stop Lifecycle ────────────────────────────────────────────────────────────

MAX_GPS_ERROR_M = 200


def arrive_stop(
    db: Session,
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    lat: float,
    lng: float,
    actor: User,
    admin_override: bool = False,
    override_reason: Optional[str] = None,
    accuracy_m: Optional[float] = None,
) -> TripStop:
    trip = get_trip_or_404(db, trip_id)
    _assert_trip_actor(trip, actor)
    if admin_override and actor.role not in (UserRole.ADMIN, UserRole.SUPER_ADMIN):
        raise ForbiddenException("Only the operations team can record an arrival without GPS")
    if admin_override and not (override_reason or "").strip():
        raise BusinessRuleException("Write why the arrival is recorded without GPS")

    stop = get_stop_or_404(db, trip_id, stop_id)
    if stop.status == StopStatus.ARRIVED:
        return stop  # the phone may send this again after a weak connection
    _assert_stop_transition(stop, StopStatus.ARRIVED)

    # Geofence check
    if stop.location:
        stop_lat = stop.location.get("lat", 0.0)
        stop_lng = stop.location.get("lng", 0.0)
        dist = _haversine_m(lat, lng, stop_lat, stop_lng)
        # A weak signal gets some extra room, up to a limit
        radius = float(get_setting(db, "arrival_geofence_m")) + min(accuracy_m or 0, MAX_GPS_ERROR_M)
        if dist > radius:
            if not admin_override:
                away = f"{dist / 1000:.1f} km" if dist >= 1000 else f"{dist:.0f} m"
                raise BusinessRuleException(
                    f"You are {away} from this stop. Go closer and try again. "
                    "If you are already there, call the operations team."
                )
            # Audited override — log it in skip_reason as audit note (best-effort)
            stop.skip_reason = f"[GPS_OVERRIDE] dist={dist:.0f}m reason={override_reason}"

    stop.status = StopStatus.ARRIVED
    stop.arrived_at = _now_utc()
    db.commit()
    db.refresh(stop)
    return stop


def record_receipt(
    db: Session,
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    crop_id: uuid.UUID,
    kg_received: float,
    client_event_id: uuid.UUID,
    actor: User,
    grade: Optional[Grade] = None,
    listing_id: Optional[uuid.UUID] = None,
    farmer_confirmed: bool = False,
    photo_url: Optional[str] = None,
) -> tuple[PickupReceipt, bool]:
    """
    Returns (receipt, is_duplicate).
    Idempotent: if client_event_id already exists, returns the existing record.
    Does NOT credit hub inventory — that happens on hub_receive.
    """
    trip = get_trip_or_404(db, trip_id)
    _assert_trip_actor(trip, actor)

    stop = get_stop_or_404(db, trip_id, stop_id)
    if stop.type not in (StopType.PICKUP,):
        raise BusinessRuleException("Receipt can only be recorded at PICKUP stops")

    # Idempotency check
    existing = db.query(PickupReceipt).filter(
        PickupReceipt.client_event_id == client_event_id
    ).first()
    if existing:
        if existing.trip_stop_id != stop_id:
            raise ConflictException("Receipt event belongs to another stop")
        return existing, True

    if trip.status != TripStatus.STARTED or stop.status not in (StopStatus.ARRIVED, StopStatus.IN_PROGRESS):
        raise BusinessRuleException("Pickup receipts require an active trip and an arrived stop")

    # Advance stop to IN_PROGRESS if still ARRIVED
    if stop.status == StopStatus.ARRIVED:
        stop.status = StopStatus.IN_PROGRESS

    effective_listing_id = listing_id or stop.listing_id
    if stop.listing_id and effective_listing_id != stop.listing_id:
        raise BusinessRuleException("Pickup receipt must use the assigned listing")
    if stop.listing_id:
        prior = db.query(PickupReceipt).filter_by(trip_stop_id=stop.id, listing_id=stop.listing_id).first()
        if prior is not None:
            if (prior.crop_id == crop_id and float(prior.kg_received) == kg_received
                    and prior.grade == grade and prior.farmer_confirmed == farmer_confirmed):
                return prior, True
            raise ConflictException("This pickup already has a recorded measurement")
    if effective_listing_id:
        listing = db.query(FarmerListing).filter(FarmerListing.id == effective_listing_id).first()
        if not listing or listing.farmer_id != stop.farmer_id or listing.crop_id != crop_id:
            raise BusinessRuleException("Pickup receipt must match the farmer listing assigned to this stop")

    receipt = PickupReceipt(
        trip_stop_id=stop_id,
        listing_id=effective_listing_id,
        crop_id=crop_id,
        kg_received=kg_received,
        grade=grade,
        farmer_confirmed=farmer_confirmed,
        photo_url=photo_url,
        client_event_id=client_event_id,
        recorded_by=actor.id,
    )
    db.add(receipt)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.query(PickupReceipt).filter(PickupReceipt.client_event_id == client_event_id).first()
        if existing:
            if existing.trip_stop_id != stop_id:
                raise ConflictException("Receipt event belongs to another stop")
            return existing, True
        raise
    db.refresh(receipt)
    return receipt, False


def complete_stop(db: Session, trip_id: uuid.UUID, stop_id: uuid.UUID, actor: User) -> TripStop:
    trip = get_trip_or_404(db, trip_id)
    _assert_trip_actor(trip, actor)
    stop = get_stop_or_404(db, trip_id, stop_id)
    if stop.type == StopType.PICKUP and stop.status == StopStatus.COMPLETED:
        return stop
    if trip.status != TripStatus.STARTED or stop.type != StopType.PICKUP:
        raise BusinessRuleException("Only a pickup stop on an active trip can be completed here")
    if not stop.receipts or any(not item.farmer_confirmed or item.grade is None for item in stop.receipts):
        raise BusinessRuleException("Pickup completion requires confirmed, graded receipt lines")
    _assert_stop_transition(stop, StopStatus.COMPLETED)
    stop.status = StopStatus.COMPLETED
    stop.completed_at = _now_utc()
    if stop.listing_id:
        db.get(FarmerListing, stop.listing_id).status = ListingStatus.COLLECTED
    db.commit()
    db.refresh(stop)
    return stop


def deliver_stop(
    db: Session,
    trip_id: uuid.UUID,
    stop_id: uuid.UUID,
    otp: str,
    items,
    actor: User,
) -> TripStop:
    trip = get_trip_or_404(db, trip_id)
    _assert_trip_actor(trip, actor)
    stop = get_stop_or_404(db, trip_id, stop_id)
    if stop.type != StopType.DELIVERY:
        raise BusinessRuleException("deliver can only be called on DELIVERY stops")

    if stop.status == StopStatus.COMPLETED:
        return stop
    if trip.status != TripStatus.STARTED or stop.status not in (StopStatus.ARRIVED, StopStatus.IN_PROGRESS):
        raise BusinessRuleException("Start the trip and mark arrival before recording a delivery")

    if not stop.buyer_order_id:
        raise BusinessRuleException("Delivery stop is missing its buyer order")
    confirm_order_delivery(db, order_id=stop.buyer_order_id, actor=actor, otp=otp, items=items, trip_stop=stop)
    db.refresh(stop)
    return stop


def _release_stop(db: Session, stop: TripStop, actor: User) -> None:
    """Put an unvisited stop's listing or order back in the dispatch pool."""
    if stop.listing_id:
        listing = db.get(FarmerListing, stop.listing_id)
        if listing and listing.status == ListingStatus.SCHEDULED:
            listing.status = ListingStatus.ELIGIBLE
    if stop.buyer_order_id:
        order = db.query(Order).filter(Order.id == stop.buyer_order_id).with_for_update().first()
        if order and order.status in (OrderStatus.ASSIGNED, OrderStatus.OUT_FOR_DELIVERY):
            return_order_stock(db, order, actor)
            order.status = OrderStatus.CONFIRMED


def skip_stop(db: Session, trip_id: uuid.UUID, stop_id: uuid.UUID, reason: str, actor: User) -> TripStop:
    trip = get_trip_or_404(db, trip_id)
    _assert_trip_actor(trip, actor)
    stop = get_stop_or_404(db, trip_id, stop_id)
    if stop.status == StopStatus.COMPLETED:
        raise BusinessRuleException("Cannot skip an already completed stop")
    if stop.status == StopStatus.SKIPPED:
        return stop
    if stop.receipts:
        raise BusinessRuleException("This stop already has a recorded weight and cannot be skipped")
    _release_stop(db, stop, actor)
    stop.status = StopStatus.SKIPPED
    stop.skip_reason = reason
    db.commit()
    db.refresh(stop)
    return stop


# ── Hub Receive (credits physical inventory) ──────────────────────────────────

def hub_receive(
    db: Session,
    trip_id: uuid.UUID,
    hub_id: uuid.UUID,
    crop_id: uuid.UUID,
    kg_hub: float,
    kg_driver: Optional[float],
    grade_a_kg: float,
    grade_b_kg: float,
    reject_kg: float,
    actor: User,
) -> HubReceipt:
    """
    Records actual hub-weighed quantity and credits StockLedger.
    Only called after physical verification at hub — this is the only
    moment hub inventory is credited.
    """
    trip = get_trip_or_404(db, trip_id)
    if trip.status not in (TripStatus.AT_HUB, TripStatus.STARTED):
        raise BusinessRuleException(
            "Hub receive is only valid when trip is STARTED or AT_HUB"
        )
    if trip.dest_hub_id is not None and trip.dest_hub_id != hub_id:
        raise BusinessRuleException("Hub receipt must be recorded at the trip's assigned destination")

    accepted_kg = verified_saleable_weight(kg_hub, grade_a_kg, grade_b_kg, reject_kg)
    lock_hub_inventory(db, hub_id)
    # Duplicate guard: same trip+crop
    already = db.query(HubReceipt).filter(
        HubReceipt.trip_id == trip_id,
        HubReceipt.crop_id == crop_id
    ).first()
    if already:
        raise ConflictException(
            f"Hub receipt for crop {crop_id} on trip {trip_id} already recorded"
        )

    receipt = HubReceipt(
        trip_id=trip_id,
        hub_id=hub_id,
        crop_id=crop_id,
        kg_driver=kg_driver,
        kg_hub=kg_hub,
        grade_a_kg=grade_a_kg,
        grade_b_kg=grade_b_kg,
        reject_kg=reject_kg,
        recorded_by=actor.id,
    )
    db.add(receipt)
    db.flush()

    # Credit stock ledger
    ledger = StockLedger(
        hub_id=hub_id,
        crop_id=crop_id,
        delta_kg=accepted_kg,
        reason=LedgerReason.PICKUP,
        ref_type="hub_receipt",
        ref_id=receipt.id,
        created_by=actor.id,
    )
    db.add(ledger)
    db.commit()
    db.refresh(receipt)
    return receipt


def verified_saleable_weight(total: float, grade_a: float, grade_b: float, rejected: float) -> float:
    from math import isclose, isfinite

    if not all(isfinite(value) and value >= 0 for value in (total, grade_a, grade_b, rejected)):
        raise BusinessRuleException("Receipt weights must be finite and non-negative")
    if total <= 0 or not isclose(total, grade_a + grade_b + rejected, rel_tol=0, abs_tol=0.0005):
        raise BusinessRuleException("Grade A, grade B and rejected weights must add up to the measured total")
    return grade_a + grade_b


# ── Location Tracking ─────────────────────────────────────────────────────────

def record_location_ping(
    db: Session,
    trip_id: uuid.UUID,
    driver_id: uuid.UUID,
    lat: float,
    lng: float,
    speed_kmh: Optional[float],
    heading: Optional[float],
    accuracy_m: Optional[float],
    client_ts: Optional[datetime],
) -> None:
    now = _now_utc()
    trip = get_trip_or_404(db, trip_id)
    assert_driver_owns_trip(trip, driver_id)
    if trip.status != TripStatus.STARTED:
        raise BusinessRuleException("Location is only recorded while a trip is running")
    # Reject future timestamps (>30s ahead)
    if client_ts and (client_ts.replace(tzinfo=timezone.utc) - now).total_seconds() > 30:
        raise BusinessRuleException("Location timestamp is in the future")
    # Flag impossible speeds (already validated in schema, but double-check)
    if speed_kmh is not None and speed_kmh > MAX_SPEED_KMH:
        raise BusinessRuleException(f"speed_kmh {speed_kmh} exceeds maximum {MAX_SPEED_KMH}")

    ping = LocationPing(
        trip_id=trip_id,
        ts=client_ts or now,
        driver_id=driver_id,
        location={"lat": lat, "lng": lng},
        speed_kmh=speed_kmh,
        heading=heading,
        accuracy_m=accuracy_m,
    )
    db.add(ping)
    db.commit()
