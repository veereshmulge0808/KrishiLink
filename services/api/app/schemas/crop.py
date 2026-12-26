import uuid
from datetime import date, datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict, model_validator
from app.models.enums import StockStatus, ListingStatus


ALLOWED_CROP_CATEGORIES = {"leafy", "roots", "root", "fruit_veg", "gourds", "herbs"}


class CropBase(BaseModel):
    slug: str
    name_en: str
    name_kn: Optional[str] = None
    category: Optional[str] = "fruit_veg"
    is_organic: bool = False
    unit: str = "kg"
    shelf_life_hours: Optional[int] = None
    perishability: Optional[int] = Field(default=3, ge=1, le=5)
    min_order_kg: float = 10.0
    default_min_kg: float = 20.0
    icon_url: Optional[str] = None
    active: bool = True


class CropCreate(BaseModel):
    name_en: str = Field(..., min_length=2, max_length=80)
    name_kn: Optional[str] = Field(default=None, max_length=80)
    category: str = Field(default="fruit_veg", max_length=40)
    is_organic: bool = False
    unit: str = Field(default="kg", max_length=10)
    shelf_life_hours: int = Field(default=72, ge=12, le=2160)
    perishability: int = Field(default=3, ge=1, le=5)
    min_order_kg: float = Field(default=5.0, gt=0, le=10000)
    default_min_kg: float = Field(default=20.0, gt=0, le=10000)
    price_low: Optional[float] = Field(default=None, gt=0, le=100000, description="Indicative low price in INR/kg")
    price_high: Optional[float] = Field(default=None, gt=0, le=100000, description="Indicative high price in INR/kg")

    @model_validator(mode="after")
    def validate_price_band(self):
        if (self.price_low is None) != (self.price_high is None):
            raise ValueError("Provide both price_low and price_high together")
        if self.price_low is not None and self.price_high is not None and self.price_high < self.price_low:
            raise ValueError("price_high must be greater than or equal to price_low")
        return self


class CropResponse(CropBase):
    id: uuid.UUID

    model_config = ConfigDict(from_attributes=True)


class CropPriceRange(BaseModel):
    low: int  # paise
    high: int  # paise
    reference: int  # paise
    currency: str = "INR_PAISE_PER_KG"
    date: str


class CropCatalogItem(CropResponse):
    price: Optional[CropPriceRange] = None
    latest_price: Optional[CropPriceRange] = None
    availability: StockStatus
    hub_available_kg: float = 0.0
    farmer_available_kg: float = 0.0
    farmer_listing_count: int = 0
    farmer_villages: list[str] = Field(default_factory=list)
    next_ready_by: Optional[datetime] = None
    latest_listing_at: Optional[datetime] = None


class CropCatalogResponse(BaseModel):
    items: list[CropCatalogItem]
    total: int


class MarketplaceListingItem(BaseModel):
    id: uuid.UUID
    crop_id: uuid.UUID
    crop_name_en: str
    crop_name_kn: Optional[str] = None
    category: Optional[str] = None
    is_organic: bool = False
    unit: str = "kg"
    est_kg: float
    listing_date: date
    ready_by: Optional[datetime] = None
    status: ListingStatus
    farmer_name: str
    village: Optional[str] = None
    taluk: Optional[str] = None
    district: Optional[str] = None
    price: Optional[CropPriceRange] = None
    price_is_indicative: bool = False
    created_at: datetime


class MarketplaceListingsResponse(BaseModel):
    items: list[MarketplaceListingItem]
    total: int


class PublishedPriceItem(CropPriceRange):
    crop_id: uuid.UUID
    overridden: bool


class TodayPricesResponse(BaseModel):
    date: str
    items: list[PublishedPriceItem]


class FeeStep(BaseModel):
    from_kg: float
    per_kg: int  # paise


class FeesResponse(BaseModel):
    steps: List[FeeStep]
    farmer_share_pct: float  # of the published price


class ClosingTimesResponse(BaseModel):
    """When the lists for the next day close, as "18:00" in India."""
    listing: str  # farmers
    order: str  # kitchens
