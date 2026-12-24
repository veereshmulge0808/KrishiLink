"""Published prices: which one a buyer is quoted, and how a new one is published."""
import uuid
from datetime import date, timedelta
from typing import Iterable

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from app.core.clock import ist_today
from app.core.exceptions import BusinessRuleException, NotFoundException
from app.models.base import utc_now
from app.models.crop import Crop
from app.models.platform import AuditLog
from app.models.pricing import PublishedPrice
from app.models.user import User
from app.services.audit_service import audit
from app.services.events import publish_marketplace_event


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


def publish_prices(db: Session, actor: User, price_date: date, items: list) -> list[PublishedPrice]:
    """
    Publish one price per crop for a day.

    The very first price of a crop also counts for today, so a farmer whose new crop is collected
    before that day can still be paid.
    """
    published = []
    today = ist_today()
    for item in items:
        crop = find_crop(db, item.crop)
        reference = item.reference if item.reference is not None else round((item.low + item.high) / 2)
        if not item.low <= reference <= item.high:
            raise BusinessRuleException(f"The price for {crop.name_en} must be between its low and high")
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
