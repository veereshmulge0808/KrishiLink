import uuid
from datetime import date, datetime, timezone, timedelta
from typing import Optional, List
from sqlalchemy.orm import Session
from app.core.clock import IST
from app.models.listing import FarmerListing
from app.models.user import Farmer, FarmerCropThreshold
from app.models.crop import Crop
from app.models.enums import ListingStatus
from app.core.exceptions import NotFoundException, CutoffPassedException, ConflictException
from app.services.settings_service import get_setting, get_time_setting


def get_applicable_threshold(db: Session, farmer_id: uuid.UUID, crop_id: uuid.UUID) -> float:
    # 1. Per-crop override for this farmer
    threshold_rec = db.query(FarmerCropThreshold).filter(
        FarmerCropThreshold.farmer_id == farmer_id,
        FarmerCropThreshold.crop_id == crop_id
    ).first()
    if threshold_rec and threshold_rec.min_kg > 0:
        return float(threshold_rec.min_kg)

    # 2. Farmer's default threshold
    farmer = db.query(Farmer).filter(Farmer.user_id == farmer_id).first()
    if farmer and farmer.default_min_kg > 0:
        return float(farmer.default_min_kg)

    # 3. Crop's default threshold
    crop = db.query(Crop).filter(Crop.id == crop_id).first()
    if crop and crop.default_min_kg > 0:
        return float(crop.default_min_kg)

    return float(get_setting(db, "default_farmer_threshold_kg"))


def check_cutoff_passed(listing_date: date, db: Optional[Session] = None) -> bool:
    """True once the evening before the listing date passes the cutoff time (IST)."""
    return datetime.now(timezone.utc) > listing_cutoff(listing_date, db)


def listing_cutoff(listing_date: date, db: Optional[Session] = None) -> datetime:
    return datetime.combine(
        listing_date - timedelta(days=1), get_time_setting(db, "listing_cutoff_time"), tzinfo=IST
    )


def refuse_if_closed(db: Session, listing_date: date, action: str) -> None:
    """The routes and the prices are made from the list, so nothing in it changes once it has closed."""
    if check_cutoff_passed(listing_date, db):
        raise CutoffPassedException(cutoff_time=f"D-1 {get_setting(db, 'listing_cutoff_time')} IST", action=action)


def create_or_update_listing(
    db: Session,
    farmer_id: uuid.UUID,
    crop_id: uuid.UUID,
    listing_date: date,
    est_kg: float,
    ready_from: Optional[datetime] = None,
    ready_by: Optional[datetime] = None,
) -> FarmerListing:
    crop = db.query(Crop).filter(Crop.id == crop_id, Crop.active == True).first()
    if not crop:
        raise NotFoundException("Crop", crop_id)

    refuse_if_closed(db, listing_date, "new listings or edits")

    min_kg = get_applicable_threshold(db, farmer_id, crop_id)

    # Check eligibility against threshold
    if est_kg >= min_kg:
        status = ListingStatus.ELIGIBLE
    else:
        status = ListingStatus.INELIGIBLE

    # Check if a listing already exists for (farmer_id, crop_id, listing_date)
    listing = db.query(FarmerListing).filter(
        FarmerListing.farmer_id == farmer_id,
        FarmerListing.crop_id == crop_id,
        FarmerListing.listing_date == listing_date
    ).with_for_update().first()

    if listing:
        if listing.status in (ListingStatus.SCHEDULED, ListingStatus.COLLECTED):
            raise ConflictException("The listing has already been scheduled or collected")
        listing.est_kg = est_kg
        listing.ready_from = ready_from
        listing.ready_by = ready_by
        listing.status = status
        listing.min_kg_applied = min_kg
    else:
        listing = FarmerListing(
            farmer_id=farmer_id,
            crop_id=crop_id,
            listing_date=listing_date,
            est_kg=est_kg,
            ready_from=ready_from,
            ready_by=ready_by,
            status=status,
            min_kg_applied=min_kg
        )
        db.add(listing)

    db.commit()
    db.refresh(listing)
    return listing
