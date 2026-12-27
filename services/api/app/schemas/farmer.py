import uuid
from datetime import date, datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict, field_validator
from app.models.enums import ListingStatus
from app.schemas.types import UtcDatetime


class CropThresholdItem(BaseModel):
    crop_id: uuid.UUID
    min_kg: float = Field(..., gt=0, le=999999.99)


class FarmerThresholdUpdate(BaseModel):
    default_min_kg: float = Field(..., gt=0, le=999999.99, description="Default farmer threshold in kg")
    per_crop: Optional[List[CropThresholdItem]] = Field(default=None, description="Per-crop overrides")

    @field_validator("per_crop")
    @classmethod
    def reject_duplicate_crops(cls, overrides):
        if overrides is not None and len({item.crop_id for item in overrides}) != len(overrides):
            raise ValueError("Each crop may have only one threshold")
        return overrides


class FarmerThresholdResponse(BaseModel):
    default_min_kg: float
    per_crop: List[CropThresholdItem]


class FarmerThresholdUpdated(BaseModel):
    message: str
    default_min_kg: float


class FarmerProfileUpdate(BaseModel):
    """Only the fields that are sent are changed."""
    name: Optional[str] = Field(default=None, min_length=1, max_length=120, pattern=r"\S")
    village: Optional[str] = Field(default=None, max_length=120)
    taluk: Optional[str] = Field(default=None, max_length=120)
    district: Optional[str] = Field(default=None, max_length=120)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    nearest_hub_id: Optional[uuid.UUID] = None
    land_acres: Optional[float] = Field(default=None, ge=0, le=9999)
    default_min_kg: Optional[float] = Field(default=None, gt=0, le=10_000)
    upi_id: Optional[str] = Field(default=None, max_length=80, pattern=r"^$|^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$")


class FarmerProfileResponse(BaseModel):
    user_id: uuid.UUID
    village: Optional[str] = None
    taluk: Optional[str] = None
    district: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    nearest_hub_id: Optional[uuid.UUID] = None
    nearest_hub_name: Optional[str] = None
    land_acres: Optional[float] = None
    default_min_kg: float = 20.0
    upi_id: Optional[str] = None
    reliability_score: float = 5.0
    approved: bool = False
    crop_thresholds: List[CropThresholdItem] = []

    model_config = ConfigDict(from_attributes=True)


class FarmerListingCreate(BaseModel):
    crop_id: uuid.UUID
    est_kg: float = Field(..., gt=0, description="Estimated kg ready for harvest")
    listing_date: date = Field(..., description="Target collection date")
    ready_from: Optional[UtcDatetime] = None
    ready_by: Optional[UtcDatetime] = None


class FarmerListingUpdate(BaseModel):
    est_kg: float = Field(..., gt=0)
    ready_by: Optional[UtcDatetime] = None


class FarmerListingResponse(BaseModel):
    id: uuid.UUID
    farmer_id: uuid.UUID
    crop_id: uuid.UUID
    crop_name: Optional[str] = None
    crop_name_kn: Optional[str] = None
    category: Optional[str] = None
    is_organic: bool = False
    listing_date: date
    est_kg: float
    ready_from: Optional[datetime] = None
    ready_by: Optional[datetime] = None
    status: ListingStatus
    min_kg_applied: Optional[float] = None
    created_at: datetime
    message_kn: Optional[str] = None
    cutoff_at: Optional[datetime] = None
    price_per_kg: Optional[int] = Field(default=None, description="Published price for the listing date, paise. Empty until it is out")

    model_config = ConfigDict(from_attributes=True)


class FarmerListingsResponse(BaseModel):
    items: list[FarmerListingResponse]
    total: int
