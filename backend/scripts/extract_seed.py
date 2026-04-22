"""One-time script: extract hourly aggregate from backup.sql and write carpark_trend_seed.csv.gz.

Usage:
    python backend/scripts/extract_seed.py --backup ../backup.sql

The script reads the pre-computed _hyper_4_2_chunk COPY block (the materialized
carpark_hourly_avg continuous aggregate), takes 1 complete day's hourly pattern,
replicates it across 7 days relative to today, and writes a compressed CSV seed file.
"""

import argparse
import csv
import gzip
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

OUTPUT_PATH = Path(__file__).parent.parent / "data" / "carpark_trend_seed.csv.gz"
CHUNK_MARKER = "_hyper_4_2_chunk"
COPY_COLS = ["carpark_number", "lot_type", "bucket", "avg_occupancy_rate",
             "min_available", "max_available", "avg_available", "total_lots"]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Extract carpark trend seed from backup.sql")
    parser.add_argument("--backup", required=True, help="Path to backup.sql")
    return parser.parse_args()


def extract_aggregate_rows(backup_path: Path) -> list[dict]:
    """Stream the _hyper_4_2_chunk COPY block and return parsed rows."""
    rows = []
    in_copy = False

    with open(backup_path, encoding="utf-8") as f:
        for line in f:
            if CHUNK_MARKER in line and "FROM stdin" in line:
                in_copy = True
                continue
            if not in_copy:
                continue
            if line.strip() == "\\.":
                break
            parts = line.rstrip("\n").split("\t")
            if len(parts) != len(COPY_COLS):
                continue
            rows.append(dict(zip(COPY_COLS, parts)))

    return rows


def pick_best_day(rows: list[dict]) -> tuple[str, list[dict]]:
    """Return the date string and rows for the most represented day."""
    day_counts: dict[str, int] = {}
    for row in rows:
        day = row["bucket"][:10]
        day_counts[day] = day_counts.get(day, 0) + 1
    best_day = max(day_counts, key=lambda d: day_counts[d])
    day_rows = [r for r in rows if r["bucket"][:10] == best_day]
    print(f"  Best day: {best_day} ({len(day_rows)} hourly buckets)")
    return best_day, day_rows


def replicate_7_days(source_day: str, day_rows: list[dict]) -> list[tuple]:
    """
    Replicate 1 day's hourly pattern across today-6 through today.
    Returns list of (carpark_number, timestamp, lot_type, total_lots, lots_available).
    """
    source_date = datetime.strptime(source_day, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    today = datetime.now(tz=timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)

    output_rows: list[tuple] = []
    for day_offset in range(7):
        target_date = today - timedelta(days=6 - day_offset)
        delta = target_date - source_date

        for row in day_rows:
            try:
                original_ts = datetime.fromisoformat(row["bucket"].replace("+00", "+00:00"))
                new_ts = original_ts + delta
                lots_available = round(float(row["avg_available"]))
                total_lots = int(row["total_lots"])
                output_rows.append((
                    row["carpark_number"],
                    new_ts.isoformat(),
                    row["lot_type"],
                    total_lots,
                    lots_available,
                ))
            except (ValueError, KeyError):
                continue

    return output_rows


def write_seed(output_rows: list[tuple]) -> None:
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUTPUT_PATH, "wt", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["carpark_number", "timestamp", "lot_type", "total_lots", "lots_available"])
        writer.writerows(output_rows)
    size_kb = OUTPUT_PATH.stat().st_size / 1024
    print(f"  Written {len(output_rows):,} rows → {OUTPUT_PATH} ({size_kb:.1f} KB)")


def main() -> None:
    args = parse_args()
    backup_path = Path(args.backup)
    if not backup_path.exists():
        print(f"Error: backup file not found: {backup_path}", file=sys.stderr)
        sys.exit(1)

    print(f"Reading aggregate chunk from {backup_path} ...")
    rows = extract_aggregate_rows(backup_path)
    if not rows:
        print("Error: no aggregate rows found — is this the right backup file?", file=sys.stderr)
        sys.exit(1)
    print(f"  Found {len(rows):,} hourly aggregate rows")

    best_day, day_rows = pick_best_day(rows)
    print("Replicating across 7 days ...")
    output_rows = replicate_7_days(best_day, day_rows)

    print("Writing compressed seed file ...")
    write_seed(output_rows)
    print("Done. Commit backend/data/carpark_trend_seed.csv.gz to git.")


if __name__ == "__main__":
    main()
