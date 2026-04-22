import time
import logging
from datetime import datetime

import httpx
from sqlalchemy import text

from app.tasks.celery_app import celery
from app.database import engine
from app.config import settings

logger = logging.getLogger(__name__)

API_URL = f"{settings.api_base_url}/transport/carpark-availability"

INSERT_AVAILABILITY = text("""
    INSERT INTO carpark_availability
        (carpark_number, timestamp, update_datetime, lot_type, total_lots, lots_available)
    VALUES
        (:carpark_number, :timestamp, :update_datetime, :lot_type, :total_lots, :lots_available)
""")

INSERT_LOG = text("""
    INSERT INTO collection_logs (records_inserted, status, error_message, duration_ms)
    VALUES (:records_inserted, :status, :error_message, :duration_ms)
""")


def _parse_datetime(val: str) -> datetime | None:
    for fmt in ("%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(val, fmt)
        except ValueError:
            continue
    return None


@celery.task(
    bind=True,
    name="app.tasks.collector.collect_availability",
    max_retries=3,
    default_retry_delay=60,
)
def collect_availability(self):
    start = time.time()
    records = []

    try:
        with httpx.Client(timeout=30) as client:
            resp = client.get(API_URL)
            resp.raise_for_status()
            data = resp.json()

        items = data.get("items", [])
        if not items:
            raise ValueError("Empty items in API response")

        item = items[0]
        api_timestamp = _parse_datetime(item["timestamp"])

        for carpark in item.get("carpark_data", []):
            carpark_number = carpark.get("carpark_number")
            update_dt = _parse_datetime(carpark.get("update_datetime", ""))

            for lot_info in carpark.get("carpark_info", []):
                records.append({
                    "carpark_number": carpark_number,
                    "timestamp": api_timestamp,
                    "update_datetime": update_dt,
                    "lot_type": lot_info.get("lot_type", ""),
                    "total_lots": int(lot_info.get("total_lots", 0)),
                    "lots_available": int(lot_info.get("lots_available", 0)),
                })

        with engine.begin() as conn:
            for row in records:
                conn.execute(INSERT_AVAILABILITY, row)

        duration_ms = int((time.time() - start) * 1000)
        with engine.begin() as conn:
            conn.execute(INSERT_LOG, {
                "records_inserted": len(records),
                "status": "success",
                "error_message": None,
                "duration_ms": duration_ms,
            })

        logger.info("Collected %d records in %dms", len(records), duration_ms)
        return {"status": "success", "records": len(records)}

    except Exception as exc:
        duration_ms = int((time.time() - start) * 1000)
        try:
            with engine.begin() as conn:
                conn.execute(INSERT_LOG, {
                    "records_inserted": 0,
                    "status": "failed",
                    "error_message": str(exc)[:500],
                    "duration_ms": duration_ms,
                })
        except Exception:
            logger.exception("Failed to log collection error")

        logger.exception("Collection failed")
        raise self.retry(exc=exc)
