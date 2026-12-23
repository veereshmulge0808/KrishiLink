"""Published prices: which one a buyer is quoted, and how a new one is published."""
import uuid
from datetime import date, timedelta
from typing import Iterable

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from app.core.exceptions import BusinessRuleException, NotFoundException
from app.models.base import utc_now
from app.models.crop import Crop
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


def publish_prices(db: Session, actor: User, price_date: date, items: list) -> list[PublishedPrice]:
    published = []
    for item in items:
        crop = find_crop(db, item.crop)
        reference = item.reference if item.reference is not None else round((item.low + item.high) / 2)
        if not item.low <= reference <= item.high:
            raise BusinessRuleException(f"The price for {crop.name_en} must be between its low and high")
        row = db.get(PublishedPrice, (price_date, crop.id))
        before = None if row is None else {"low": row.low, "high": row.high, "reference": row.reference}
        if row is None:
            row = PublishedPrice(date=price_date, crop_id=crop.id)
            db.add(row)
        row.low, row.high, row.reference = item.low / 100, item.high / 100, reference / 100
        row.overridden = bool(item.override_reason)
        row.override_reason = item.override_reason
        row.published_by, row.published_at = actor.id, utc_now()
        audit(db, actor, "price.publish", "crop", crop.id, before,
              {"date": price_date, "low": row.low, "high": row.high, "reference": row.reference,
               "reason": item.override_reason})
        published.append(row)
    db.commit()
    publish_marketplace_event("price.published", {"date": str(price_date), "crops": len(published)})
    return published
