"""Unit tests for scripts/seed_historical.py."""

import csv
import gzip
import sys
from pathlib import Path
from unittest.mock import MagicMock, call, patch

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))


@pytest.fixture
def seed_csv(tmp_path) -> Path:
    """Write a minimal carpark_trend_seed.csv.gz for testing."""
    f = tmp_path / "carpark_trend_seed.csv.gz"
    rows = [
        ["carpark_number", "timestamp", "lot_type", "total_lots", "lots_available"],
        ["ACB", "2026-03-21 08:00:00+00:00", "C", "100", "45"],
        ["HE12", "2026-03-21 08:00:00+00:00", "C", "105", "30"],
    ]
    with gzip.open(f, "wt", encoding="utf-8", newline="") as fh:
        csv.writer(fh).writerows(rows)
    return f


def _make_conn_mock(row_count: int = 0):
    """Return a mock psycopg2 connection whose cursor reports row_count rows."""
    cursor = MagicMock()
    cursor.__enter__ = lambda s: cursor
    cursor.__exit__ = MagicMock(return_value=False)
    cursor.fetchone.return_value = (row_count,)

    conn = MagicMock()
    conn.cursor.return_value = cursor
    return conn, cursor


class TestSeedHistoricalIdempotency:
    def test_skips_when_data_exists(self, seed_csv, capsys):
        conn, cursor = _make_conn_mock(row_count=1000)

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        out = capsys.readouterr().out
        assert "skipping" in out.lower()
        cursor.copy_expert.assert_not_called()

    def test_does_not_commit_when_skipping(self, seed_csv):
        conn, _ = _make_conn_mock(row_count=500)

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        conn.commit.assert_not_called()


class TestSeedHistoricalHappyPath:
    def test_calls_copy_expert(self, seed_csv):
        conn, cursor = _make_conn_mock(row_count=0)
        cursor.fetchone.side_effect = [(0,), (2,), (2,)]

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        cursor.copy_expert.assert_called_once()
        copy_sql = cursor.copy_expert.call_args[0][0]
        assert "carpark_availability" in copy_sql

    def test_resets_sequence(self, seed_csv):
        conn, cursor = _make_conn_mock(row_count=0)
        cursor.fetchone.side_effect = [(0,), (2,), (2,)]

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        calls = [str(c) for c in cursor.execute.call_args_list]
        assert any("setval" in c for c in calls)

    def test_refreshes_continuous_aggregate(self, seed_csv):
        conn, cursor = _make_conn_mock(row_count=0)
        cursor.fetchone.side_effect = [(0,), (2,), (2,)]

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        calls = [str(c) for c in cursor.execute.call_args_list]
        assert any("refresh_continuous_aggregate" in c for c in calls)

    def test_commits_on_success(self, seed_csv):
        conn, cursor = _make_conn_mock(row_count=0)
        cursor.fetchone.side_effect = [(0,), (2,), (2,)]

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        conn.commit.assert_called_once()

    def test_closes_connection(self, seed_csv):
        conn, cursor = _make_conn_mock(row_count=0)
        cursor.fetchone.side_effect = [(0,), (2,), (2,)]

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            seed_historical.seed()

        conn.close.assert_called_once()


class TestSeedHistoricalErrorHandling:
    def test_exits_if_seed_file_missing(self, tmp_path):
        missing = tmp_path / "nonexistent.csv.gz"

        with patch("psycopg2.connect", return_value=MagicMock()), \
             patch("seed_historical.SEED_PATH", missing):
            import seed_historical
            with pytest.raises(SystemExit) as exc_info:
                seed_historical.seed()
        assert exc_info.value.code == 1

    def test_rolls_back_on_copy_error(self, seed_csv):
        conn, cursor = _make_conn_mock(row_count=0)
        cursor.fetchone.return_value = (0,)
        cursor.copy_expert.side_effect = Exception("COPY failed")

        with patch("psycopg2.connect", return_value=conn), \
             patch("seed_historical.SEED_PATH", seed_csv):
            import seed_historical
            with pytest.raises(SystemExit):
                seed_historical.seed()

        conn.rollback.assert_called_once()
        conn.commit.assert_not_called()
