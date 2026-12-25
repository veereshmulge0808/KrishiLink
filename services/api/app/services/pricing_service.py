"""Published prices: which one a buyer is quoted, and how a new one is published."""
import uuid
from datetime import date, timedelta
from typing import Iterable

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from app.core.clock import ist_today
from app.core.exceptions import BusinessRuleException, ConflictException, NotFoundException
from app.models.base import utc_now
from app.models.crop import Crop
from app.models.enums import ListingStatus, OrderStatus
from app.models.listing import FarmerListing
from app.models.order import Order, OrderItem
from app.models.platform import AuditLog
from app.models.pricing import PublishedPrice
from app.models.user import User
from app.services.audit_service import audit
from app.services.events import publish_marketplace_event
from app.services.listing_service import check_cutoff_passed

# Harvest that comes to us on its day. Listings below the minimum weight may not be collected
_COMING = (ListingStatus.ELIGIBLE, ListingStatus.SCHEDULED, ListingStatus.COLLECTED)


def quoted_prices(db: Session, crop_ids: Iterable[uuid.UUID], today: date) -> dict[uuid.UUID, PublishedPrice]:
    """
    The price a buyer sees and pays: the newest one published for any day up to tomorrow.

    Prices for tomorrow are published in the afternoon, so evening orders use them at once.
    """
    crop_ids = list(crop_ids)
    if not crop_ids:
        return {}
    newest = (
        db.query(PublishedPrice.crop_id, func.max(PublishedPrice.date).label("day"))
        .filter(PublishedPrice.crop_id.in_(crop_ids), PublishedPrice.date <= today + timedelta(days=1),
                PublishedPrice.reference > 0)
        .group_by(PublishedPrice.crop_id)
        .subquery()
    )
    rows = db.query(PublishedPrice).join(
        newest, and_(PublishedPrice.crop_id == newest.c.crop_id, PublishedPrice.date == newest.c.day)
    )
    return {row.crop_id: row for row in rows}


def find_crop(db: Session, reference: str) -> Crop:
    """Find a crop by id or slug. Forecast ids such as ``french_beans`` match ``french-beans``."""
    try:
        crop = db.get(Crop, uuid.UUID(reference))
    except ValueError:
        slug = reference.strip().lower().replace("_", "-")
        crop = db.query(Crop).filter(Crop.slug == slug).first()
    if crop is None or not crop.active:
        raise NotFoundException("Crop", reference)
    return crop


def suggest_price(db: Session, farmer: User, crop: Crop, low: int, high: int) -> None:
    """Keep the price range (paise) a farmer gave for a new crop. The team sees it when setting the first price."""
    audit(db, farmer, "price.suggest", "crop", crop.id, None, {"low": low, "high": high})


def _paise(price: PublishedPrice) -> dict:
    return {name: round(float(getattr(price, name)) * 100) for name in ("low", "high", "reference")}


def crops_without_price(db: Session, day: date) -> list[dict]:
    """Active crops with no price for this day, with what is known: the last price, or the farmer's suggestion."""
    priced = db.query(PublishedPrice.crop_id).filter(PublishedPrice.date == day)
    crops = db.query(Crop).filter(Crop.active.is_(True), Crop.id.notin_(priced)).order_by(Crop.name_en).all()
    ids = [crop.id for crop in crops]
    last = quoted_prices(db, ids, day - timedelta(days=1))
    suggested = {
        row.entity_id: (row.after, name) for row, name in
        db.query(AuditLog, User.name).outerjoin(User, User.id == AuditLog.user_id)
        .filter(AuditLog.action == "price.suggest", AuditLog.entity_id.in_(ids)).order_by(AuditLog.id)
    }
    rows = []
    for crop in crops:
        price = last.get(crop.id)
        suggestion, farmer = suggested.get(crop.id, (None, None)) if price is None else (None, None)
        rows.append({
            "crop_id": crop.id, "slug": crop.slug, "name_en": crop.name_en, "name_kn": crop.name_kn,
            "last_price": None if price is None else {**_paise(price), "date": price.date},
            "suggestion": suggestion, "suggested_by": farmer,
        })
    return rows


def day_trade(db: Session, day: date) -> dict[uuid.UUID, dict]:
    """
    What is already ordered and listed for a day, by crop.

    A buyer pays the price at the time of ordering, a farmer the price of the day. ``ordered_price`` is
    the average the buyers pay (paise per kg), so the team sees what a new price costs on these orders.
    """
    ordered: dict[uuid.UUID, tuple[float, float]] = {}
    rows = db.query(OrderItem, Order.status).join(Order, Order.id == OrderItem.order_id).filter(
        Order.delivery_date == day, Order.status != OrderStatus.CANCELLED)
    for item, status in rows:
        asked = status == OrderStatus.PLACED or item.confirmed_kg is None
        kg = float(item.qty_kg if asked else item.confirmed_kg)
        kg_before, value = ordered.get(item.crop_id, (0.0, 0.0))
        ordered[item.crop_id] = (kg_before + kg, value + kg * (item.price_per_kg_locked or 0))
    listed = dict(
        db.query(FarmerListing.crop_id, func.sum(FarmerListing.est_kg))
        .filter(FarmerListing.listing_date == day, FarmerListing.status.in_(_COMING))
        .group_by(FarmerListing.crop_id)
    )
    return {
        crop_id: {
            "ordered_kg": round(ordered.get(crop_id, (0.0, 0.0))[0], 2),
            "ordered_price": round(ordered[crop_id][1] / ordered[crop_id][0]) if ordered.get(crop_id, (0,))[0] else None,
            "listed_kg": round(float(listed.get(crop_id) or 0), 2),
        }
        for crop_id in {*ordered, *listed}
    }


def order_fees(db: Session, day: date) -> int:
    """Our service and delivery fee on the orders for a day, in paise."""
    return int(db.query(func.coalesce(func.sum(Order.delivery_fee), 0)).filter(
        Order.delivery_date == day, Order.status != OrderStatus.CANCELLED).scalar())


def promised_crops(db: Session, day: date) -> set[uuid.UUID]:
    """
    Crops whose price for this day may no longer go down.

    Until the listing cut-off a farmer who does not like the price can take the harvest back. After it
    they cannot, so from then on the price they saw is the least they are paid.
    """
    if not check_cutoff_passed(day, db):
        return set()
    return {crop_id for crop_id, in db.query(FarmerListing.crop_id).filter(
        FarmerListing.listing_date == day,
        FarmerListing.status.notin_([ListingStatus.CANCELLED, ListingStatus.EXPIRED])).distinct()}


def publish_prices(db: Session, actor: User, price_date: date, items: list) -> list[PublishedPrice]:
    """
    Publish one price per crop for a day.

    The very first price of a crop also counts for today, so a farmer whose new crop is collected
    before that day can still be paid.
    """
    published = []
    today = ist_today()
    promised = promised_crops(db, price_date)
    for item in items:
        crop = find_crop(db, item.crop)
        reference = item.reference if item.reference is not None else round((item.low + item.high) / 2)
        if not item.low <= reference <= item.high:
            raise BusinessRuleException(f"The price for {crop.name_en} must be between its low and high")
        old = db.get(PublishedPrice, (price_date, crop.id))
        if old is not None and crop.id in promised and reference < _paise(old)["reference"]:
            raise ConflictException(
                f"Farmers can no longer take back their {crop.name_en}, so its price for this day can go up but not down")
        first = price_date > today and db.query(PublishedPrice.date).filter_by(crop_id=crop.id).first() is None
        for day in (today, price_date) if first else (price_date,):
            row = db.get(PublishedPrice, (day, crop.id))
            before = None if row is None else {"low": row.low, "high": row.high, "reference": row.reference}
            if row is None:
                row = PublishedPrice(date=day, crop_id=crop.id)
                db.add(row)
            row.low, row.high, row.reference = item.low / 100, item.high / 100, reference / 100
            row.overridden = bool(item.override_reason)
            row.override_reason = item.override_reason
            row.published_by, row.published_at = actor.id, utc_now()
            audit(db, actor, "price.publish", "crop", crop.id, before,
                  {"date": day, "low": row.low, "high": row.high, "reference": row.reference,
                   "reason": item.override_reason})
        published.append(row)
    db.commit()
    publish_marketplace_event("price.published", {"date": str(price_date), "crops": len(published)})
    return published
