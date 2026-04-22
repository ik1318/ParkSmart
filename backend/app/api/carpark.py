from datetime import date, datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Session
from typing import Annotated, Optional

from app.database import get_db
from app.schemas import (
    CarparkInfoOut,
    CarparksResponse,
    CurrentResponse,
    CarparkAvailabilityOut,
    HistoryResponse,
    HistoryPeriod,
    HistoryReading,
    RateResponse,
    TrendReading,
    TrendResponse,
    StatusResponse,
    CollectionLogOut,
    PredictionResponse,
    RecommendationRequest,
    PostalRecommendationRequest,
    AmenityOut,
    NearbyAmenitiesResponse,
)
from app.services.pricing import get_rate
from app.services.forecast_carparks import get_forecast
from app.services.recommendation import filter_carparks
from app.services.geocoding import geocode_postal_code

from app.core.security import get_current_user_optional

from app.models import User

router = APIRouter(prefix="/carpark", tags=["carpark"])


@router.get("s", response_model=CarparksResponse, tags=["carparks"])
def get_carparks(db: Session = Depends(get_db)):
    """Return all static carpark metadata including WGS84 lat/lng for map rendering.
    Fetch once on app load and cache client-side — this data never changes.
    """
    rows = db.execute(
        text("""
            SELECT carpark_number, address, latitude, longitude,
                   car_park_type, type_of_parking_system,
                   short_term_parking, free_parking, night_parking,
                   car_park_decks, gantry_height
            FROM carparks
            ORDER BY carpark_number
        """)
    ).mappings().all()

    # Calculate live price for each carpark using Singapore Time (UTC+8)
    sg_now = datetime.now(timezone(timedelta(hours=8)))
    carparks = []
    for r in rows:
        d = dict(r)
        rate = get_rate(
            d["carpark_number"],
            "C",  # Default to car for overview
            d["short_term_parking"],
            d["night_parking"],
            sg_now
        )
        d["estimated_total_cost"] = rate.rate_per_30min * 2
        carparks.append(CarparkInfoOut.model_validate(d))

    return CarparksResponse(
        total=len(carparks),
        carparks=carparks,
    )


@router.get("/current", response_model=CurrentResponse)
def get_current(
    carpark_id: str | None = Query(None),
    lot_type: str | None = Query(None),
    db: Session = Depends(get_db),
):
    where_clauses = []
    params: dict = {}

    if carpark_id:
        where_clauses.append("a.carpark_number = :carpark_id")
        params["carpark_id"] = carpark_id
    if lot_type:
        where_clauses.append("a.lot_type = :lot_type")
        params["lot_type"] = lot_type

    where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

    sql = text(f"""
        SELECT DISTINCT ON (a.carpark_number, a.lot_type)
            a.carpark_number, a.lot_type, a.total_lots,
            a.lots_available, a.timestamp
        FROM carpark_availability a
        {where_sql}
        ORDER BY a.carpark_number, a.lot_type, a.timestamp DESC
    """)

    rows = db.execute(sql, params).mappings().all()

    latest_ts = None
    if rows:
        latest_ts = max(r["timestamp"] for r in rows)

    return CurrentResponse(
        timestamp=latest_ts,
        carparks=[CarparkAvailabilityOut.model_validate(dict(r)) for r in rows],
    )


@router.get("/{carpark_id}/rate", response_model=RateResponse)
def get_carpark_rate(
    carpark_id: str,
    lot_type: str = Query("C", description="Lot type: C (car), H (heavy vehicle), Y (motorcycle), S (motorcycle with sidecar)"),
    at: datetime | None = Query(None, description="Datetime to price (defaults to now)"),
    db: Session = Depends(get_db),
):
    """Return the applicable HDB short-term parking rate for a carpark at a given time."""
    row = db.execute(
        text("SELECT short_term_parking, night_parking FROM carparks WHERE carpark_number = :cpn"),
        {"cpn": carpark_id},
    ).mappings().first()

    if row is None:
        raise HTTPException(status_code=404, detail=f"Carpark '{carpark_id}' not found")

    queried_at = at or datetime.now(tz=timezone.utc)
    result = get_rate(
        carpark_number=carpark_id,
        lot_type=lot_type.upper(),
        short_term_parking=row["short_term_parking"],
        night_parking=row["night_parking"],
        dt=queried_at,
    )

    return RateResponse(
        carpark_number=carpark_id,
        lot_type=lot_type.upper(),
        queried_at=queried_at,
        rate_per_30min=result.rate_per_30min,
        rate_basis=result.rate_basis,
        night_parking_cap=result.night_parking_cap,
        daily_cap=result.daily_cap,
    )


@router.get("/{carpark_id}/history", response_model=HistoryResponse)
def get_history(
    carpark_id: str,
    from_date: date = Query(...),
    to_date: date = Query(...),
    lot_type: str | None = Query(None),
    db: Session = Depends(get_db),
):
    where = "WHERE a.carpark_number = :carpark_id AND a.timestamp >= :from_ts AND a.timestamp < :to_ts"
    params: dict = {
        "carpark_id": carpark_id,
        "from_ts": datetime.combine(from_date, datetime.min.time(), tzinfo=timezone.utc),
        "to_ts": datetime.combine(to_date, datetime.min.time(), tzinfo=timezone.utc),
    }

    if lot_type:
        where += " AND a.lot_type = :lot_type"
        params["lot_type"] = lot_type

    sql = text(f"""
        SELECT a.timestamp, a.lot_type, a.total_lots, a.lots_available
        FROM carpark_availability a
        {where}
        ORDER BY a.timestamp ASC
    """)

    rows = db.execute(sql, params).mappings().all()

    return HistoryResponse(
        carpark_id=carpark_id,
        period=HistoryPeriod(from_date=str(from_date), to_date=str(to_date)),
        readings=[HistoryReading.model_validate(dict(r)) for r in rows],
    )


@router.get("/{carpark_id}/trend", response_model=TrendResponse)
def get_trend(
    carpark_id: str,
    lot_type: str = Query("C"),
    interval: str = Query("1 hour", description="Time bucket size e.g. '1 hour', '30 minutes', '1 day'"),
    days: int = Query(7, ge=1, le=90, description="How many days back to query"),
    db: Session = Depends(get_db),
):
    sql = text("""
        SELECT
            bucket,
            avg_occupancy_rate,
            min_available,
            max_available,
            avg_available,
            total_lots
        FROM carpark_hourly_avg
        WHERE carpark_number = :carpark_id
          AND lot_type = :lot_type
          AND bucket >= NOW() - (:days || ' days')::interval
        ORDER BY bucket ASC
    """)

    rows = db.execute(sql, {
        "carpark_id": carpark_id,
        "lot_type": lot_type,
        "days": days,
    }).mappings().all()

    return TrendResponse(
        carpark_id=carpark_id,
        lot_type=lot_type,
        interval=interval,
        readings=[TrendReading.model_validate(dict(r)) for r in rows],
    )
    
@router.get("/{carpark_id}/predict", response_model=PredictionResponse)
def get_prediction(
    carpark_id: str,
    db: Session = Depends(get_db)
):
    """Returns the 24h forecast of carpark availability for a particular carpark in 15min interval periods, for a total of 96 periods."""
    sql = text("""
               SELECT
               total_lots, lots_available
               FROM 
               carpark_availability
               WHERE carpark_number=:carpark_id
               ORDER BY timestamp DESC
               """)
    results = db.execute(sql, {"carpark_id": carpark_id}).mappings().first()
    if not results:
        raise HTTPException(status_code=404, detail="Carpark data not found")
    total_lots = results["total_lots"]
    lots_available = results["lots_available"]
    prediction_24h = get_forecast(datetime.now(), total_lots)
    return PredictionResponse(timestamp=datetime.now(), carpark_prediction=prediction_24h.tolist())
    
    

@router.get("/status", response_model=StatusResponse)
def get_status(db: Session = Depends(get_db)):
    last = db.execute(
        text("SELECT collection_time FROM collection_logs ORDER BY id DESC LIMIT 1")
    ).scalar()

    total = db.execute(
        text("SELECT COUNT(*) FROM carpark_availability")
    ).scalar()

    failures = db.execute(
        text("""
            SELECT collection_time, records_inserted, status, error_message, duration_ms
            FROM collection_logs
            WHERE status = 'failed'
            ORDER BY id DESC
            LIMIT 10
        """)
    ).mappings().all()

    return StatusResponse(
        last_collection_time=last,
        total_records=total or 0,
        recent_failures=[CollectionLogOut.model_validate(dict(r)) for r in failures],
    )
@router.post("/recommendation", response_model=list[CarparkInfoOut])
def get_recommendation(
        request: RecommendationRequest,
        db: Session = Depends(get_db),
        current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None
):
    # If user not logged in, use default weights of 0.33
    # If user logged in and request is all None,
    # use the values inside current_user.preferred_search_params
    if current_user is None:
        carpark_list = filter_carparks(
            request.lat,
            request.lon,
            request.price_weight if request.price_weight is not None else 0.33,
            request.proximity_weight if request.proximity_weight is not None else 0.33,
            request.type_weight if request.type_weight is not None else 0.34,
            False,
            False,
            request.preferred_radius_km,
            request.preferred_type,
            "C",
            "AVAILABLE",
            db
        )
    else:
        user_preferred_params = current_user.preferred_search_params
        # Has attribute:
        # radius_km
        # lot_type
        # free_parking_only
        # night_parking_only
        if user_preferred_params["free_parking_only"] is None:
            preferred_free_parking = False
        else:
            preferred_free_parking = user_preferred_params["free_parking_only"]
        if user_preferred_params["night_parking_only"] is None:
            preferred_night_parking = False
        else:
            preferred_night_parking = user_preferred_params["night_parking_only"]
        if request.preferred_type is None:
            preferred_type = None
        else:
            preferred_type = request.preferred_type

        if request.preferred_lot is None:
            if user_preferred_params["lot_type"] is None:
                preferred_lot = "C"
            else:
                preferred_lot = user_preferred_params["lot_type"]
        else:
            preferred_lot = request.preferred_lot

        if request.preferred_radius_km is None:
            if user_preferred_params["radius_km"] is None:
                preferred_radius_km = 1
            else:
                preferred_radius_km = user_preferred_params["radius_km"]
        else:
            preferred_radius_km = request.preferred_radius_km

        if request.preferred_availability is None:
            preferred_availability = None
        else:
            preferred_availability = request.preferred_availability

        price_weight = request.price_weight if request.price_weight is not None else current_user.price_weight
        proximity_weight = request.proximity_weight if request.proximity_weight is not None else current_user.proximity_weight
        type_weight = request.type_weight if request.type_weight is not None else current_user.type_weight

        carpark_list = filter_carparks(
            request.lat,
            request.lon,
            price_weight,
            proximity_weight,
            type_weight,
            preferred_free_parking,
            preferred_night_parking,
            preferred_radius_km,
            preferred_type,
            preferred_lot,
            preferred_availability,
            db
        )
    return carpark_list


@router.post("/recommendation/postal", response_model=list[CarparkInfoOut])
async def get_recommendation_by_postal(
    request: PostalRecommendationRequest,
    db: Session = Depends(get_db),
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None
):
    """Get carpark recommendations based on Singapore postal code."""
    # Geocode postal code to lat/lng
    coords = await geocode_postal_code(request.postal_code)
    if coords is None:
        raise HTTPException(status_code=400, detail=f"Invalid or unrecognized postal code: {request.postal_code}")
    
    lat, lon = coords
    
    # Use the same logic as the regular recommendation endpoint
    if current_user is None:
        carpark_list = filter_carparks(
            lat,
            lon,
            request.price_weight if request.price_weight is not None else 0.33,
            request.proximity_weight if request.proximity_weight is not None else 0.33,
            request.type_weight if request.type_weight is not None else 0.34,
            request.preferred_free_parking,
            request.preferred_night_parking,
            request.preferred_radius_km,
            request.preferred_type,
            request.preferred_lot or "C",
            request.preferred_availability,
            db
        )
    else:
        user_preferred_params = current_user.preferred_search_params
        # Has attribute:
        # radius_km
        # lot_type
        # free_parking_only
        # night_parking_only
        if user_preferred_params["free_parking_only"] is None:
            preferred_free_parking = request.preferred_free_parking
        else:
            preferred_free_parking = user_preferred_params["free_parking_only"]
        if user_preferred_params["night_parking_only"] is None:
            preferred_night_parking = request.preferred_night_parking
        else:
            preferred_night_parking = user_preferred_params["night_parking_only"]
        if request.preferred_type is None:
            preferred_type = None
        else:
            preferred_type = request.preferred_type

        if request.preferred_lot is None:
            if user_preferred_params["lot_type"] is None:
                preferred_lot = "C"
            else:
                preferred_lot = user_preferred_params["lot_type"]
        else:
            preferred_lot = request.preferred_lot

        if request.preferred_radius_km is None:
            if user_preferred_params["radius_km"] is None:
                preferred_radius_km = 1
            else:
                preferred_radius_km = user_preferred_params["radius_km"]
        else:
            preferred_radius_km = request.preferred_radius_km

        if request.preferred_availability is None:
            preferred_availability = None
        else:
            preferred_availability = request.preferred_availability

        price_weight = request.price_weight if request.price_weight is not None else current_user.price_weight
        proximity_weight = request.proximity_weight if request.proximity_weight is not None else current_user.proximity_weight
        type_weight = request.type_weight if request.type_weight is not None else current_user.type_weight

        carpark_list = filter_carparks(
            lat,
            lon,
            price_weight,
            proximity_weight,
            type_weight,
            preferred_free_parking,
            preferred_night_parking,
            preferred_radius_km,
            preferred_type,
            preferred_lot,
            preferred_availability,
            db
        )
    return carpark_list


@router.get("/{carpark_id}/nearby-amenities", response_model=NearbyAmenitiesResponse)
def get_nearby_amenities(
    carpark_id: str,
    radius_m: int = Query(800, ge=100, le=2000, description="Search radius in metres (100–2000)"),
    db: Session = Depends(get_db),
):
    """Return Points of Interest within `radius_m` metres of a carpark, sorted by distance.

    Categories returned: hawker, park, mall, mrt, supermarket.
    Uses PostGIS ST_DWithin for efficient indexed spatial lookup.
    """
    # 1. Resolve the carpark's geometry
    cp_row = db.execute(
        text("""
            SELECT latitude, longitude, location
            FROM carparks
            WHERE carpark_number = :cpn
        """),
        {"cpn": carpark_id},
    ).mappings().first()

    if cp_row is None:
        raise HTTPException(status_code=404, detail=f"Carpark '{carpark_id}' not found")

    # 2. Spatial query — ST_DWithin uses the GIST index; distance in metres (geography cast)
    rows = db.execute(
        text("""
            SELECT
                id,
                name,
                category,
                latitude,
                longitude,
                address,
                ST_Distance(
                    location::geography,
                    ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                ) AS distance_m
            FROM amenities
            WHERE ST_DWithin(
                location::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radius_m
            )
            ORDER BY distance_m ASC
            LIMIT 30
        """),
        {
            "lat": cp_row["latitude"],
            "lon": cp_row["longitude"],
            "radius_m": radius_m,
        },
    ).mappings().all()

    amenities = [
        AmenityOut(
            id=r["id"],
            name=r["name"],
            category=r["category"],
            latitude=r["latitude"],
            longitude=r["longitude"],
            address=r["address"],
            distance_m=round(r["distance_m"]),
        )
        for r in rows
    ]

    return NearbyAmenitiesResponse(
        carpark_number=carpark_id,
        radius_m=radius_m,
        amenities=amenities,
    )


@router.get("/amenity-search", response_model=list[AmenityOut])
def search_amenities(
    q: str = Query(..., min_length=2, description="The search query for the amenity (e.g. 'mall')"),
    db: Session = Depends(get_db),
):
    """Search for amenities (malls, MRTs, hawkers) by name.
    Used for destination-based search.
    """
    rows = db.execute(
        text("""
            SELECT id, name, category, latitude, longitude, address
            FROM amenities
            WHERE name ILIKE :q
            ORDER BY name ASC
            LIMIT 10
        """),
        {"q": f"%{q.strip()}%"},
    ).mappings().all()

    return [
        AmenityOut(
            id=r["id"],
            name=r["name"],
            category=r["category"],
            latitude=r["latitude"],
            longitude=r["longitude"],
            address=r["address"],
        )
        for r in rows
    ]