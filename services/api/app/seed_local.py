"""
Fill the local SQLite database with sample data: python -m app.seed_local

Safe to run again. It adds only what is missing, so today's prices, listings and orders are always there.
All people and businesses are invented. It refuses to touch anything but a local development database.
"""
from __future__ import annotations

import json
import os
import secrets
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.clock import IST, ist_today
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import *  # noqa: F403 - registers every table
from app.models.enums import (
    HubType, LedgerReason, ListingStatus, OrderStatus, PaymentDirection, PaymentMode, PaymentStatus, UserRole,
)
from app.models.user import PasswordCredential
from app.services.password_service import hash_password, password_matches, set_password
from app.services.settings_service import fee_rate

LOCAL_PASSWORD = "123456"  # farmers, buyers and drivers only
FORECASTS = Path(__file__).resolve().parents[3] / "krishilink-ml/artifacts/published/latest/price_bands.json"

HUBS = [
    ("Yeshwanthpur Main Hub", HubType.MAIN, 13.0285, 77.5409, "Yeshwanthpur APMC, Bengaluru", 20000),
    ("Kolar Village Mini Hub", HubType.VILLAGE, 13.1360, 78.1290, "Vemgal, Kolar", 6000),
    ("Chikkaballapur Village Hub", HubType.VILLAGE, 13.4355, 77.7315, "Chikkaballapur", 6000),
    ("HSR Layout City Hub", HubType.CITY, 12.9116, 77.6389, "HSR Layout, Bengaluru", 4000),
    ("Whitefield City Hub", HubType.CITY, 12.9698, 77.7500, "Whitefield, Bengaluru", 4000),
    ("Doddaballapur Village Hub", HubType.VILLAGE, 13.2957, 77.5364, "Doddaballapur", 6000),
    ("Hoskote Village Hub", HubType.VILLAGE, 13.0707, 77.7982, "Hoskote", 6000),
    ("Jayanagar City Hub", HubType.CITY, 12.9250, 77.5938, "Jayanagar, Bengaluru", 4000),
    ("Malleshwaram City Hub", HubType.CITY, 13.0031, 77.5700, "Malleshwaram, Bengaluru", 4000),
]
# slug, English, Kannada, category, organic, shelf life (h), usual low and high price (Rs per kg)
CROPS = [
    ("tomato", "Tomato", "ಟೊಮೆಟೊ", "fruit_veg", False, 96, 18, 34),
    ("tomato-organic", "Tomato (Organic)", "ಟೊಮೆಟೊ (ಸಾವಯವ)", "fruit_veg", True, 96, 25, 46),
    ("onion", "Onion", "ಈರುಳ್ಳಿ", "roots", False, 336, 20, 34),
    ("potato", "Potato", "ಆಲೂಗಡ್ಡೆ", "roots", False, 336, 17, 26),
    ("carrot", "Carrot", "ಕ್ಯಾರೆಟ್", "roots", False, 168, 28, 60),
    ("french-beans", "French Beans", "ಹುರುಳಿಕಾಯಿ", "fruit_veg", False, 72, 22, 55),
    ("cabbage", "Cabbage", "ಎಲೆಕೋಸು", "leafy", False, 168, 8, 24),
    ("cauliflower", "Cauliflower", "ಹೂಕೋಸು", "leafy", False, 96, 16, 38),
    ("brinjal", "Brinjal", "ಬದನೆಕಾಯಿ", "fruit_veg", False, 96, 14, 44),
    ("green-chilli", "Green Chilli", "ಹಸಿ ಮೆಣಸಿನಕಾಯಿ", "fruit_veg", False, 120, 30, 50),
    ("capsicum", "Capsicum", "ದಪ್ಪ ಮೆಣಸಿನಕಾಯಿ", "fruit_veg", False, 96, 28, 62),
    ("coriander", "Coriander", "ಕೊತ್ತಂಬರಿ ಸೊಪ್ಪು", "leafy", False, 36, 25, 60),
]
FARMERS = [
    ("+919876543202", "Ramesh Gowda", "Vemgal", "Kolar", 13.1672, 78.0821, 1),
    ("+919876543211", "Muniyappa K", "Sugatur", "Kolar", 13.1755, 78.1512, 1),
    ("+919876543212", "Narayanappa", "Narasapura", "Kolar", 13.1395, 78.0052, 1),
    ("+919876543213", "Lakshmamma", "Nandi", "Chikkaballapur", 13.3873, 77.6990, 2),
    ("+919876543214", "Venkatesh Murthy", "Tubagere", "Doddaballapur", 13.3738, 77.5702, 5),
    ("+919876543215", "Gowramma", "Rajaghatta", "Doddaballapur", 13.3253, 77.5918, 5),
    ("+919876543216", "Syed Rafiq", "Jadigenahalli", "Hoskote", 13.0510, 77.8526, 6),
    ("+919876543217", "Chennamma", "Lakkondahalli", "Hoskote", 13.1081, 77.7763, 6),
]
DISTRICTS = {"Doddaballapur": "Bengaluru Rural", "Hoskote": "Bengaluru Rural"}  # the others are named like their taluk
BUYERS = [
    ("+919876543201", "Kiran Kumar", "HSR Tiffin Room", "restaurant", "14th Main, HSR Layout, Bengaluru", 12.9116, 77.6389, 3),
    ("+919876543231", "Divya S", "Whitefield Student Mess", "hostel", "Hope Farm Junction, Whitefield, Bengaluru", 12.9840, 77.7517, 4),
    ("+919876543232", "Imran P", "Koramangala Caterers", "caterer", "5th Block, Koramangala, Bengaluru", 12.9345, 77.6200, 3),
]
VEHICLES = [("KA-01-AB-1234", "Tata Ace", 750), ("KA-04-C-5678", "Bolero Pickup", 1300)]
DRIVERS = [("+919876543203", "Suresh Kumar", "KA0120180098765", 0), ("+919876543207", "Farzana Banu", "KA0420160043210", 1)]


def require_local_database() -> None:
    if not settings.is_development or make_url(settings.DATABASE_URL).get_backend_name() != "sqlite":
        raise SystemExit("Refusing to add sample data: this is not a local SQLite development database")


def _get_or_add(db: Session, model, find: dict, **values):
    row = db.scalar(select(model).filter_by(**find))
    if row is None:
        row = model(**find, **values)
        db.add(row)
        db.flush()
    return row


def _account(db: Session, phone: str, name: str, role: UserRole, password_hash: str) -> User:
    user = _get_or_add(db, User, {"phone": phone}, name=name, role=role, language="kn" if role == UserRole.FARMER else "en")
    if user.role == role and db.get(PasswordCredential, user.id) is None:
        db.add(PasswordCredential(user_id=user.id, password_hash=password_hash))
    return user


def staff_logins_file() -> Path | None:
    """Next to the database it belongs to. Git ignores it."""
    database = make_url(settings.DATABASE_URL).database
    return None if not database or database == ":memory:" else Path(database).with_suffix(".staff-logins.txt")


def _save_staff_login(user: User, password: str) -> None:
    file = staff_logins_file()
    if file is None:
        return
    old = file.read_text(encoding="utf-8").splitlines() if file.exists() else [
        "Staff logins for the sample data on this computer. Keep this file private: do not share or commit it.",
        "A password changed later in the app is not updated here.", "",
    ]
    lines = [line for line in old if user.phone[-10:] not in line]
    file.touch(mode=0o600)
    file.write_text("\n".join([*lines, f"{user.phone[-10:]}  {password}  {user.role.value}, {user.name}"]) + "\n", encoding="utf-8")


def _staff_account(db: Session, phone: str, name: str, role: UserRole) -> User:
    """
    Staff never get the public sample password. Each computer makes its own, and an older database
    that still has the sample one gets a new one too. STAFF_PASSWORD sets it for tests.
    """
    user = _get_or_add(db, User, {"phone": phone}, name=name, role=role, language="en")
    credential = db.get(PasswordCredential, user.id)
    if user.role != role or credential and not password_matches(LOCAL_PASSWORD, credential.password_hash):
        return user
    password = os.environ.get("STAFF_PASSWORD")
    if not password:
        letters = "abcdefghjkmnpqrstuvwxyz23456789"  # no look-alikes
        password = "-".join("".join(secrets.choice(letters) for _ in range(4)) for _ in range(4))
        _save_staff_login(user, password)
    set_password(db, user, password)
    return user


def _price_ranges() -> dict[str, tuple[float, float, float]]:
    """Forecast ranges when the ML service has published them, else the usual ranges above."""
    ranges = {slug: (low, high, (low + high) / 2) for slug, *_, low, high in CROPS}
    if FORECASTS.exists():
        for row in json.loads(FORECASTS.read_text(encoding="utf-8")):
            if row["hub_id"] == "hub_blr_main":
                ranges[row["crop_id"].replace("_", "-")] = (row["published_low"], row["published_high"], row["p50"])
    return ranges


def seed() -> None:
    require_local_database()
    Base.metadata.create_all(bind=engine)
    today = ist_today()
    tomorrow = today + timedelta(days=1)
    secret = hash_password(LOCAL_PASSWORD)

    with SessionLocal.begin() as db:
        # Only a new database gets every place. One that is in use keeps the hubs and farmers it has.
        known = set(db.scalars(select(Hub.name)))
        hubs = [
            _get_or_add(db, Hub, {"name": name}, type=kind, location={"lat": lat, "lng": lng}, address=address,
                        capacity_kg=capacity, active=True)
            for name, kind, lat, lng, address, capacity in HUBS if not known or name in known
        ]
        for hub in hubs[1:]:
            hub.parent_hub_id = hub.parent_hub_id or hubs[0].id
        crops = {
            slug: _get_or_add(db, Crop, {"slug": slug}, name_en=en, name_kn=kn, category=category, is_organic=organic,
                              shelf_life_hours=hours, min_order_kg=5, default_min_kg=20, active=True)
            for slug, en, kn, category, organic, hours, _, _ in CROPS
        }
        admin = _staff_account(db, "+919876543204", "Anita Rao", UserRole.ADMIN)
        staff = _staff_account(db, "+919876543205", "Praveen Nayak", UserRole.HUB_STAFF)
        _get_or_add(db, HubStaff, {"user_id": staff.id, "hub_id": hubs[0].id})

        farmers = []
        for phone, name, village, taluk, lat, lng, hub in FARMERS:
            if hub >= len(hubs):
                continue
            user = _account(db, phone, name, UserRole.FARMER, secret)
            _get_or_add(db, Farmer, {"user_id": user.id}, village=village, taluk=taluk, district=DISTRICTS.get(taluk, taluk), approved=True,
                        location={"lat": lat, "lng": lng}, nearest_hub_id=hubs[hub].id, default_min_kg=20)
            farmers.append(user)
        buyers = []
        for phone, name, business, kind, address, lat, lng, hub in BUYERS:
            user = _account(db, phone, name, UserRole.BUYER, secret)
            _get_or_add(db, Buyer, {"user_id": user.id}, business_name=business, business_type=kind, address=address,
                        location={"lat": lat, "lng": lng}, delivery_hub_id=hubs[hub].id, approved=True)
            buyers.append(user)
        vehicles = [_get_or_add(db, Vehicle, {"reg_no": reg}, type=kind, capacity_kg=kg, active=True) for reg, kind, kg in VEHICLES]
        for phone, name, licence, vehicle in DRIVERS:
            user = _account(db, phone, name, UserRole.DRIVER, secret)
            _get_or_add(db, Driver, {"user_id": user.id}, licence_no=licence, vehicle_id=vehicles[vehicle].id,
                        home_hub_id=hubs[vehicle].id, on_duty=True)

        ranges = _price_ranges()
        for slug, crop in crops.items():
            low, high, price = ranges[slug]
            for day in (today, tomorrow):
                _get_or_add(db, PublishedPrice, {"date": day, "crop_id": crop.id}, low=low, high=high,
                            reference=min(max(price, low), high), published_by=admin.id)
            if db.scalar(select(StockLedger.id).filter_by(hub_id=hubs[0].id, crop_id=crop.id).limit(1)) is None:
                db.add(StockLedger(hub_id=hubs[0].id, crop_id=crop.id, delta_kg=300, reason=LedgerReason.ADJUSTMENT,
                                   ref_type="opening_stock", created_by=admin.id))

        for user, slug, kg in zip(farmers, ("tomato", "french-beans", "cabbage", "carrot", "capsicum", "brinjal", "green-chilli", "coriander"),
                                  (180, 60, 240, 15, 90, 70, 40, 30)):
            find = {"farmer_id": user.id, "crop_id": crops[slug].id, "listing_date": tomorrow}
            ready = datetime.combine(tomorrow, time(5), tzinfo=IST).astimezone(timezone.utc)
            _get_or_add(db, FarmerListing, find, est_kg=kg, ready_by=ready, min_kg_applied=20,
                        status=ListingStatus.ELIGIBLE if kg >= 20 else ListingStatus.INELIGIBLE)

        for user, lines in zip(buyers, ({"tomato": 40, "onion": 25}, {"potato": 60}, {"cabbage": 30, "carrot": 20})):
            if db.scalar(select(Order.id).filter_by(buyer_id=user.id, delivery_date=tomorrow).limit(1)):
                continue
            buyer = db.get(Buyer, user.id)
            items = [
                OrderItem(crop_id=crops[slug].id, qty_kg=kg, confirmed_kg=0,
                          price_per_kg_locked=round(float(db.get(PublishedPrice, (tomorrow, crops[slug].id)).reference) * 100))
                for slug, kg in lines.items()
            ]
            subtotal, fee = sum(round(i.price_per_kg_locked * i.qty_kg) for i in items), sum(lines.values()) * fee_rate(db, sum(lines.values()))
            order = Order(buyer_id=user.id, delivery_hub_id=buyer.delivery_hub_id, delivery_date=tomorrow,
                          slot_start=time(8, 30), slot_end=time(11, 30), status=OrderStatus.PLACED, subtotal=subtotal,
                          delivery_fee=fee, total=subtotal + fee, payment_mode=PaymentMode.PREPAID,
                          delivery_address=buyer.address, items=items)
            db.add(order)
            db.flush()
            db.add(Payment(party_id=user.id, direction=PaymentDirection.IN, amount=order.total,
                           status=PaymentStatus.PENDING, order_id=order.id))


if __name__ == "__main__":
    seed()
    print(f"Sample data is ready for {ist_today()}. Password for every sample login: {LOCAL_PASSWORD}")
