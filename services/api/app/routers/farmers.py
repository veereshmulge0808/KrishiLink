import uuid
from datetime import date, datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User, Farmer, FarmerCropThreshold
from app.models.listing import FarmerListing
from app.models.crop import Crop
from app.models.pricing import PublishedPrice
from app.models.trip import Trip, TripStop
from app.models.listing import PickupReceipt
from app.models.payment import Settlement
from app.models.enums import UserRole, ListingStatus, StopStatus, TripStatus
from app.schemas.settlement import SettlementResponse, SettlementsResponse
from app.schemas.farmer import (
    FarmerProfileUpdate, FarmerProfileResponse,
    FarmerThresholdUpdate, FarmerThresholdResponse, FarmerThresholdUpdated, CropThresholdItem,
    FarmerListingCreate, FarmerListingUpdate, FarmerListingResponse, FarmerListingsResponse
)
from app.core.dependencies import require_roles
from app.core.exceptions import NotFoundException, ForbiddenException, CutoffPassedException
from app.services.listing_service import create_or_update_listing, check_cutoff_passed, get_applicable_threshold, listing_cutoff
from app.services.audit_service import audit
from app.services.events import publish_marketplace_event
from app.services.settlement_service import payout_references
from app.services.trip_service import last_known_location

router = APIRouter(prefix="/farmers/me", tags=["Farmer"])


def _profile_response(db: Session, farmer: Farmer) -> FarmerProfileResponse:
    thresholds = db.query(FarmerCropThreshold).filter(FarmerCropThreshold.farmer_id == farmer.user_id).all()
    loc = farmer.location or {}
    return FarmerProfileResponse(
        user_id=farmer.user_id,
        village=farmer.village,
        taluk=farmer.taluk,
        district=farmer.district,
        lat=loc.get("lat"),
        lng=loc.get("lng"),
        nearest_hub_id=farmer.nearest_hub_id,
        nearest_hub_name=farmer.nearest_hub.name if farmer.nearest_hub else None,
        land_acres=float(farmer.land_acres) if farmer.land_acres else None,
        default_min_kg=float(farmer.default_min_kg),
        upi_id=farmer.upi_id,
        reliability_score=float(farmer.reliability_score),
        approved=farmer.approved,
        crop_thresholds=[CropThresholdItem(crop_id=t.crop_id, min_kg=float(t.min_kg)) for t in thresholds]
    )


@router.get("", response_model=FarmerProfileResponse)
def get_farmer_profile(
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    farmer = db.query(Farmer).filter(Farmer.user_id == current_user.id).first()
    if not farmer:
        farmer = Farmer(user_id=current_user.id)
        db.add(farmer)
        db.commit()
        db.refresh(farmer)

    return _profile_response(db, farmer)


@router.put("", response_model=FarmerProfileResponse)
def update_farmer_profile(
    data: FarmerProfileUpdate,
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    farmer = db.query(Farmer).filter(Farmer.user_id == current_user.id).first()
    if not farmer:
        farmer = Farmer(user_id=current_user.id)
        db.add(farmer)

    if data.name is not None:
        current_user.name = data.name.strip()
    if data.village is not None:
        farmer.village = data.village
    if data.taluk is not None:
        farmer.taluk = data.taluk
    if data.district is not None:
        farmer.district = data.district
    if data.lat is not None and data.lng is not None:
        farmer.location = {"lat": data.lat, "lng": data.lng}
    if data.nearest_hub_id is not None:
        farmer.nearest_hub_id = data.nearest_hub_id
    if data.land_acres is not None:
        farmer.land_acres = data.land_acres
    if data.default_min_kg is not None:
        farmer.default_min_kg = data.default_min_kg
    if data.upi_id is not None and data.upi_id != (farmer.upi_id or ""):
        # Payouts go to this ID, so keep a record of every change
        audit(db, current_user, "farmer.upi_change", "farmer", farmer.user_id, {"upi_id": farmer.upi_id}, {"upi_id": data.upi_id})
        farmer.upi_id = data.upi_id or None

    db.commit()
    db.refresh(farmer)

    return _profile_response(db, farmer)


@router.get("/threshold", response_model=FarmerThresholdResponse)
def get_thresholds(
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    farmer = db.query(Farmer).filter(Farmer.user_id == current_user.id).first()
    if farmer is None:
        raise NotFoundException("Farmer profile", current_user.id)
    default_min = float(farmer.default_min_kg)
    thresholds = db.query(FarmerCropThreshold).filter(FarmerCropThreshold.farmer_id == current_user.id).all()

    return {
        "default_min_kg": default_min,
        "per_crop": [{"crop_id": t.crop_id, "min_kg": float(t.min_kg)} for t in thresholds]
    }


@router.put("/threshold", response_model=FarmerThresholdUpdated)
def update_thresholds(
    data: FarmerThresholdUpdate,
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    farmer = db.query(Farmer).filter(Farmer.user_id == current_user.id).with_for_update().first()
    if not farmer:
        farmer = Farmer(user_id=current_user.id)
        db.add(farmer)

    farmer.default_min_kg = data.default_min_kg

    if data.per_crop is not None:
        crop_ids = {item.crop_id for item in data.per_crop}
        found_ids = {crop_id for (crop_id,) in db.query(Crop.id).filter(Crop.id.in_(crop_ids)).all()}
        if missing_ids := crop_ids - found_ids:
            raise NotFoundException("Crop", next(iter(missing_ids)))
        db.query(FarmerCropThreshold).filter(FarmerCropThreshold.farmer_id == current_user.id).delete()
        for item in data.per_crop:
            t = FarmerCropThreshold(
                farmer_id=current_user.id,
                crop_id=item.crop_id,
                min_kg=item.min_kg
            )
            db.add(t)

    db.commit()
    return {"message": "Thresholds updated successfully", "default_min_kg": data.default_min_kg}


@router.post("/listings", response_model=FarmerListingResponse, status_code=status.HTTP_201_CREATED)
def submit_listing(
    data: FarmerListingCreate,
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    listing = create_or_update_listing(
        db=db,
        farmer_id=current_user.id,
        crop_id=data.crop_id,
        listing_date=data.listing_date,
        est_kg=data.est_kg,
        ready_from=data.ready_from,
        ready_by=data.ready_by,
        enforce_cutoff=False  # Allow flexible creation in pilot; enforcement checked in service
    )

    crop = db.query(Crop).filter(Crop.id == data.crop_id).first()
    msg_kn = "ಪಿಕಪ್‌ಗೆ ಅರ್ಹವಾಗಿದೆ" if listing.status == ListingStatus.ELIGIBLE else "ಕನಿಷ್ಠ ತೂಕಕ್ಕಿಂತ ಕಡಿಮೆಯಿದೆ"

    publish_marketplace_event(
        "listing.created",
        {
            "listing_id": str(listing.id),
            "crop_id": str(listing.crop_id),
            "crop_name": crop.name_en if crop else None,
            "est_kg": float(listing.est_kg),
            "listing_date": str(listing.listing_date),
            "status": listing.status.value,
        },
    )

    return FarmerListingResponse(
        id=listing.id,
        farmer_id=listing.farmer_id,
        crop_id=listing.crop_id,
        crop_name=crop.name_en if crop else None,
        crop_name_kn=crop.name_kn if crop else None,
        category=crop.category if crop else None,
        is_organic=bool(crop.is_organic) if crop else False,
        listing_date=listing.listing_date,
        est_kg=float(listing.est_kg),
        ready_from=listing.ready_from,
        ready_by=listing.ready_by,
        status=listing.status,
        min_kg_applied=float(listing.min_kg_applied) if listing.min_kg_applied else None,
        created_at=listing.created_at,
        message_kn=msg_kn,
        cutoff_at=listing_cutoff(listing.listing_date, db),
    )


@router.get("/listings", response_model=FarmerListingsResponse)
def get_farmer_listings(
    date: Optional[date] = Query(None),
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    q = db.query(FarmerListing).filter(FarmerListing.farmer_id == current_user.id)
    if date:
        q = q.filter(FarmerListing.listing_date == date)
    listings = q.order_by(FarmerListing.listing_date.desc(), FarmerListing.created_at.desc()).all()

    crop_ids = list({l.crop_id for l in listings})
    crop_map = {
        c.id: c
        for c in (db.query(Crop).filter(Crop.id.in_(crop_ids)).all() if crop_ids else [])
    }

    prices = {
        (p.date, p.crop_id): round(float(p.reference) * 100)
        for p in db.query(PublishedPrice).filter(
            PublishedPrice.crop_id.in_(crop_ids), PublishedPrice.date.in_({l.listing_date for l in listings}))
    }

    items = []
    for l in listings:
        crop = crop_map.get(l.crop_id)
        items.append({
            "id": l.id,
            "farmer_id": l.farmer_id,
            "crop_id": l.crop_id,
            "crop_name": crop.name_en if crop else None,
            "crop_name_kn": crop.name_kn if crop else None,
            "category": crop.category if crop else None,
            "is_organic": bool(crop.is_organic) if crop else False,
            "listing_date": l.listing_date,
            "est_kg": float(l.est_kg),
            "ready_from": l.ready_from,
            "ready_by": l.ready_by,
            "status": l.status,
            "min_kg_applied": float(l.min_kg_applied) if l.min_kg_applied else None,
            "created_at": l.created_at,
            "cutoff_at": listing_cutoff(l.listing_date, db),
            "price_per_kg": prices.get((l.listing_date, l.crop_id)),
        })

    return {"items": items, "total": len(items)}


@router.put("/listings/{id}", response_model=FarmerListingResponse)
def edit_listing(
    id: uuid.UUID,
    data: FarmerListingUpdate,
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    listing = db.query(FarmerListing).filter(
        FarmerListing.id == id,
        FarmerListing.farmer_id == current_user.id
    ).first()
    if not listing:
        raise NotFoundException("Listing", id)

    if listing.status not in (ListingStatus.DRAFT, ListingStatus.ELIGIBLE, ListingStatus.INELIGIBLE):
        raise ForbiddenException(f"Cannot edit listing in status '{listing.status.value}'")

    if check_cutoff_passed(listing.listing_date, db):
        raise CutoffPassedException(cutoff_time=f"D-1 {listing_cutoff(listing.listing_date, db):%H:%M} IST", action="editing listing")

    min_kg = get_applicable_threshold(db, current_user.id, listing.crop_id)
    listing.est_kg = data.est_kg
    if data.ready_by is not None:
        listing.ready_by = data.ready_by
    listing.status = ListingStatus.ELIGIBLE if data.est_kg >= min_kg else ListingStatus.INELIGIBLE
    listing.min_kg_applied = min_kg

    db.commit()
    db.refresh(listing)

    crop = db.query(Crop).filter(Crop.id == listing.crop_id).first()
    msg_kn = "ಪಿಕಪ್‌ಗೆ ಅರ್ಹವಾಗಿದೆ" if listing.status == ListingStatus.ELIGIBLE else "ಕನಿಷ್ಠ ತೂಕಕ್ಕಿಂತ ಕಡಿಮೆಯಿದೆ"

    publish_marketplace_event(
        "listing.updated",
        {
            "listing_id": str(listing.id),
            "crop_id": str(listing.crop_id),
            "crop_name": crop.name_en if crop else None,
            "est_kg": float(listing.est_kg),
            "listing_date": str(listing.listing_date),
            "status": listing.status.value,
        },
    )

    return FarmerListingResponse(
        id=listing.id,
        farmer_id=listing.farmer_id,
        crop_id=listing.crop_id,
        crop_name=crop.name_en if crop else None,
        crop_name_kn=crop.name_kn if crop else None,
        category=crop.category if crop else None,
        is_organic=bool(crop.is_organic) if crop else False,
        listing_date=listing.listing_date,
        est_kg=float(listing.est_kg),
        ready_from=listing.ready_from,
        ready_by=listing.ready_by,
        status=listing.status,
        min_kg_applied=float(listing.min_kg_applied) if listing.min_kg_applied else None,
        created_at=listing.created_at,
        message_kn=msg_kn,
        cutoff_at=listing_cutoff(listing.listing_date, db),
    )


@router.delete("/listings/{id}")
def cancel_listing(
    id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    listing = db.query(FarmerListing).filter(
        FarmerListing.id == id,
        FarmerListing.farmer_id == current_user.id
    ).first()
    if not listing:
        raise NotFoundException("Listing", id)

    if listing.status not in (ListingStatus.DRAFT, ListingStatus.ELIGIBLE, ListingStatus.INELIGIBLE):
        raise ForbiddenException(f"Cannot cancel listing in status '{listing.status.value}'")

    if check_cutoff_passed(listing.listing_date, db):
        raise CutoffPassedException(cutoff_time=f"D-1 {listing_cutoff(listing.listing_date, db):%H:%M} IST", action="cancelling listing")

    listing.status = ListingStatus.CANCELLED
    db.commit()
    publish_marketplace_event(
        "listing.cancelled",
        {
            "listing_id": str(listing.id),
            "crop_id": str(listing.crop_id),
            "listing_date": str(listing.listing_date),
        },
    )
    return {"message": "Listing cancelled successfully"}


@router.get("/pickup", response_model=dict)
def get_current_pickup(
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    """The farmer's next unfinished pickup, with the driver's last reported position."""
    stop = (
        db.query(TripStop).join(Trip)
        .filter(
            TripStop.farmer_id == current_user.id,
            TripStop.status.notin_([StopStatus.COMPLETED, StopStatus.SKIPPED]),
            Trip.status.in_([TripStatus.ASSIGNED, TripStatus.ACKNOWLEDGED, TripStatus.STARTED]),
        )
        .order_by(Trip.created_at.desc())
        .first()
    )
    if not stop:
        return {"status": "NO_ACTIVE_PICKUP", "message": "No active pickup assigned for today"}

    trip = stop.trip
    driver = trip.driver.user if trip.driver else None
    vehicle = trip.vehicle
    listing = db.get(FarmerListing, stop.listing_id) if stop.listing_id else None
    crop = db.get(Crop, listing.crop_id) if listing else None
    stops_before = sum(
        1 for other in trip.stops
        if other.seq < stop.seq and other.status not in (StopStatus.COMPLETED, StopStatus.SKIPPED)
    )
    return {
        "status": stop.status,
        "trip_id": trip.id,
        "stop_id": stop.id,
        "trip_status": trip.status,
        "location": stop.location,
        "listing_id": stop.listing_id,
        "crop_name": crop.name_en if crop else None,
        "crop_name_kn": crop.name_kn if crop else None,
        "expected_kg": float(listing.est_kg) if listing else None,
        "stops_before": stops_before,
        "driver": {"name": driver.name if driver else None, "phone": driver.phone if driver else None},
        "vehicle": {"reg_no": vehicle.reg_no if vehicle else None, "type": vehicle.type if vehicle else None},
        "driver_location": last_known_location(db, trip),
        "destination_hub": trip.dest_hub.name if trip.dest_hub else None,
        "eta": stop.eta,
    }


@router.get("/payments", response_model=dict)
def get_farmer_payments(
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db)
):
    settlements = db.query(Settlement).filter(
        Settlement.farmer_id == current_user.id
    ).order_by(Settlement.settle_date.desc()).all()

    return {
        "items": [
            {
                "id": s.id,
                "settle_date": str(s.settle_date),
                "accepted_kg": float(s.accepted_kg),
                "gross_paise": s.gross,
                "commission_paise": s.commission,
                "logistics_share_paise": s.logistics_share,
                "net_paise": s.net,
                "status": s.status,
                "paid_at": s.paid_at
            }
            for s in settlements
        ],
        "total": len(settlements)
    }


@router.get("/settlements", response_model=SettlementsResponse)
def get_farmer_settlement_statements(
    current_user: User = Depends(require_roles(UserRole.FARMER)),
    db: Session = Depends(get_db),
):
    settlements = (
        db.query(Settlement)
        .filter(Settlement.farmer_id == current_user.id)
        .order_by(Settlement.settle_date.desc())
        .all()
    )
    references = payout_references(db)
    return SettlementsResponse(
        items=[SettlementResponse.from_record(item, references.get(item.id)) for item in settlements],
        total=len(settlements),
    )


@router.get("/receipts", response_model=dict)
def get_farmer_verified_receipts(current_user: User = Depends(require_roles(UserRole.FARMER)), db: Session = Depends(get_db)):
    rows = db.query(PickupReceipt).join(FarmerListing, PickupReceipt.listing_id == FarmerListing.id).filter(FarmerListing.farmer_id == current_user.id, PickupReceipt.farmer_confirmed.is_(True)).order_by(PickupReceipt.recorded_at.desc()).all()
    return {"items": [{"id": str(item.id), "listing_id": str(item.listing_id), "crop_id": str(item.crop_id), "crop_name": item.crop.name_en, "verified_kg": float(item.kg_received), "grade": item.grade.value if item.grade else None, "recorded_at": item.recorded_at} for item in rows], "total": len(rows)}
