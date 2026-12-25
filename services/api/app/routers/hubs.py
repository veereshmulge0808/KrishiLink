import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from app.database import get_db
from app.models.hub import Hub
from app.models.crop import Crop
from app.models.trip import HubReceipt, Trip
from app.models.trip import Trip
from app.models.hub import HubStaff
from app.models.enums import TripStatus, TripType
from app.models.stock import HubStockStatus, StockLedger
from app.models.enums import UserRole, StockStatus, LedgerReason
from app.schemas.hub import (
    HubCreate, HubListResponse, HubResponse, HubStockStatusResponse,
    HubStockStatusUpdate, StockMatrixResponse, StockAdjustmentCreate
)
from app.core.dependencies import require_roles, get_current_user
from app.core.exceptions import NotFoundException, ForbiddenException
from app.services.stock_service import (
    update_hub_stock_status, record_ledger_transaction,
    get_stock_matrix_data, get_hub_physical_stock, lock_hub_inventory
)
from app.models.user import User

router = APIRouter(prefix="/hubs", tags=["Hubs & Stock"])


@router.get("/me")
def api_my_hubs(current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN)), db: Session = Depends(get_db)):
    query = db.query(Hub)
    if current_user.role == UserRole.HUB_STAFF:
        query = query.join(HubStaff, HubStaff.hub_id == Hub.id).filter(HubStaff.user_id == current_user.id)
    hubs = query.filter(Hub.active.is_(True)).order_by(Hub.name).all()
    return {"items": [{"id": str(item.id), "name": item.name, "type": item.type.value, "capacity_kg": float(item.capacity_kg or 0), "address": item.address} for item in hubs], "total": len(hubs)}


@router.get("/{id}/inbound-trips")
def api_hub_inbound_trips(id: uuid.UUID, current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN)), db: Session = Depends(get_db)):
    if not db.get(Hub, id):
        raise NotFoundException("Hub", id)
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, id)):
        raise ForbiddenException("Hub staff may only view an assigned hub")
    trips = db.query(Trip).filter(Trip.dest_hub_id == id, Trip.status.in_([TripStatus.ASSIGNED, TripStatus.ACKNOWLEDGED, TripStatus.STARTED, TripStatus.AT_HUB])).order_by(Trip.planned_start).all()
    received = {(row.trip_id, row.crop_id) for row in db.query(HubReceipt).filter_by(hub_id=id).all()}
    return {"items": [{
        "id": str(t.id), "type": t.type.value, "status": t.status.value,
        "driver_id": str(t.driver_id), "vehicle_id": str(t.vehicle_id), "stop_count": len(t.stops),
        "crops": dict({str(receipt.crop_id): receipt.crop.name_en
                       for stop in t.stops for receipt in stop.receipts
                       if receipt.farmer_confirmed and (t.id, receipt.crop_id) not in received}),
    } for t in trips], "total": len(trips)}


@router.get("/{id}/stock-ledger")
def api_hub_stock_ledger(id: uuid.UUID, current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN)), db: Session = Depends(get_db)):
    if not db.get(Hub, id):
        raise NotFoundException("Hub", id)
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, id)):
        raise ForbiddenException("Hub staff may only view an assigned hub")
    rows = db.query(StockLedger).filter(StockLedger.hub_id == id).order_by(StockLedger.created_at.desc()).limit(200).all()
    return {"items": [{"id": row.id, "crop_id": str(row.crop_id), "delta_kg": float(row.delta_kg), "reason": row.reason.value, "ref_type": row.ref_type, "created_at": row.created_at} for row in rows], "total": len(rows)}


@router.get("", response_model=HubListResponse)
def api_list_hubs(db: Session = Depends(get_db)):
    hubs = db.query(Hub).filter(Hub.active == True).order_by(Hub.name).all()
    items = []
    for h in hubs:
        loc = h.location or {}
        items.append({
            "id": h.id,
            "name": h.name,
            "type": h.type,
            "parent_hub_id": h.parent_hub_id,
            "lat": loc.get("lat"),
            "lng": loc.get("lng"),
            "address": h.address,
            "capacity_kg": float(h.capacity_kg) if h.capacity_kg is not None else None,
            "has_cold_room": h.has_cold_room,
            "active": h.active
        })
    return {"items": items, "total": len(items)}


@router.post("", response_model=HubResponse, status_code=status.HTTP_201_CREATED)
def api_create_hub(
    data: HubCreate,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    hub = Hub(
        name=data.name,
        type=data.type,
        parent_hub_id=data.parent_hub_id,
        location={"lat": data.lat, "lng": data.lng} if data.lat and data.lng else None,
        address=data.address,
        capacity_kg=data.capacity_kg,
        has_cold_room=data.has_cold_room,
        active=data.active
    )
    db.add(hub)
    db.commit()
    db.refresh(hub)
    loc = hub.location or {}
    return HubResponse(
        id=hub.id,
        name=hub.name,
        type=hub.type,
        parent_hub_id=hub.parent_hub_id,
        lat=loc.get("lat"),
        lng=loc.get("lng"),
        address=hub.address,
        capacity_kg=float(hub.capacity_kg) if hub.capacity_kg is not None else None,
        has_cold_room=hub.has_cold_room,
        active=hub.active
    )


@router.get("/stock-matrix", response_model=StockMatrixResponse)
def api_get_stock_matrix(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_STAFF)),
    db: Session = Depends(get_db)
):
    hub_ids = None
    if current_user.role == UserRole.HUB_STAFF:
        hub_ids = {
            hub_id for (hub_id,) in db.query(HubStaff.hub_id).filter(HubStaff.user_id == current_user.id).all()
        }
    return get_stock_matrix_data(db, hub_ids)


@router.get("/{id}", response_model=HubResponse)
def api_get_hub(id: uuid.UUID, db: Session = Depends(get_db)):
    hub = db.query(Hub).filter(Hub.id == id).first()
    if not hub:
        raise NotFoundException("Hub", id)
    loc = hub.location or {}
    return HubResponse(
        id=hub.id,
        name=hub.name,
        type=hub.type,
        parent_hub_id=hub.parent_hub_id,
        lat=loc.get("lat"),
        lng=loc.get("lng"),
        address=hub.address,
        capacity_kg=float(hub.capacity_kg) if hub.capacity_kg else None,
        has_cold_room=hub.has_cold_room,
        active=hub.active
    )


@router.get("/{id}/stock-status", response_model=dict)
def api_get_hub_stock_status(id: uuid.UUID, current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN)), db: Session = Depends(get_db)):
    hub = db.query(Hub).filter(Hub.id == id).first()
    if not hub:
        raise NotFoundException("Hub", id)
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, id)):
        raise ForbiddenException("Hub staff may only view an assigned hub")

    statuses = db.query(HubStockStatus).filter(HubStockStatus.hub_id == id).all()
    items = []
    for s in statuses:
        crop = db.query(Crop).filter(Crop.id == s.crop_id).first()
        physical_kg = get_hub_physical_stock(db, id, s.crop_id)
        items.append({
            "hub_id": s.hub_id,
            "crop_id": s.crop_id,
            "crop_name": crop.name_en if crop else None,
            "status": s.status,
            "suggested": s.suggested,
            "physical_stock_kg": physical_kg,
            "set_by": s.set_by,
            "set_at": s.set_at
        })
    return {"hub_id": id, "items": items}


@router.put("/{id}/stock-status/{crop_id}", response_model=HubStockStatusResponse)
def api_update_stock_button(
    id: uuid.UUID,
    crop_id: uuid.UUID,
    data: HubStockStatusUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_STAFF)),
    db: Session = Depends(get_db)
):
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, id)):
        raise ForbiddenException("Hub staff may only update an assigned hub")
    record = update_hub_stock_status(
        db=db,
        hub_id=id,
        crop_id=crop_id,
        status=data.status,
        set_by_user_id=current_user.id
    )
    crop = db.query(Crop).filter(Crop.id == crop_id).first()
    return HubStockStatusResponse(
        hub_id=record.hub_id,
        crop_id=record.crop_id,
        crop_name=crop.name_en if crop else None,
        status=record.status,
        suggested=record.suggested,
        set_by=record.set_by,
        set_at=record.set_at
    )


@router.post("/{id}/receipts")
def api_hub_weigh_in(
    id: uuid.UUID,
    crop_id: uuid.UUID,
    kg_hub: float = Query(gt=0),
    kg_driver: Optional[float] = None,
    trip_id: Optional[uuid.UUID] = None,
    grade_a_kg: float = 0.0,
    grade_b_kg: float = 0.0,
    reject_kg: float = 0.0,
    current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    from app.services.trip_service import hub_receive, verified_saleable_weight

    hub = db.query(Hub).filter(Hub.id == id).first()
    if not hub:
        raise NotFoundException("Hub", id)
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, id)):
        raise ForbiddenException("Hub staff may only receive stock at an assigned hub")
    if trip_id:
        trip = db.query(Trip).filter(Trip.id == trip_id).with_for_update().first()
        if not trip:
            raise NotFoundException("Trip", trip_id)
        if trip.status != TripStatus.AT_HUB or trip.dest_hub_id != id:
            raise ForbiddenException("Trip must be marked at its assigned destination hub before receipt")

    # Calculate weight variance
    variance_pct = None
    if kg_driver and kg_driver > 0:
        variance_pct = round(((kg_hub - kg_driver) / kg_driver) * 100, 2)

    if trip_id:
        receipt = hub_receive(db, trip_id, id, crop_id, kg_hub, kg_driver,
                              grade_a_kg, grade_b_kg, reject_kg, current_user)
        return {"message": "Hub weigh-in recorded and stock ledger updated",
                "receipt_id": receipt.id, "kg_hub": kg_hub, "variance_pct": variance_pct}

    accepted_kg = verified_saleable_weight(kg_hub, grade_a_kg, grade_b_kg, reject_kg)
    lock_hub_inventory(db, id)

    receipt = HubReceipt(
        trip_id=trip_id,
        hub_id=id,
        crop_id=crop_id,
        kg_driver=kg_driver,
        kg_hub=kg_hub,
        grade_a_kg=grade_a_kg,
        grade_b_kg=grade_b_kg,
        reject_kg=reject_kg,
        recorded_by=current_user.id
    )
    db.add(receipt)
    db.flush()
    db.add(StockLedger(hub_id=id, crop_id=crop_id, delta_kg=accepted_kg, reason=LedgerReason.PICKUP, created_by=current_user.id, ref_type="hub_receipt", ref_id=receipt.id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ForbiddenException("A receipt for this trip and crop was already recorded")
    return {
        "message": "Hub weigh-in recorded and stock ledger updated",
        "receipt_id": receipt.id,
        "kg_hub": kg_hub,
        "variance_pct": variance_pct
    }


@router.post("/{id}/stock-adjust")
def api_stock_adjust(
    id: uuid.UUID,
    data: StockAdjustmentCreate,
    current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db)
):
    hub = db.query(Hub).filter(Hub.id == id).first()
    if not hub:
        raise NotFoundException("Hub", id)
    if current_user.role == UserRole.HUB_STAFF and not db.get(HubStaff, (current_user.id, id)):
        raise ForbiddenException("Hub staff may only change stock at an assigned hub")

    lock_hub_inventory(db, id)
    available = get_hub_physical_stock(db, id, data.crop_id)
    if available + data.delta_kg < -1e-9:
        from app.core.exceptions import BusinessRuleException
        raise BusinessRuleException("Stock adjustment cannot reduce physical stock below zero")

    entry = record_ledger_transaction(
        db=db,
        hub_id=id,
        crop_id=data.crop_id,
        delta_kg=data.delta_kg,
        reason=data.reason,
        created_by=current_user.id,
        ref_type="adjustment"
    )
    db.commit()

    new_stock = get_hub_physical_stock(db, id, data.crop_id)
    return {
        "message": "Stock adjustment recorded in ledger",
        "delta_kg": data.delta_kg,
        "new_physical_stock_kg": new_stock
    }
