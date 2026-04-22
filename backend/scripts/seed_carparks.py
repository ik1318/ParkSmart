"""Seed carparks table from HDBCarparkInformation.csv. Idempotent via upsert."""

import csv
import math
import os
from pathlib import Path

from sqlalchemy import text
from app.database import engine

CSV_PATH = Path(os.getenv("CSV_PATH", "data/HDBCarparkInformation.csv"))

# SVY21 reference point constants (Singapore Land Authority)
_SVY21_LAT_ORIGIN = 1.366666  # degrees
_SVY21_LNG_ORIGIN = 103.833333  # degrees
_SVY21_N_ORIGIN = 38744.572
_SVY21_E_ORIGIN = 28001.642


def svy21_to_wgs84(easting: float, northing: float) -> tuple[float, float]:
    """Convert SVY21 projected coordinates to WGS84 lat/lng.

    Formula from Singapore Land Authority technical reference.
    Returns (latitude, longitude) in decimal degrees.
    """
    n = northing - _SVY21_N_ORIGIN
    e = easting - _SVY21_E_ORIGIN

    x = n / 6378388.0
    lat_0 = _SVY21_LAT_ORIGIN * math.pi / 180.0

    lat = (lat_0
           + (1 / 6388838.5)
           * (-1 - (3 / 4) * (0.006694380) * math.cos(2 * lat_0)
              + (27 / 32) * (0.006694380 ** 2) * math.cos(4 * lat_0))
           * x)

    lat = (lat_0
           + ((n - 0)
              / (6335439.327 + 63.293 * (lat - lat_0) ** 2
                 + 0.357 * (lat - lat_0) ** 4)))

    for _ in range(10):
        lat_prev = lat
        sin_lat = math.sin(lat)
        cos_lat = math.cos(lat)
        tan_lat = math.tan(lat)
        nu = 6378137.0 / math.sqrt(1 - 0.00669438 * sin_lat ** 2)
        rho = (6378137.0 * (1 - 0.00669438)
               / (1 - 0.00669438 * sin_lat ** 2) ** 1.5)
        psi = nu / rho

        A0 = 1 - 0.00669438 / 4 - 3 * 0.00669438 ** 2 / 64
        A2 = 3 / 8 * (0.00669438 + 0.00669438 ** 2 / 4)
        A4 = 15 / 256 * 0.00669438 ** 2
        m = 6378137.0 * (A0 * lat_0 - A2 * math.sin(2 * lat_0) + A4 * math.sin(4 * lat_0))
        m_lat = 6378137.0 * (A0 * lat - A2 * math.sin(2 * lat) + A4 * math.sin(4 * lat))

        d = (n + m - m_lat) / (nu * (1 + tan_lat ** 2 * (psi - 1) * (e / nu) ** 2))
        lat = lat + d
        if abs(lat - lat_prev) < 1e-12:
            break

    sin_lat = math.sin(lat)
    cos_lat = math.cos(lat)
    tan_lat = math.tan(lat)
    nu = 6378137.0 / math.sqrt(1 - 0.00669438 * sin_lat ** 2)

    lng = (_SVY21_LNG_ORIGIN * math.pi / 180.0
           + (1 / cos_lat)
           * (e / nu - (1 + 2 * tan_lat ** 2 + psi - 1) * (e / nu) ** 3 / 6))

    return round(lat * 180 / math.pi, 8), round(lng * 180 / math.pi, 8)


INSERT_SQL = text("""
    INSERT INTO carparks (
        carpark_number, address, x_coord, y_coord,
        car_park_type, type_of_parking_system,
        short_term_parking, free_parking, night_parking,
        car_park_decks, gantry_height, car_park_basement,
        latitude, longitude,
        location
    ) VALUES (
        :carpark_number, :address, :x_coord, :y_coord,
        :car_park_type, :type_of_parking_system,
        :short_term_parking, :free_parking, :night_parking,
        :car_park_decks, :gantry_height, :car_park_basement,
        :latitude, :longitude,
        ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)
    )
    ON CONFLICT (carpark_number) DO UPDATE SET
        address = EXCLUDED.address,
        x_coord = EXCLUDED.x_coord,
        y_coord = EXCLUDED.y_coord,
        car_park_type = EXCLUDED.car_park_type,
        type_of_parking_system = EXCLUDED.type_of_parking_system,
        short_term_parking = EXCLUDED.short_term_parking,
        free_parking = EXCLUDED.free_parking,
        night_parking = EXCLUDED.night_parking,
        car_park_decks = EXCLUDED.car_park_decks,
        gantry_height = EXCLUDED.gantry_height,
        car_park_basement = EXCLUDED.car_park_basement,
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude,
        location = EXCLUDED.location
""")


def parse_bool(val: str) -> bool | None:
    if val.upper() in ("YES", "Y"):
        return True
    if val.upper() in ("NO", "N"):
        return False
    return None


def parse_float(val: str) -> float | None:
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def parse_int(val: str) -> int | None:
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


def seed():
    if not CSV_PATH.exists():
        print(f"CSV not found at {CSV_PATH}, skipping seed.")
        return

    rows = []
    with open(CSV_PATH, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            x = parse_float(row["x_coord"])
            y = parse_float(row["y_coord"])
            lat, lng = svy21_to_wgs84(x, y) if x and y else (None, None)
            rows.append({
                "carpark_number": row["car_park_no"],
                "address": row["address"],
                "x_coord": x,
                "y_coord": y,
                "car_park_type": row["car_park_type"],
                "type_of_parking_system": row["type_of_parking_system"],
                "short_term_parking": row["short_term_parking"],
                "free_parking": row["free_parking"],
                "night_parking": parse_bool(row["night_parking"]),
                "car_park_decks": parse_int(row["car_park_decks"]),
                "gantry_height": parse_float(row["gantry_height"]),
                "car_park_basement": parse_bool(row["car_park_basement"]),
                "latitude": lat,
                "longitude": lng,
            })

    with engine.begin() as conn:
        for row in rows:
            conn.execute(INSERT_SQL, row)

    print(f"Seeded {len(rows)} carparks.")


if __name__ == "__main__":
    seed()
