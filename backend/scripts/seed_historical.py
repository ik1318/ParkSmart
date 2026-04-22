"""Seed carpark_availability with 7 days of historical trend data from carpark_trend_seed.csv.gz.

Run once after `docker compose up -d`:
    docker compose exec api python scripts/seed_historical.py

Idempotent — exits early if data already exists. Timestamps are re-stamped relative to
today so the 7-day window always ends at the current date regardless of when the seed
file was generated. After inserting, refreshes the carpark_hourly_avg continuous
aggregate so /trend endpoints return data immediately.
"""

import csv
import gzip
import io
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg2

from app.config import settings

SEED_PATH = Path(__file__).parent.parent / "data" / "carpark_trend_seed.csv.gz"

COPY_SQL = (
    'COPY public.carpark_availability (carpark_number, "timestamp", lot_type, total_lots, lots_available) '
    "FROM STDIN WITH (FORMAT csv, HEADER false)"
)


def _compute_time_offset(path: Path) -> timedelta:
    """Return the delta needed to shift seed timestamps so the latest day = today."""
    max_ts = None
    with gzip.open(path, "rt", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            ts = datetime.fromisoformat(row["timestamp"])
            if max_ts is None or ts > max_ts:
                max_ts = ts
    if max_ts is None:
        return timedelta(0)
    today = datetime.now(tz=timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    seed_last_day = max_ts.replace(hour=0, minute=0, second=0, microsecond=0)
    return today - seed_last_day


class _ShiftedCsvStream:
    """Streams a gzipped CSV, shifting each timestamp by a fixed offset, for psycopg2 copy_expert."""

    def __init__(self, path: Path, offset: timedelta) -> None:
        self._f = gzip.open(path, "rt", encoding="utf-8")
        self._reader = csv.reader(self._f)
        next(self._reader)  # skip header
        self._offset = offset
        self._buf = io.StringIO()

    def read(self, size: int = -1) -> bytes:
        try:
            row = next(self._reader)
            ts = datetime.fromisoformat(row[1]) + self._offset
            row[1] = ts.isoformat()
            return (",".join(row) + "\n").encode("utf-8")
        except StopIteration:
            return b""

    def close(self) -> None:
        self._f.close()


def _count_existing(cur: psycopg2.extensions.cursor) -> int:
    cur.execute("SELECT COUNT(*) FROM carpark_availability")
    return cur.fetchone()[0]


def _reset_sequence(cur: psycopg2.extensions.cursor) -> None:
    cur.execute(
        "SELECT setval('carpark_availability_id_seq', "
        "COALESCE((SELECT MAX(id) FROM carpark_availability), 1))"
    )


def _refresh_aggregate(cur: psycopg2.extensions.cursor) -> None:
    end = datetime.now(tz=timezone.utc)
    start = end - timedelta(days=8)
    cur.execute(
        "CALL refresh_continuous_aggregate('carpark_hourly_avg', %s, %s)",
        (start, end),
    )


def seed() -> None:
    if not SEED_PATH.exists():
        print(f"Seed file not found: {SEED_PATH}", file=sys.stderr)
        print("Run: python backend/scripts/extract_seed.py --backup <path/to/backup.sql>", file=sys.stderr)
        sys.exit(1)

    conn = psycopg2.connect(settings.database_url)
    try:
        with conn.cursor() as cur:
            existing = _count_existing(cur)
        if existing > 0:
            print(f"carpark_availability already has {existing:,} rows — skipping seed.")
            return

        print(f"Loading seed data from {SEED_PATH} ...")
        offset = _compute_time_offset(SEED_PATH)
        print(f"Shifting timestamps by {offset.days} days to align with today ...")
        stream = _ShiftedCsvStream(SEED_PATH, offset)
        try:
            with conn.cursor() as cur:
                cur.copy_expert(COPY_SQL, stream)
        finally:
            stream.close()

        with conn.cursor() as cur:
            inserted = _count_existing(cur)
            print(f"Inserted {inserted:,} rows. Resetting sequence ...")
            _reset_sequence(cur)

        conn.commit()

        # refresh_continuous_aggregate must run outside a transaction block
        conn.autocommit = True
        print("Refreshing carpark_hourly_avg continuous aggregate ...")
        with conn.cursor() as cur:
            _refresh_aggregate(cur)

        print("Done. Historical trend data is ready — /trend endpoints will return data immediately.")
    except Exception as exc:
        conn.rollback()
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)
    finally:
        conn.close()


if __name__ == "__main__":
    seed()
