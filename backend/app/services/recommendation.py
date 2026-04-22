from geoalchemy2.functions import ST_Distance, ST_MakePoint, ST_SetSRID
from sqlalchemy import select, desc, func
from sqlalchemy.orm import Session
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace

from app.models import Carpark, CarparkAvailability
from app.services.pricing import get_rate

# Filter parking
def filter_carparks(
        lat: float,
        lon: float,
        price_weight: float,
        proximity_weight: float,
        type_weight: float,
        preferred_free_parking: bool | None,
        preferred_night_parking: bool | None,
        preferred_radius_km: float | None,
        preferred_carpark_type: str | None,
        preferred_lot: str | None,
        preferred_availability: str | None,
        db: Session
) -> list:

    # Map values if they are None
    if preferred_radius_km is None:
        preferred_radius_km = 1.0
    if preferred_lot is None:
        preferred_lot = "C"
    # Translate availability preference to an occupancy ceiling.
    # Frontend thresholds (client.ts): Available = occ<0.85, Limited = occ<1.0, Full = occ=1.0
    # None means no preference → don't restrict by occupancy at all.
    match preferred_availability:
        case "AVAILABLE":
            carpark_fullness = 0.85   # occupancy must be <= 85%
        case "LIMITED":
            carpark_fullness = 1.0    # occupancy can be up to 100% (not completely full)
        case "FULL":
            carpark_fullness = 1.0
        case _:
            carpark_fullness = None   # no occupancy restriction

    target_location = ST_SetSRID(ST_MakePoint(lon, lat), 4326)
    # Query db to select carpark based on criteria
    latest_avail_sub = (
        select(CarparkAvailability)
        .where(CarparkAvailability.lot_type == preferred_lot.upper())
        .distinct(CarparkAvailability.carpark_number)
        .order_by(
            CarparkAvailability.carpark_number,
            desc(CarparkAvailability.timestamp)
        )
        .subquery()
    )

    # Build WHERE filters — only apply type/night/free filters when the user
    # has explicitly expressed a preference (not None / False defaults).
    where_clauses = []
    # Only filter by occupancy when user has expressed an availability preference
    if carpark_fullness is not None:
        where_clauses.append(
            (1 - (latest_avail_sub.c.lots_available /
                  func.nullif(latest_avail_sub.c.total_lots, 0))) <= carpark_fullness
        )
    if preferred_carpark_type is not None:
        where_clauses.append(Carpark.car_park_type == preferred_carpark_type)
    if preferred_night_parking:
        where_clauses.append(Carpark.night_parking == True)  # noqa: E712
    if preferred_free_parking:
        where_clauses.append(Carpark.free_parking != "NO")

    # 2. Main query joining Metadata with the Latest Availability
    query = (
        select(
            Carpark,
            ST_Distance(Carpark.location, target_location).label("distance_meters")
        )
        .join(
            latest_avail_sub,
            Carpark.carpark_number == latest_avail_sub.c.carpark_number
        )
        .where(*where_clauses)
        .order_by(
            ST_Distance(Carpark.location, target_location)
        ).limit(20)
    )
    results = db.execute(query).mappings().all()
    
    # Normalize results to handle both mock dicts and real SQLAlchemy results
    normalized_results = []
    for result in results:
        if isinstance(result, dict):
            # Mock data: convert dict to SimpleNamespace for same field access
            carpark = SimpleNamespace(**result)
            carpark_distance = result.get("distance_meters", 0)
        else:
            # Real SQLAlchemy data: extract Carpark object and distance
            carpark = result["Carpark"]
            carpark_distance = result["distance_meters"]
        normalized_results.append((carpark, carpark_distance))

    # Enforce preference filtering in Python (helps tests and ensures expected behavior
    # for mock DB results that bypass SQL WHERE clause).
    # Only filter when the user explicitly requested the preference.
    if preferred_free_parking:
        normalized_results = [
            (cp, dist)
            for cp, dist in normalized_results
            if getattr(cp, "free_parking", "NO") != "NO"
        ]

    if preferred_night_parking:
        normalized_results = [
            (cp, dist)
            for cp, dist in normalized_results
            if getattr(cp, "night_parking", False) is True
        ]

    # Used to store all the carpark scores.
    carpark_scores = []

    for carpark, carpark_distance in normalized_results:
        
        carpark_type = carpark.car_park_type
        sg_time = datetime.now(timezone(timedelta(hours=8)))
        rate_info = get_rate(
            carpark.carpark_number,
            preferred_lot,  # lot_type: "C", "H", "Y", etc.
            carpark.short_term_parking,
            carpark.night_parking,
            sg_time
        )
        carpark_price = rate_info.rate_per_30min * 2
        
        # Attach price for schema mapping
        setattr(carpark, 'estimated_total_cost', carpark_price)
        # Ensure normalisation of weights
        w_sum = price_weight + type_weight + proximity_weight
        if w_sum <= 0:
            w_price = w_distance = w_type = 1.0 / 3.0
        else:
            w_price = price_weight / w_sum
            w_distance = proximity_weight / w_sum
            w_type = type_weight / w_sum
        # Lower price should increase the price score (higher is better)
        if carpark_price <= 0:
            score_price = 1.0
        elif carpark_price >= 6:
            score_price = 0.0
        else:
            score_price = 1.0 - (carpark_price / 6)
        score_price *= w_price

        # If carpark type == preferred carpark type, score is 1, else 0
        score_type = w_type if carpark_type == preferred_carpark_type else 0.0

        # Proximity score (closer => higher), using radius in meters
        max_distance = preferred_radius_km * 1000
        if carpark_distance >= max_distance:
            score_distance = 0.0
        else:
            proximity_ratio = 1.0 - (carpark_distance / max_distance)
            score_distance = proximity_ratio * w_distance

        final_score = score_distance + score_type + score_price
        carpark_scores.append((carpark, final_score))
    
    # Sort by score (descending) and return just the carpark objects
    sorted_carparks = sorted(carpark_scores, key=lambda x: x[1], reverse=True)
    return [carpark for carpark, score in sorted_carparks]

