"""Unit tests for scripts/extract_seed.py."""

import csv
import gzip
import sys
import textwrap
from datetime import datetime, timezone
from io import StringIO
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from extract_seed import extract_aggregate_rows, pick_best_day, replicate_7_days, write_seed

_SAMPLE_BACKUP = textwrap.dedent("""\
    -- PostgreSQL database dump
    SET statement_timeout = 0;
    COPY _timescaledb_internal._hyper_4_2_chunk (carpark_number, lot_type, bucket, avg_occupancy_rate, min_available, max_available, avg_available, total_lots) FROM stdin;
    ACB\tC\t2026-03-18 08:00:00+00\t0.45\t30\t60\t45.0\t100
    ACB\tC\t2026-03-18 09:00:00+00\t0.55\t35\t70\t55.0\t100
    HE12\tC\t2026-03-18 08:00:00+00\t0.30\t15\t40\t30.0\t105
    HE12\tC\t2026-03-18 09:00:00+00\t0.40\t20\t50\t40.0\t105
    \\.
    COPY public.carparks FROM stdin;
    1\tACB\tAlbert Centre
    \\.
""")

_MULTI_DAY_BACKUP = textwrap.dedent("""\
    COPY _timescaledb_internal._hyper_4_2_chunk (carpark_number, lot_type, bucket, avg_occupancy_rate, min_available, max_available, avg_available, total_lots) FROM stdin;
    ACB\tC\t2026-03-17 08:00:00+00\t0.45\t30\t60\t45.0\t100
    ACB\tC\t2026-03-18 08:00:00+00\t0.55\t35\t70\t55.0\t100
    ACB\tC\t2026-03-18 09:00:00+00\t0.60\t40\t75\t60.0\t100
    \\.
""")


@pytest.fixture
def sample_backup(tmp_path):
    f = tmp_path / "backup.sql"
    f.write_text(_SAMPLE_BACKUP)
    return f


@pytest.fixture
def multi_day_backup(tmp_path):
    f = tmp_path / "backup.sql"
    f.write_text(_MULTI_DAY_BACKUP)
    return f


class TestExtractAggregateRows:
    def test_parses_all_rows(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        assert len(rows) == 4

    def test_row_structure(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        row = rows[0]
        assert row["carpark_number"] == "ACB"
        assert row["lot_type"] == "C"
        assert "bucket" in row
        assert "avg_available" in row
        assert "total_lots" in row

    def test_stops_at_terminator(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        assert all(r["carpark_number"] in ("ACB", "HE12") for r in rows)

    def test_returns_empty_when_marker_missing(self, tmp_path):
        f = tmp_path / "empty.sql"
        f.write_text("-- no data here\n")
        rows = extract_aggregate_rows(f)
        assert rows == []


class TestPickBestDay:
    def test_picks_day_with_most_rows(self, multi_day_backup):
        rows = extract_aggregate_rows(multi_day_backup)
        best_day, day_rows = pick_best_day(rows)
        assert best_day == "2026-03-18"
        assert len(day_rows) == 2

    def test_day_rows_all_match_best_day(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        best_day, day_rows = pick_best_day(rows)
        assert all(r["bucket"].startswith(best_day) for r in day_rows)


class TestReplicate7Days:
    def test_produces_7x_rows(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        _, day_rows = pick_best_day(rows)
        output = replicate_7_days("2026-03-18", day_rows)
        assert len(output) == 7 * len(day_rows)

    def test_output_tuple_structure(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        _, day_rows = pick_best_day(rows)
        output = replicate_7_days("2026-03-18", day_rows)
        carpark_number, timestamp, lot_type, total_lots, lots_available = output[0]
        assert isinstance(carpark_number, str)
        assert isinstance(timestamp, str)
        assert isinstance(lot_type, str)
        assert isinstance(total_lots, int)
        assert isinstance(lots_available, int)

    def test_timestamps_span_7_distinct_days(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        _, day_rows = pick_best_day(rows)
        output = replicate_7_days("2026-03-18", day_rows)
        dates = {row[1][:10] for row in output}
        assert len(dates) == 7

    def test_lots_available_is_rounded_integer(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        _, day_rows = pick_best_day(rows)
        output = replicate_7_days("2026-03-18", day_rows)
        for _, _, _, _, lots_available in output:
            assert isinstance(lots_available, int)

    def test_most_recent_day_is_today(self, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        _, day_rows = pick_best_day(rows)
        output = replicate_7_days("2026-03-18", day_rows)
        today = datetime.now(tz=timezone.utc).strftime("%Y-%m-%d")
        dates = sorted({row[1][:10] for row in output})
        assert dates[-1] == today


class TestWriteSeed:
    def test_creates_gzip_csv(self, tmp_path, sample_backup):
        rows = extract_aggregate_rows(sample_backup)
        _, day_rows = pick_best_day(rows)
        output_rows = replicate_7_days("2026-03-18", day_rows)

        out_file = tmp_path / "seed.csv.gz"
        import extract_seed
        original = extract_seed.OUTPUT_PATH
        extract_seed.OUTPUT_PATH = out_file
        try:
            write_seed(output_rows)
        finally:
            extract_seed.OUTPUT_PATH = original

        assert out_file.exists()
        with gzip.open(out_file, "rt") as f:
            reader = csv.reader(f)
            header = next(reader)
            assert header == ["carpark_number", "timestamp", "lot_type", "total_lots", "lots_available"]
            data_rows = list(reader)
        assert len(data_rows) == len(output_rows)
