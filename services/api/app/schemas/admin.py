import uuid
import datetime as dt
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, SecretStr, field_validator

from app.models.enums import VehicleOwnership
from app.schemas.auth import normalize_phone


class AlertOut(BaseModel):
    id: str
    type: str
    severity: str  # low, medium, high, critical
    title: str
    title_kn: str
    message: str
    message_kn: str
    timestamp: datetime
    entity_id: Optional[str] = None
    entity_type: Optional[str] = None
    action_label: Optional[str] = None
    action_label_kn: Optional[str] = None
    action_route: Optional[str] = None


class AdminOverviewResponse(BaseModel):
    active_orders: int
    total_kg_ordered: float
    total_kg_collected: float
    active_trips: int
    hubs_count: int
    orders_today: int = 0
    order_value_today: int = 0  # paise
    kg_collected_today: float = 0
    on_time_pct: Optional[float] = None  # last 30 days; None until there are deliveries
    deliveries_measured: int = 0
    wastage_pct: Optional[float] = None  # last 30 days; None until there are hub weigh-ins
    critical_alerts: List[AlertOut] = []


class AdminSettingsResponse(BaseModel):
    settings: Dict[str, Any]


class AdminSettingsUpdate(BaseModel):
    settings: Dict[str, Any]


class PublishPriceItem(BaseModel):
    crop: str = Field(description="Crop id or slug")
    low: int = Field(gt=0, le=10_000_000, description="Paise per kg")
    high: int = Field(gt=0, le=10_000_000, description="Paise per kg")
    reference: Optional[int] = Field(default=None, gt=0, description="Price charged, paise per kg. Default: midpoint")
    override_reason: Optional[str] = Field(default=None, max_length=255)

    @field_validator("high")
    @classmethod
    def high_not_below_low(cls, value: int, info) -> int:
        if value < info.data.get("low", 0):
            raise ValueError("high must not be below low")
        return value


class PublishPricesRequest(BaseModel):
    date: Optional[dt.date] = None  # default: tomorrow
    items: List[PublishPriceItem] = Field(min_length=1, max_length=200)


class MarkPaidRequest(BaseModel):
    reference: str = Field(min_length=6, max_length=80, pattern=r"^[A-Za-z0-9/_-]+$")


class GeoFields(BaseModel):
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)


class FarmerUpdate(GeoFields):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    village: Optional[str] = Field(default=None, max_length=120)
    taluk: Optional[str] = Field(default=None, max_length=120)
    district: Optional[str] = Field(default=None, max_length=120)
    nearest_hub_id: Optional[uuid.UUID] = None
    default_min_kg: Optional[float] = Field(default=None, gt=0, le=10_000)
    land_acres: Optional[float] = Field(default=None, ge=0, le=9999)
    upi_id: Optional[str] = Field(default=None, max_length=80)
    approved: Optional[bool] = None


class NewAccount(BaseModel):
    phone: str = Field(max_length=24)
    password: SecretStr = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")

    @field_validator("phone")
    @classmethod
    def normalize(cls, value: str) -> str:
        return normalize_phone(value)


class FarmerCreate(NewAccount, FarmerUpdate):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    village: str = Field(min_length=1, max_length=120)


class BuyerUpdate(GeoFields):
    business_name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    address: Optional[str] = Field(default=None, max_length=500)
    delivery_hub_id: Optional[uuid.UUID] = None
    credit_limit: Optional[int] = Field(default=None, ge=0, description="Paise")
    credit_days: Optional[int] = Field(default=None, ge=0, le=90)
    approved: Optional[bool] = None


class DriverUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    licence_no: Optional[str] = Field(default=None, max_length=30)
    vehicle_id: Optional[uuid.UUID] = None
    home_hub_id: Optional[uuid.UUID] = None
    on_duty: Optional[bool] = None
    is_active: Optional[bool] = None


class DriverCreate(NewAccount, DriverUpdate):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    licence_no: str = Field(min_length=5, max_length=30)


class VehicleCreate(BaseModel):
    reg_no: str = Field(min_length=4, max_length=20)
    type: str = Field(min_length=1, max_length=40)
    capacity_kg: float = Field(gt=0, le=50_000)
    ownership: VehicleOwnership = VehicleOwnership.RENT
