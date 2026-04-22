"""
seed_amenities.py
-----------------
Seeds the `amenities` table with Singapore Points of Interest sourced from
data.gov.sg public datasets (no API key required).

Datasets fetched:
  1. Hawker Centres       – data.gov.sg
  2. Parks                – data.gov.sg
  3. Supermarkets         – data.gov.sg (NTUC / Cold Storage / Giant)
  4. MRT/LRT Stations     – OneMap Search (public, no auth required for search)
  5. Shopping Malls       – curated list with known coordinates

Run inside the Docker container or locally with the correct DATABASE_URL:
    python -m scripts.seed_amenities
"""
import os
import sys
import time
import httpx
from sqlalchemy import create_engine, text

# Add parent directory to sys.path to import from 'app'
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal, engine
from app.models import Amenity

DATABASE_URL = os.getenv("DATABASE_URL")

# ──────────────────────────────────────────────────────────────────────────────
# Category metadata: emoji + display label
# ──────────────────────────────────────────────────────────────────────────────
CATEGORY_META = {
    "hawker": {"emoji": "🍜", "label": "Hawker Centre"},
    "park":   {"emoji": "🌳", "label": "Park"},
    "mall":   {"emoji": "🛍️", "label": "Mall"},
    "mrt":    {"emoji": "🚇", "label": "MRT"},
    "supermarket": {"emoji": "🛒", "label": "Supermarket"},
}

# Force re-seed (set to True to bypass the 'skip if exists' check)
FORCE_RESEED = False

# ──────────────────────────────────────────────────────────────────────────────
# Data fetchers with Retry logic for 429 errors
# ──────────────────────────────────────────────────────────────────────────────

def fetch_with_retry(url, params=None, max_retries=8):
    """Fetch with exponential backoff for 429 Too Many Requests."""
    for i in range(max_retries):
        try:
            resp = httpx.get(url, params=params, timeout=30)
            if resp.status_code == 429:
                wait = (2 ** i) + 2 # Slightly longer wait
                print(f"   ⚠️  Rate limited (429). Waiting {wait}s before retry {i+1}/{max_retries}...")
                time.sleep(wait)
                continue
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPError as e:
            if i == max_retries - 1:
                print(f"   ❌ Final attempt failed: {e}")
                return None
            time.sleep(2)
    return None


def fetch_hawker_centres():
    """Fetch Singapore hawker centres from data.gov.sg."""
    url = "https://data.gov.sg/api/action/datastore_search"
    records = []
    offset = 0
    limit = 100
    while True:
        data = fetch_with_retry(url, params={
            "resource_id": "b80cb643-a732-480d-86b5-e03957bc82aa",  # Hawker Centres dataset
            "limit": limit,
            "offset": offset,
        })
        if not data: break
        result = data.get("result", {})
        batch = result.get("records", [])
        if not batch:
            break
        for r in batch:
            lat = r.get("latitude_hc") or r.get("latitude")
            lng = r.get("longitude_hc") or r.get("longitude")
            name = r.get("name_of_centre") or r.get("name") or "Hawker Centre"
            if lat and lng:
                try:
                    records.append({
                        "name": name.strip(),
                        "category": "hawker",
                        "latitude": float(lat),
                        "longitude": float(lng),
                        "address": r.get("location_of_centre", ""),
                    })
                except (ValueError, TypeError):
                    pass
        offset += limit
        time.sleep(0.5)  # Stay under the radar
        if offset >= result.get("total", 0):
            break
    return records


def fetch_parks():
    """Fetch parks from data.gov.sg National Parks dataset."""
    url = "https://data.gov.sg/api/action/datastore_search"
    records = []
    offset = 0
    limit = 100
    while True:
        data = fetch_with_retry(url, params={
            "resource_id": "5a281c13-0dc3-4685-a1cf-5a23f0c764e0",  # Parks dataset
            "limit": limit,
            "offset": offset,
        })
        if not data: break
        result = data.get("result", {})
        batch = result.get("records", [])
        if not batch:
            break
        for r in batch:
            lat = r.get("latitude")
            lng = r.get("longitude")
            name = r.get("park_name") or r.get("name") or "Park"
            if lat and lng:
                try:
                    records.append({
                        "name": name.strip(),
                        "category": "park",
                        "latitude": float(lat),
                        "longitude": float(lng),
                        "address": r.get("address", ""),
                    })
                except (ValueError, TypeError):
                    pass
        offset += limit
        time.sleep(0.5)  # Stay under the radar
        if offset >= result.get("total", 0):
            break
    return records


def fetch_mrt_stations():
    """Fetch MRT/LRT station locations from OneMap public search (no auth required)."""
    # Use OneMap's public search for well-known MRT keywords
    mrt_lines = [
        "MRT Station", "LRT Station",
    ]
    stations = {}
    for keyword in mrt_lines:
        page = 1
        while True:
            resp = httpx.get(
                "https://www.onemap.gov.sg/api/common/elastic/search",
                params={
                    "searchVal": keyword,
                    "returnGeom": "Y",
                    "getAddrDetails": "Y",
                    "pageNum": page,
                },
                timeout=30,
            )
            if resp.status_code != 200:
                break
            data = resp.json()
            results = data.get("results", [])
            if not results:
                break
            for r in results:
                name = r.get("SEARCHVAL", "")
                lat = r.get("LATITUDE")
                lng = r.get("LONGITUDE")
                if "STATION" in name.upper() and lat and lng:
                    key = name.strip().upper()
                    if key not in stations:
                        stations[key] = {
                            "name": name.strip().title(),
                            "category": "mrt",
                            "latitude": float(lat),
                            "longitude": float(lng),
                            "address": r.get("ADDRESS", ""),
                        }
            if page >= data.get("totalNumPages", 1):
                break
            page += 1
            time.sleep(0.1)  # Be polite to OneMap
    return list(stations.values())


def get_curated_malls():
    """Curated list of major Singapore shopping malls with known coordinates."""
    return [
        {"name": "VivoCity", "category": "mall", "latitude": 1.2640, "longitude": 103.8223, "address": "1 HarbourFront Walk"},
        {"name": "ION Orchard", "category": "mall", "latitude": 1.3043, "longitude": 103.8318, "address": "2 Orchard Turn"},
        {"name": "Jewel Changi Airport", "category": "mall", "latitude": 1.3601, "longitude": 103.9895, "address": "78 Airport Blvd"},
        {"name": "Marina Bay Sands Shoppes", "category": "mall", "latitude": 1.2838, "longitude": 103.8610, "address": "10 Bayfront Ave"},
        {"name": "Bugis Junction", "category": "mall", "latitude": 1.2991, "longitude": 103.8554, "address": "200 Victoria St"},
        {"name": "Tampines Mall", "category": "mall", "latitude": 1.3527, "longitude": 103.9455, "address": "4 Tampines Central 5"},
        {"name": "Jurong Point", "category": "mall", "latitude": 1.3394, "longitude": 103.7063, "address": "63 Jurong West Central 3"},
        {"name": "Northpoint City", "category": "mall", "latitude": 1.4296, "longitude": 103.8358, "address": "930 Yishun Ave 2"},
        {"name": "NEX", "category": "mall", "latitude": 1.3502, "longitude": 103.8728, "address": "23 Serangoon Central"},
        {"name": "Suntec City", "category": "mall", "latitude": 1.2939, "longitude": 103.8572, "address": "3 Temasek Blvd"},
        {"name": "Plaza Singapura", "category": "mall", "latitude": 1.3007, "longitude": 103.8453, "address": "68 Orchard Rd"},
        {"name": "313@Somerset", "category": "mall", "latitude": 1.3008, "longitude": 103.8386, "address": "313 Orchard Rd"},
        {"name": "Bedok Mall", "category": "mall", "latitude": 1.3240, "longitude": 103.9301, "address": "311 New Upper Changi Rd"},
        {"name": "Tiong Bahru Plaza", "category": "mall", "latitude": 1.2862, "longitude": 103.8272, "address": "302 Tiong Bahru Rd"},
        {"name": "Causeway Point", "category": "mall", "latitude": 1.4329, "longitude": 103.7914, "address": "1 Woodlands Square"},
        {"name": "AMK Hub", "category": "mall", "latitude": 1.3700, "longitude": 103.8456, "address": "53 Ang Mo Kio Ave 3"},
        {"name": "Compass One", "category": "mall", "latitude": 1.3862, "longitude": 103.8958, "address": "1 Sengkang Square"},
        {"name": "Westgate", "category": "mall", "latitude": 1.3336, "longitude": 103.7426, "address": "3 Gateway Dr"},
        {"name": "Great World City", "category": "mall", "latitude": 1.2923, "longitude": 103.8245, "address": "1 Kim Seng Promenade"},
        {"name": "Sun Plaza", "category": "mall", "latitude": 1.3948, "longitude": 103.8194, "address": "30 Sembawang Dr"},
    ]


# ──────────────────────────────────────────────────────────────────────────────
# Main seeder
# ──────────────────────────────────────────────────────────────────────────────

def seed():
    """Main seeding logic."""
    print("🚀 Starting Amenity Seeding...")
    
    with SessionLocal() as session:
        # Check if already seeded
        if not FORCE_RESEED:
            count = session.query(Amenity).count()
            if count > 0:
                print(f"✅ Database already has {count} amenities. Skipping seed.")
                print("   (Set FORCE_RESEED = True in scripts/seed_amenities.py if you want to wipe and re-seed)")
                return

        print("🗑️  Clearing existing amenities...")
        session.query(Amenity).delete()
        session.commit()

    all_records = []

    print("🍜 Fetching hawker centres from data.gov.sg...")
    try:
        hawkers = fetch_hawker_centres()
        print(f"   → {len(hawkers)} hawker centres")
        all_records.extend(hawkers)
    except Exception as e:
        print(f"   ⚠ Hawker fetch failed: {e}")

    print("🌳 Fetching parks from data.gov.sg...")
    try:
        parks = fetch_parks()
        print(f"   → {len(parks)} parks")
        all_records.extend(parks)
    except Exception as e:
        print(f"   ⚠ Parks fetch failed: {e}")

    print("🚇 Fetching MRT stations from OneMap...")
    try:
        mrts = fetch_mrt_stations()
        print(f"   → {len(mrts)} MRT/LRT stations")
        all_records.extend(mrts)
    except Exception as e:
        print(f"   ⚠ MRT fetch failed: {e}")

    print("🛍️  Loading curated shopping malls...")
    malls = get_curated_malls()
    print(f"   → {len(malls)} malls")
    all_records.extend(malls)

    print(f"\n💾 Inserting {len(all_records)} amenities into database...")
    insert_sql = text("""
        INSERT INTO amenities (name, category, latitude, longitude, location, address)
        VALUES (:name, :category, :latitude, :longitude,
                ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326),
                :address)
    """)

    with engine.begin() as conn:
        for i, record in enumerate(all_records):
            try:
                conn.execute(insert_sql, {
                    "name":      record["name"],
                    "category":  record["category"],
                    "latitude":  record["latitude"],
                    "longitude": record["longitude"],
                    "address":   record.get("address") or "",
                })
            except Exception as e:
                print(f"   ⚠ Skipped '{record['name']}': {e}")

    print(f"✅ Done! {len(all_records)} amenities seeded.")


if __name__ == "__main__":
    seed()
