import re
import uuid
from collections import defaultdict
from datetime import date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from app.core.clock import ist_today
from app.database import get_db
from app.models.crop import Crop
from app.models.listing import FarmerListing
from app.models.pricing import PublishedPrice
from app.models.stock import StockLedger
from app.models.hub import Hub
from app.models.user import User, Farmer
from app.models.enums import StockStatus, ListingStatus, UserRole
from app.schemas.admin import PublishPriceItem
from app.schemas.crop import (
    CropCreate,
    CropResponse,
    CropCatalogItem,
    CropCatalogResponse,
    ClosingTimesResponse,
    FeesResponse,
    TodayPricesResponse,
    MarketplaceListingItem,
    MarketplaceListingsResponse,
    ALLOWED_CROP_CATEGORIES,
)
from app.core.dependencies import require_roles
from app.core.exceptions import NotFoundException, ConflictException
from app.services.events import publish_marketplace_event
from app.services.pricing_service import publish_prices, quoted_prices, suggest_price
from app.services.settings_service import fee_steps, get_settings

router = APIRouter(prefix="", tags=["Catalog & Prices"])

_CATEGORY_ALIASES = {"root": "roots"}
_ACTIVE_MARKETPLACE_STATUSES = (ListingStatus.ELIGIBLE, ListingStatus.SCHEDULED)


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return slug[:60] or f"crop-{uuid.uuid4().hex[:8]}"


def _normalize_category(category: Optional[str]) -> str:
    raw = (category or "fruit_veg").strip().lower()
    raw = _CATEGORY_ALIASES.get(raw, raw)
    return raw if raw in ALLOWED_CROP_CATEGORIES else "fruit_veg"


def _serialize_price(p: PublishedPrice) -> dict:
    return {
        "low": int(round(float(p.low) * 100)),
        "high": int(round(float(p.high) * 100)),
        "reference": int(round(float(p.reference) * 100)),
        "currency": "INR_PAISE_PER_KG",
        "date": str(p.date),
    }


def _load_price_maps(db: Session, crop_ids: list[uuid.UUID], today: date) -> tuple[dict, dict]:
    """Split quoted prices into current ones and older, indicative ones."""
    quotes = quoted_prices(db, crop_ids, today)
    current = {crop_id: price for crop_id, price in quotes.items() if price.date >= today}
    return current, {crop_id: price for crop_id, price in quotes.items() if crop_id not in current}


def _load_farmer_supply(db: Session, crop_ids: list[uuid.UUID], today: date) -> dict[uuid.UUID, dict]:
    if not crop_ids:
        return {}
    rows = (
        db.query(
            FarmerListing.crop_id,
            FarmerListing.est_kg,
            FarmerListing.ready_by,
            FarmerListing.created_at,
            Farmer.village,
        )
        .outerjoin(Farmer, Farmer.user_id == FarmerListing.farmer_id)
        .filter(
            FarmerListing.crop_id.in_(crop_ids),
            FarmerListing.status.in_(_ACTIVE_MARKETPLACE_STATUSES),
            FarmerListing.listing_date >= today,
        )
        .all()
    )
    summary: dict[uuid.UUID, dict] = defaultdict(
        lambda: {
            "kg": 0.0,
            "count": 0,
            "villages": set(),
            "next_ready_by": None,
            "latest_listing_at": None,
        }
    )
    for crop_id, est_kg, ready_by, created_at, village in rows:
        bucket = summary[crop_id]
        bucket["kg"] += float(est_kg or 0.0)
        bucket["count"] += 1
        if village:
            bucket["villages"].add(village)
        if ready_by is not None:
            if bucket["next_ready_by"] is None or ready_by < bucket["next_ready_by"]:
                bucket["next_ready_by"] = ready_by
        if created_at is not None:
            if bucket["latest_listing_at"] is None or created_at > bucket["latest_listing_at"]:
                bucket["latest_listing_at"] = created_at
    return summary


@router.get("/crops", response_model=CropCatalogResponse)
def list_crops(
    query: Optional[str] = Query(None, description="Search term for crop name"),
    category: Optional[str] = Query(None, description="leafy, roots, fruit_veg, gourds, herbs"),
    organic: Optional[bool] = Query(None, description="Filter organic vs regular"),
    has_farmer_supply: Optional[bool] = Query(None, description="Filter crops with active farmer listings"),
    db: Session = Depends(get_db),
):
    q = db.query(Crop).filter(Crop.active == True)
    if query:
        pattern = f"%{query.strip()}%"
        q = q.filter(or_(Crop.name_en.ilike(pattern), Crop.name_kn.ilike(pattern), Crop.slug.ilike(pattern)))
    if category in {"root", "roots"}:
        q = q.filter(Crop.category.in_(["root", "roots"]))
    elif category and category != "all":
        q = q.filter(Crop.category == category)
    if organic is not None:
        q = q.filter(Crop.is_organic == organic)

    items = _catalog_items(db, q.order_by(Crop.name_en).all())
    if has_farmer_supply is True:
        items = [item for item in items if item["farmer_available_kg"] > 0]
    elif has_farmer_supply is False:
        items = [item for item in items if item["farmer_available_kg"] == 0]
    return {"items": items, "total": len(items)}


@router.post("/crops", response_model=CropCatalogItem, status_code=status.HTTP_201_CREATED)
def create_crop(
    data: CropCreate,
    current_user: User = Depends(require_roles(UserRole.FARMER, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: Session = Depends(get_db),
):
    """
    Add a crop to the shared catalog, so farmers can list it and buyers can see it.

    A price from the team is published at once. A farmer's price is only a suggestion: buyers can
    order the crop after the team has set its price.
    """
    name_en = data.name_en.strip()
    slug = _slugify(name_en)
    existing = db.query(Crop).filter(or_(Crop.slug == slug, func.lower(Crop.name_en) == name_en.lower())).first()
    if existing:
        raise ConflictException(
            f"Crop '{existing.name_en}' already exists in the catalog",
        )

    category = _normalize_category(data.category)
    crop = Crop(
        slug=slug,
        name_en=name_en,
        name_kn=(data.name_kn or "").strip() or name_en,
        category=category,
        is_organic=data.is_organic,
        unit=(data.unit or "kg").strip().lower(),
        shelf_life_hours=data.shelf_life_hours,
        perishability=data.perishability,
        min_order_kg=data.min_order_kg,
        default_min_kg=data.default_min_kg,
        active=True,
    )
    db.add(crop)
    db.flush()

    if data.price_low is not None and data.price_high is not None:
        band = {"low": round(data.price_low * 100), "high": round(data.price_high * 100)}  # paise
        if current_user.role == UserRole.FARMER:
            suggest_price(db, current_user, crop, **band)
        else:
            publish_prices(db, current_user, ist_today() + timedelta(days=1), [PublishPriceItem(crop=str(crop.id), **band)])

    db.commit()
    db.refresh(crop)

    publish_marketplace_event(
        "crop.created",
        {
            "crop_id": str(crop.id),
            "name_en": crop.name_en,
            "name_kn": crop.name_kn,
            "category": crop.category,
            "created_by_role": current_user.role.value,
        },
    )
    return _catalog_items(db, [crop])[0]


def _catalog_items(db: Session, crops: list[Crop]) -> list[dict]:
    if not crops:
        return []
    crop_ids = [crop.id for crop in crops]
    today = ist_today()
    price_map, latest_price_map = _load_price_maps(db, crop_ids, today)
    farmer_supply = _load_farmer_supply(db, crop_ids, today)

    balances = (
        db.query(StockLedger.crop_id, func.sum(StockLedger.delta_kg).label("kg"))
        .join(Hub, Hub.id == StockLedger.hub_id)
        .filter(Hub.active.is_(True), StockLedger.crop_id.in_(crop_ids))
        .group_by(StockLedger.crop_id, StockLedger.hub_id)
        .subquery()
    )
    best_balances = dict(
        db.query(balances.c.crop_id, func.max(balances.c.kg)).group_by(balances.c.crop_id).all()
    )

    items = []
    for c in crops:
        p = price_map.get(c.id)
        latest_p = latest_price_map.get(c.id)
        price_info = None if p is None else _serialize_price(p)
        latest_price_info = price_info if price_info is not None else (
            None if latest_p is None else _serialize_price(latest_p)
        )

        hub_kg = float(best_balances.get(c.id) or 0.0)
        supply = farmer_supply.get(c.id)
        farmer_kg = float(supply["kg"]) if supply else 0.0
        farmer_count = int(supply["count"]) if supply else 0
        farmer_villages = sorted(supply["villages"])[:5] if supply else []
        total_kg = max(0.0, hub_kg) + farmer_kg

        availability = StockStatus.OUT
        if total_kg > 0:
            availability = StockStatus.LOW if total_kg < float(c.min_order_kg) else StockStatus.SUFFICIENT

        items.append({
            "id": c.id,
            "slug": c.slug,
            "name_en": c.name_en,
            "name_kn": c.name_kn,
            "category": c.category,
            "is_organic": c.is_organic,
            "unit": c.unit,
            "shelf_life_hours": c.shelf_life_hours,
            "perishability": c.perishability,
            "min_order_kg": float(c.min_order_kg),
            "default_min_kg": float(c.default_min_kg),
            "icon_url": c.icon_url,
            "active": c.active,
            "price": price_info,
            "latest_price": latest_price_info,
            "availability": availability,
            "hub_available_kg": round(max(0.0, hub_kg), 2),
            "farmer_available_kg": round(farmer_kg, 2),
            "farmer_listing_count": farmer_count,
            "farmer_villages": farmer_villages,
            "next_ready_by": supply["next_ready_by"] if supply else None,
            "latest_listing_at": supply["latest_listing_at"] if supply else None,
        })

    return items


@router.get("/catalog/crops/{id}", response_model=CropCatalogItem)
def get_catalog_crop(id: uuid.UUID, db: Session = Depends(get_db)):
    crop = db.query(Crop).filter(Crop.id == id, Crop.active.is_(True)).first()
    if crop is None:
        raise NotFoundException("Crop", id)
    return _catalog_items(db, [crop])[0]


def _query_marketplace_listings(
    db: Session,
    *,
    crop_id: Optional[uuid.UUID] = None,
    category: Optional[str] = None,
    query: Optional[str] = None,
    organic: Optional[bool] = None,
    include_all: bool = False,
) -> list[MarketplaceListingItem]:
    today = ist_today()
    q = (
        db.query(FarmerListing, Crop, Farmer, User)
        .join(Crop, Crop.id == FarmerListing.crop_id)
        .outerjoin(Farmer, Farmer.user_id == FarmerListing.farmer_id)
        .outerjoin(User, User.id == FarmerListing.farmer_id)
        .filter(
            Crop.active.is_(True),
            FarmerListing.status.in_(_ACTIVE_MARKETPLACE_STATUSES),
        )
    )
    if not include_all:
        q = q.filter(FarmerListing.listing_date >= today)
    if crop_id is not None:
        q = q.filter(FarmerListing.crop_id == crop_id)
    if category in {"root", "roots"}:
        q = q.filter(Crop.category.in_(["root", "roots"]))
    elif category and category != "all":
        q = q.filter(Crop.category == category)
    if organic is not None:
        q = q.filter(Crop.is_organic == organic)
    if query:
        pattern = f"%{query.strip()}%"
        q = q.filter(
            or_(
                Crop.name_en.ilike(pattern),
                Crop.name_kn.ilike(pattern),
                Farmer.village.ilike(pattern),
                Farmer.district.ilike(pattern),
            )
        )

    rows = q.order_by(FarmerListing.created_at.desc()).all()
    crop_ids = list({crop.id for _, crop, _, _ in rows})
    today_map, latest_map = _load_price_maps(db, crop_ids, today)

    items: list[MarketplaceListingItem] = []
    for listing, crop, farmer, user in rows:
        p = today_map.get(crop.id)
        indicative = False
        if p is None:
            p = latest_map.get(crop.id)
            indicative = p is not None
        items.append(
            MarketplaceListingItem(
                id=listing.id,
                crop_id=crop.id,
                crop_name_en=crop.name_en,
                crop_name_kn=crop.name_kn,
                category=crop.category,
                is_organic=crop.is_organic,
                unit=crop.unit,
                est_kg=float(listing.est_kg),
                listing_date=listing.listing_date,
                ready_by=listing.ready_by,
                status=listing.status,
                farmer_name=(user.name if user and user.name else "Verified Farmer"),
                village=farmer.village if farmer else None,
                taluk=farmer.taluk if farmer else None,
                district=farmer.district if farmer else None,
                price=_serialize_price(p) if p is not None else None,
                price_is_indicative=indicative,
                created_at=listing.created_at,
            )
        )
    return items


@router.get("/marketplace/listings", response_model=MarketplaceListingsResponse)
def list_marketplace_listings(
    crop_id: Optional[uuid.UUID] = Query(None),
    category: Optional[str] = Query(None),
    query: Optional[str] = Query(None),
    organic: Optional[bool] = Query(None),
    include_all: bool = Query(False, description="Include past eligible listings for inspection"),
    db: Session = Depends(get_db),
):
    """Privacy-safe buyer marketplace feed of farmer-posted crops ready for collection."""
    items = _query_marketplace_listings(
        db,
        crop_id=crop_id,
        category=category,
        query=query,
        organic=organic,
        include_all=include_all,
    )
    return {"items": items, "total": len(items)}


@router.get("/catalog/crops/{id}/listings", response_model=MarketplaceListingsResponse)
def get_crop_marketplace_listings(id: uuid.UUID, db: Session = Depends(get_db)):
    crop = db.query(Crop).filter(Crop.id == id, Crop.active.is_(True)).first()
    if crop is None:
        raise NotFoundException("Crop", id)
    items = _query_marketplace_listings(db, crop_id=id)
    return {"items": items, "total": len(items)}


@router.get("/crops/{id}", response_model=CropResponse)
def get_crop_detail(id: uuid.UUID, db: Session = Depends(get_db)):
    crop = db.query(Crop).filter(Crop.id == id).first()
    if not crop:
        raise NotFoundException("Crop", id)
    return crop


@router.get("/fees", response_model=FeesResponse)
def get_fees(db: Session = Depends(get_db)):
    """Who pays what, for the landing page and the basket. Public, like the prices."""
    rules = get_settings(db)
    return {"steps": fee_steps(db), "farmer_share_pct": 100 - rules["commission_pct"] - rules["logistics_share_pct"]}


@router.get("/closing-times", response_model=ClosingTimesResponse)
def get_closing_times(db: Session = Depends(get_db)):
    """The hours the team set, so that every page shows the ones the server keeps to. Public, like the fees."""
    rules = get_settings(db)
    return {"listing": rules["listing_cutoff_time"], "order": rules["order_cutoff_time"]}


@router.get("/prices/today", response_model=TodayPricesResponse)
def get_today_prices(db: Session = Depends(get_db)):
    today = ist_today()
    prices = db.query(PublishedPrice).filter(PublishedPrice.date == today).all()
    return {
        "date": str(today),
        "items": [
            {
                "crop_id": p.crop_id,
                "date": str(today),
                "low": int(round(float(p.low) * 100)),
                "high": int(round(float(p.high) * 100)),
                "reference": int(round(float(p.reference) * 100)),
                "currency": "INR_PAISE_PER_KG",
                "overridden": p.overridden,
            }
            for p in prices
        ],
    }
