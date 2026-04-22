# Carpark Availability Backend

Collects real-time carpark availability data from Data.gov.sg every minute and stores it in TimescaleDB (PostgreSQL with time-series optimisations). Provides REST API endpoints for querying current availability, raw history, and pre-aggregated hourly trends.

## Architecture

| Service | Technology | Port |
|---------|-----------|------|
| API | FastAPI + Uvicorn | 8000 |
| Worker | Celery + Beat | - |
| Database | TimescaleDB (PostgreSQL 16) | 5432 |
| Broker | RabbitMQ | 5672, 15672 (management UI) |
| DB Browser | pgAdmin 4 | 5050 |

### Why TimescaleDB

The `carpark_availability` table is an append-only time-series table that grows at ~5,000 rows/minute. TimescaleDB provides:

- **Hypertable** — automatically partitions data into weekly chunks so range queries only scan relevant data
- **Columnar compression** — chunks older than 7 days are compressed (~90% storage reduction)
- **Continuous aggregate** — `carpark_hourly_avg` is an auto-refreshing materialized view of hourly averages, making trend queries instant
- **Retention policies** — old raw data can be dropped automatically while aggregates are kept

## Prerequisites

- Docker and Docker Compose

## Getting Started

1. **Copy the environment file:**

   ```bash
   cp .env.example .env
   ```

2. **Start all services:**

   ```bash
   docker compose up -d
   ```

   On first run this will:
   - Pull TimescaleDB and RabbitMQ images
   - Build the API and worker images
   - Run Alembic migrations (creates tables, enables TimescaleDB hypertable + compression)
   - Seed 2,263 HDB carparks from `data/HDBCarparkInformation.csv`
   - Start the FastAPI server and Celery worker

3. **Verify everything is running:**

   ```bash
   docker compose ps
   ```

   All four services (`postgres`, `rabbitmq`, `api`, `worker`) should show as running/healthy.

> **Migrating from plain PostgreSQL:** If you have an existing `pgdata` volume from the old `postgres:16` image, you must drop it before starting: `docker compose down -v`

## Testing

The test suite uses `pytest` with `MagicMock` for all DB calls — no running database required.

### Install test dependencies

```bash
pip install pytest pytest-cov
```

Or install everything from `requirements.txt`:

```bash
pip install -r requirements.txt
```

### Run the tests

From the `backend/` directory:

```bash
PYTHONPATH=. pytest tests/ -v
```

Run with coverage report:

```bash
PYTHONPATH=. pytest tests/ -v --cov=app --cov-report=term-missing
```

### Test layout

| File | What it tests |
|---|---|
| `tests/test_pricing.py` | Pricing engine pure logic (11 cases) |
| `tests/test_schemas.py` | Pydantic schema validation (5 cases) |
| `tests/test_auth.py` | `POST /auth/register` and `POST /auth/login` (6 cases) |
| `tests/test_users.py` | `/users/me` profile, preferences, favourites (7 cases) |
| `tests/test_carpark.py` | All carpark endpoints (8 cases) |
| `tests/test_recommendation.py` | `POST /carparks/recommendation` endpoints (3 cases) |
| `tests/test_recommendation_logic.py` | Test to ensure recommendation logic is valid (7 cases) |
| `tests/test_predictions.py` | `GET /{carpark_id}/predictions` endpoint, success and fail(2 cases)|

---

## API Endpoints

Base URL: `http://localhost:8000`

### Interactive Docs

Start the server (`docker compose up -d`) then open:

- **Swagger UI** — http://localhost:8000/docs — try every endpoint directly in the browser, including authenticated routes (click **Authorize** and paste a JWT from `POST /auth/login`)
- **ReDoc** — http://localhost:8000/redoc — clean read-only reference view of all schemas and responses

### GET /health

Health check.

```bash
curl http://localhost:8000/health
```

### GET /carparks

Returns all 2,263 HDB carparks with static metadata and WGS84 coordinates (`latitude`/`longitude`) pre-converted from the SVY21 projection at seed time.

```bash
curl http://localhost:8000/carparks
```

Response fields: `carpark_number`, `address`, `latitude`, `longitude`, `car_park_type`, `type_of_parking_system`, `free_parking`, `night_parking`, `car_park_decks`, `gantry_height`.

**Frontend usage pattern:**

- Fetch `GET /carparks` **once on app load** and store in memory/context keyed by `carpark_number`
- Poll `GET /carpark/current` every 60s for live availability (small payload — no static fields)
- On map render, merge by `carpark_number` to get `latitude`/`longitude` for map pins

This avoids re-sending static metadata on every availability poll. The live payload stays lean and the static data is only fetched once.

### GET /carpark/current

Returns the latest availability snapshot for all carparks.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| carpark_id | string | No | Filter by carpark number (e.g. `ACB`) |
| lot_type | string | No | Filter by lot type: `C`, `H`, `S`, or `Y` |

```bash
# All carparks
curl http://localhost:8000/carpark/current

# Specific carpark
curl "http://localhost:8000/carpark/current?carpark_id=ACB"

# Filter by lot type
curl "http://localhost:8000/carpark/current?lot_type=C"
```

### GET /carpark/{carpark_id}/history

Returns raw minute-level time-series data for a specific carpark over a date range.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| carpark_id | path | Yes | Carpark number |
| from_date | date | Yes | Start date (YYYY-MM-DD) |
| to_date | date | Yes | End date (YYYY-MM-DD) |
| lot_type | string | No | Filter by lot type |

```bash
curl "http://localhost:8000/carpark/ACB/history?from_date=2026-03-05&to_date=2026-03-06"
```

### GET /carpark/{carpark_id}/trend

Returns pre-aggregated hourly availability trends from the `carpark_hourly_avg` continuous aggregate. Much faster than querying raw history over long periods.

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| carpark_id | path | Yes | - | Carpark number |
| lot_type | string | No | `C` | Lot type |
| days | int | No | `7` | How many days back (1–90) |

```bash
# Last 7 days of hourly trends for carpark ACB
curl "http://localhost:8000/carpark/ACB/trend"

# Last 30 days
curl "http://localhost:8000/carpark/ACB/trend?days=30"

# Heavy vehicle lots
curl "http://localhost:8000/carpark/ACB/trend?lot_type=H&days=14"
```

Response includes `avg_occupancy_rate`, `min_available`, `max_available`, `avg_available`, and `total_lots` per hour bucket.

### GET /carpark/status

Returns system status: last collection time, total records in DB, and the 10 most recent collection failures.

```bash
curl http://localhost:8000/carpark/status
```

### POST /carpark/recommendation

Returns list of nearby carparks that fit criteria. If user is authenticated, results will be personalised.

 | Field | Type | Default | Description |
 |-----------------|----------|----------------|---------------------------------------------------------------------------------|
 | lat | float | - |Latitude of the search origin(e.g. 1.301) |
 | lon | float | - |Longitude of the search origin(e.g. 103.854) |
 | preferred_night_parking | bool/None | None | Indicate if user prefers a lot with night parking |
 | preferred_free_parking | bool/None | None | Indicates if user prefers a lot with free parking |
 | preferred_radius_km | float/None | None | Indicates how far away from search origin should parking be found |
 | preferred_type | string/None | None | Indicate preferred carpark type. Filter by carpark type: `SURFACE CAR PARK`, `BASEMENT CAR PARK`, `MULTI-STORY CAR PARK` |
 | preferred_lot | string/None | None | Indicate preferred lot type. Filter by lot type: `C`, `H`, `S`, `Y` |
 | preferred_availability | string/None | None | Indicate availability. Filter by `AVAILABLE`, `LIMITED`, `FULL` |
## Useful Commands

```bash
# View worker logs (data collection)
docker compose logs -f worker

# View API logs
docker compose logs -f api

# Stop all services
docker compose down

# Rebuild after code changes
docker compose up -d --build
```

## Monitoring & Database Access

| Tool | URL | Credentials |
|------|-----|-------------|
| RabbitMQ Management UI | http://localhost:15672 | guest / guest |
| pgAdmin (DB browser) | http://localhost:5050 | admin@admin.com / admin |
| Collection status API | http://localhost:8000/carpark/status | — |

### Connecting pgAdmin to the database

1. Open http://localhost:5050 and log in
2. Right-click **Servers** → **Register** → **Server**
3. **General** tab → Name: `carpark`
4. **Connection** tab:
   - Host: `postgres`
   - Port: `5432`
   - Database: `carpark`
   - Username: `carpark`
   - Password: `carpark`
5. Click **Save**

You can then browse all tables, run queries, and inspect TimescaleDB chunks under **Schemas → public → Tables**.

## Database Schema

| Table / View | Type | Description |
|---|---|---|
| `carparks` | Table | Static HDB carpark metadata with WGS84 lat/lng (seeded from CSV) |
| `carpark_availability` | Hypertable | Append-only minute-level availability readings |
| `carpark_hourly_avg` | Continuous Aggregate | Auto-refreshed hourly rollup of availability |
| `collection_logs` | Table | Audit log for each Celery collection run |

## Project Structure

```
backend/
├── docker-compose.yml          Docker services
├── Dockerfile                  Python 3.12 image
├── requirements.txt            Python dependencies
├── .env.example                Environment template
├── alembic.ini                 Alembic config
├── alembic/
│   └── versions/
│       ├── 001_initial_schema.py   Tables + indexes
│       ├── 002_timescaledb.py      Hypertable, compression, continuous aggregate
│       ├── 003_fix_column_types.py TimescaleDB best-practice column types
│       └── 004_add_lat_lng.py      latitude/longitude columns on carparks
├── data/
│   ├── HDBCarparkInformation.csv   Static carpark metadata
│   └── CarparkAvailability.json    API OpenAPI spec
├── app/
│   ├── main.py                 FastAPI application
│   ├── config.py               Settings (from env vars)
│   ├── database.py             SQLAlchemy engine/session
│   ├── models.py               DB models
│   ├── schemas.py              Pydantic response schemas
│   ├── api/
│   │   ├── auth.py             Auth endpoints (register/login)
│   │   ├── carpark.py          Carpark endpoints
│   │   └── users.py            User profile and favourites endpoints
│   ├── core/
│   │   └── security.py         JWT helpers, password hashing
│   ├── services/
│   │   └── pricing.py          HDB parking rate calculation logic
│   └── tasks/
│       ├── celery_app.py       Celery configuration
│       └── collector.py        Data collection task
├── tests/
│   ├── conftest.py             Shared fixtures (MagicMock DB, TestClient)
│   ├── test_pricing.py         Pricing service unit tests
│   ├── test_schemas.py         Pydantic schema unit tests
│   ├── test_auth.py            Auth API integration tests
│   ├── test_users.py           Users API integration tests
│   └── test_carpark.py         Carpark API integration tests
└── scripts/
    └── seed_carparks.py        CSV seeder (runs on startup)
```
