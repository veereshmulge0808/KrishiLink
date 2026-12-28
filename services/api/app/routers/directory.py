"""Farmers, buyers, drivers and vehicles, managed by the operations team."""
import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import password_turn, require_roles
from app.core.exceptions import ConflictException, NotFoundException
from app.database import get_db
from app.models.enums import PaymentDirection, PaymentStatus, UserRole
from app.models.hub import Hub
from app.models.payment import Payment
from app.models.user import Buyer, Driver, Farmer, PasswordCredential, User, Vehicle
from app.schemas.admin import (
    BuyerUpdate, DriverCreate, DriverUpdate, FarmerCreate, FarmerUpdate, NewAccount, VehicleCreate,
)
from app.services.audit_service import audit
from app.services.password_service import hash_password
from app.services.settings_service import get_setting

router = APIRouter(prefix="/admin", tags=["Admin Directory"])
admin_only = require_roles(UserRole.ADMIN)


def _hub_name(hub: Hub | None) -> str | None:
    return hub.name if hub else None


def _farmer_out(farmer: Farmer) -> dict:
    return {
        "user_id": farmer.user_id, "name": farmer.user.name, "phone": farmer.user.phone,
        "village": farmer.village, "taluk": farmer.taluk, "district": farmer.district,
        "location": farmer.location, "nearest_hub_id": farmer.nearest_hub_id,
        "nearest_hub_name": _hub_name(farmer.nearest_hub),
        "land_acres": float(farmer.land_acres) if farmer.land_acres is not None else None,
        "default_min_kg": float(farmer.default_min_kg), "upi_id": farmer.upi_id,
        "reliability_score": float(farmer.reliability_score), "approved": farmer.approved,
    }


def _buyer_out(buyer: Buyer, due: int) -> dict:
    return {
        "user_id": buyer.user_id, "name": buyer.user.name, "phone": buyer.user.phone,
        "business_name": buyer.business_name, "business_type": buyer.business_type, "gstin": buyer.gstin,
        "address": buyer.address, "location": buyer.location, "delivery_hub_id": buyer.delivery_hub_id,
        "delivery_hub_name": _hub_name(buyer.delivery_hub), "credit_limit": buyer.credit_limit,
        "credit_days": buyer.credit_days, "credit_due": due, "approved": buyer.approved,
    }


def _vehicle_out(vehicle: Vehicle) -> dict:
    return {
        "id": vehicle.id, "reg_no": vehicle.reg_no, "type": vehicle.type,
        "capacity_kg": float(vehicle.capacity_kg), "ownership": vehicle.ownership, "active": vehicle.active,
    }


def _driver_out(driver: Driver, hubs: dict[uuid.UUID, str]) -> dict:
    return {
        "user_id": driver.user_id, "name": driver.user.name, "phone": driver.user.phone,
        "is_active": driver.user.is_active, "licence_no": driver.licence_no, "vehicle_id": driver.vehicle_id,
        "vehicle": _vehicle_out(driver.vehicle) if driver.vehicle else None,
        "home_hub_id": driver.home_hub_id, "home_hub_name": hubs.get(driver.home_hub_id), "on_duty": driver.on_duty,
    }


def _check_exists(db: Session, model, record_id: uuid.UUID | None, label: str) -> None:
    if record_id is not None and db.get(model, record_id) is None:
        raise NotFoundException(label, record_id)


def _apply(profile, user: User, values: dict) -> dict:
    """Copy given values onto the profile or its user. Returns what was there before."""
    lat, lng = values.pop("lat", None), values.pop("lng", None)
    if lat is not None and lng is not None:
        values["location"] = {"lat": lat, "lng": lng}
    before = {}
    for key, value in values.items():
        target = user if key in ("name", "is_active") else profile
        before[key] = getattr(target, key)
        setattr(target, key, value)
    return before


def _new_user(db: Session, data: NewAccount, role: UserRole, language: str) -> User:
    if db.query(User.id).filter_by(phone=data.phone).first():
        raise ConflictException("This phone number already has an account")
    password_hash = hash_password(data.password.get_secret_value())  # slow, so before anything is saved
    user = User(phone=data.phone, name=data.name.strip(), role=role, language=language)
    db.add(user)
    db.flush()
    db.add(PasswordCredential(user_id=user.id, password_hash=password_hash))
    return user


# ── Farmers ───────────────────────────────────────────────────────────────────

@router.get("/farmers")
def list_farmers(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    rows = db.query(Farmer).options(joinedload(Farmer.user), joinedload(Farmer.nearest_hub)).all()
    items = sorted((_farmer_out(row) for row in rows), key=lambda item: (item["approved"], item["name"] or ""))
    return {"items": items, "total": len(items)}


@router.post("/farmers", status_code=201)
def create_farmer(data: FarmerCreate, _: None = Depends(password_turn), actor: User = Depends(admin_only),
                  db: Session = Depends(get_db)):
    _check_exists(db, Hub, data.nearest_hub_id, "Hub")
    user = _new_user(db, data, UserRole.FARMER, "kn")
    farmer = Farmer(user_id=user.id, default_min_kg=get_setting(db, "default_farmer_threshold_kg"), approved=True)
    db.add(farmer)
    values = data.model_dump(exclude={"phone", "password", "name"}, exclude_none=True)
    _apply(farmer, user, values)
    audit(db, actor, "farmer.create", "farmer", user.id, after=values)
    db.commit()
    return _farmer_out(farmer)


@router.put("/farmers/{user_id}")
def update_farmer(user_id: uuid.UUID, data: FarmerUpdate, actor: User = Depends(admin_only), db: Session = Depends(get_db)):
    farmer = db.get(Farmer, user_id)
    if farmer is None:
        raise NotFoundException("Farmer", user_id)
    _check_exists(db, Hub, data.nearest_hub_id, "Hub")
    values = data.model_dump(exclude_none=True)
    before = _apply(farmer, farmer.user, dict(values))
    audit(db, actor, "farmer.update", "farmer", user_id, before, values)
    db.commit()
    return _farmer_out(farmer)


# ── Buyers ────────────────────────────────────────────────────────────────────

def _amounts_due(db: Session) -> dict[uuid.UUID, int]:
    return dict(
        db.query(Payment.party_id, func.sum(Payment.amount))
        .filter(Payment.direction == PaymentDirection.IN, Payment.status == PaymentStatus.PENDING)
        .group_by(Payment.party_id).all()
    )


@router.get("/buyers")
def list_buyers(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    due = _amounts_due(db)
    rows = db.query(Buyer).options(joinedload(Buyer.user), joinedload(Buyer.delivery_hub)).order_by(Buyer.business_name).all()
    return {"items": [_buyer_out(row, int(due.get(row.user_id, 0))) for row in rows], "total": len(rows)}


@router.put("/buyers/{user_id}")
def update_buyer(user_id: uuid.UUID, data: BuyerUpdate, actor: User = Depends(admin_only), db: Session = Depends(get_db)):
    buyer = db.get(Buyer, user_id)
    if buyer is None:
        raise NotFoundException("Buyer", user_id)
    _check_exists(db, Hub, data.delivery_hub_id, "Hub")
    values = data.model_dump(exclude_none=True)
    before = _apply(buyer, buyer.user, dict(values))
    audit(db, actor, "buyer.update", "buyer", user_id, before, values)
    db.commit()
    return _buyer_out(buyer, int(_amounts_due(db).get(user_id, 0)))


# ── Drivers and vehicles ──────────────────────────────────────────────────────

def _hub_names(db: Session) -> dict[uuid.UUID, str]:
    return dict(db.query(Hub.id, Hub.name).all())


@router.get("/drivers")
def list_drivers(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    hubs = _hub_names(db)
    rows = db.query(Driver).options(joinedload(Driver.user), joinedload(Driver.vehicle)).all()
    items = sorted((_driver_out(row, hubs) for row in rows), key=lambda item: item["name"] or "")
    return {"items": items, "total": len(items)}


@router.post("/drivers", status_code=201)
def create_driver(data: DriverCreate, _: None = Depends(password_turn), actor: User = Depends(admin_only),
                  db: Session = Depends(get_db)):
    _check_exists(db, Vehicle, data.vehicle_id, "Vehicle")
    _check_exists(db, Hub, data.home_hub_id, "Hub")
    user = _new_user(db, data, UserRole.DRIVER, "kn")
    driver = Driver(user_id=user.id, licence_no=data.licence_no, vehicle_id=data.vehicle_id,
                    home_hub_id=data.home_hub_id, on_duty=True)
    db.add(driver)
    audit(db, actor, "driver.create", "driver", user.id, after=data.model_dump(exclude={"phone", "password"}))
    db.commit()
    db.refresh(driver)
    return _driver_out(driver, _hub_names(db))


@router.put("/drivers/{user_id}")
def update_driver(user_id: uuid.UUID, data: DriverUpdate, actor: User = Depends(admin_only), db: Session = Depends(get_db)):
    driver = db.get(Driver, user_id)
    if driver is None:
        raise NotFoundException("Driver", user_id)
    _check_exists(db, Vehicle, data.vehicle_id, "Vehicle")
    _check_exists(db, Hub, data.home_hub_id, "Hub")
    values = data.model_dump(exclude_none=True)
    before = _apply(driver, driver.user, dict(values))
    audit(db, actor, "driver.update", "driver", user_id, before, values)
    db.commit()
    db.refresh(driver)
    return _driver_out(driver, _hub_names(db))


@router.get("/vehicles")
def list_vehicles(_: User = Depends(admin_only), db: Session = Depends(get_db)):
    rows = db.query(Vehicle).order_by(Vehicle.reg_no).all()
    return {"items": [_vehicle_out(row) for row in rows], "total": len(rows)}


@router.post("/vehicles", status_code=201)
def create_vehicle(data: VehicleCreate, actor: User = Depends(admin_only), db: Session = Depends(get_db)):
    reg_no = " ".join(data.reg_no.upper().split())
    if db.query(Vehicle.id).filter_by(reg_no=reg_no).first():
        raise ConflictException("This vehicle is already registered")
    vehicle = Vehicle(**data.model_dump(exclude={"reg_no"}), reg_no=reg_no)
    db.add(vehicle)
    db.flush()
    audit(db, actor, "vehicle.create", "vehicle", vehicle.id, after=data.model_dump())
    db.commit()
    return _vehicle_out(vehicle)
