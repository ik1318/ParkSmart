import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, computed_field, field_validator


class CarparkAvailabilityOut(BaseModel):
    carpark_number: str
    lot_type: str
    total_lots: int
    lots_available: int
    timestamp: datetime

    @computed_field
    @property
    def occupancy_rate(self) -> float:
        if self.total_lots == 0:
            return 0.0
        return round((1 - self.lots_available / self.total_lots) * 100, 1)

    model_config = {"from_attributes": True}


class CurrentResponse(BaseModel):
    timestamp: datetime | None
    carparks: list[CarparkAvailabilityOut]
    
class PredictionResponse(BaseModel):
    timestamp: datetime | None
    carpark_prediction: list[float]


class HistoryReading(BaseModel):
    timestamp: datetime
    lot_type: str
    total_lots: int
    lots_available: int

    @computed_field
    @property
    def occupancy_rate(self) -> float:
        if self.total_lots == 0:
            return 0.0
        return round((1 - self.lots_available / self.total_lots) * 100, 1)

    model_config = {"from_attributes": True}


class HistoryPeriod(BaseModel):
    from_date: str
    to_date: str


class HistoryResponse(BaseModel):
    carpark_id: str
    period: HistoryPeriod
    readings: list[HistoryReading]


class CarparkInfoOut(BaseModel):
    carpark_number: str
    address: str | None
    latitude: float | None
    longitude: float | None
    car_park_type: str | None
    type_of_parking_system: str | None
    short_term_parking: str | None
    free_parking: str | None
    night_parking: bool | None
    car_park_decks: int | None
    gantry_height: float | None
    estimated_total_cost: float | None = None

    model_config = {"from_attributes": True}


class CarparksResponse(BaseModel):
    total: int
    carparks: list[CarparkInfoOut]


class TrendReading(BaseModel):
    bucket: datetime
    avg_occupancy_rate: float
    min_available: int
    max_available: int
    avg_available: int
    total_lots: int

    model_config = {"from_attributes": True}


class TrendResponse(BaseModel):
    carpark_id: str
    lot_type: str
    interval: str
    readings: list[TrendReading]


class CollectionLogOut(BaseModel):
    collection_time: datetime
    records_inserted: int
    status: str
    error_message: str | None
    duration_ms: int | None

    model_config = {"from_attributes": True}


class StatusResponse(BaseModel):
    last_collection_time: datetime | None
    total_records: int
    recent_failures: list[CollectionLogOut]


# --- Auth & User schemas ---

class SearchParams(BaseModel):
    """Validated shape for preferred_search_params JSONB field."""
    radius_km: float | None = Field(None, gt=0, le=50)
    lot_type: Literal["C", "H", "Y"] | None = None
    free_parking_only: bool | None = None
    night_parking_only: bool | None = None


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    display_name: str | None = Field(None, max_length=100)


class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str | None
    price_weight: float
    proximity_weight: float
    type_weight: float
    preferred_search_params: SearchParams
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class PreferencesUpdate(BaseModel):
    price_weight: float = Field(ge=0, le=1)
    proximity_weight: float = Field(ge=0, le=1)
    type_weight: float = Field(ge=0, le=1)
    preferred_search_params: SearchParams | None = None

    @field_validator("type_weight")
    @classmethod
    def weights_must_sum_to_one(cls, v: float, info) -> float:
        data = info.data
        if "price_weight" in data and "proximity_weight" in data:
            total = round(data["price_weight"] + data["proximity_weight"] + v, 10)
            if abs(total - 1.0) > 1e-6:
                raise ValueError(f"price_weight + proximity_weight + type_weight must equal 1.0, got {total}")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class FavouriteAdd(BaseModel):
    carpark_number: str


class RateResponse(BaseModel):
    carpark_number: str
    lot_type: str
    queried_at: datetime
    rate_per_30min: float
    rate_basis: str
    night_parking_cap: float | None
    daily_cap: float | None

class RecommendationRequest(BaseModel):
    lat: float
    lon: float
    preferred_night_parking: bool | None = None
    preferred_free_parking: bool | None = None
    preferred_radius_km: float | None = None
    preferred_type: str | None = None         # "MULTI-STORY CAR PARK", "SURFACE CAR PARK", "BASEMENT CAR PARK"
    preferred_lot: str | None = None          # "C", "H", "S", "Y"
    preferred_availability: str | None = None # "AVAILABLE", "LIMITED", "FULL"
    price_weight: float | None = Field(default=None, ge=0, le=1)
    proximity_weight: float | None = Field(default=None, ge=0, le=1)
    type_weight: float | None = Field(default=None, ge=0, le=1)


class PostalRecommendationRequest(BaseModel):
    postal_code: str = Field(min_length=6, max_length=6, pattern=r'^\d{6}$')
    preferred_night_parking: bool | None = None
    preferred_free_parking: bool | None = None
    preferred_radius_km: float | None = None
    preferred_type: str | None = None         # "MULTI-STORY CAR PARK", "SURFACE CAR PARK", "BASEMENT CAR PARK"
    preferred_lot: str | None = None          # "C", "H", "S", "Y"
    preferred_availability: str | None = None # "AVAILABLE", "LIMITED", "FULL"
    price_weight: float | None = Field(default=None, ge=0, le=1)
    proximity_weight: float | None = Field(default=None, ge=0, le=1)
    type_weight: float | None = Field(default=None, ge=0, le=1)


# ── Amenities ─────────────────────────────────────────────────────────────────

class AmenityOut(BaseModel):
    id: int
    name: str
    category: str   # hawker | park | mall | mrt | supermarket
    latitude: float
    longitude: float
    address: str | None
    distance_m: float | None = None  # metres from the carpark (optional for search)

    model_config = {"from_attributes": True}


class NearbyAmenitiesResponse(BaseModel):
    carpark_number: str
    radius_m: int
    amenities: list[AmenityOut]