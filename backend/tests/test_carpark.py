from datetime import datetime, timezone
from unittest.mock import MagicMock

_TS = datetime(2024, 1, 1, 12, 0, tzinfo=timezone.utc)

_FAKE_CARPARK_ROW = {
    "carpark_number": "ACB",
    "address": "Albert Centre",
    "latitude": 1.3006,
    "longitude": 103.8545,
    "car_park_type": "MULTI-STOREY CAR PARK",
    "type_of_parking_system": "ELECTRONIC PARKING",
    "short_term_parking": "WHOLE DAY",
    "free_parking": "NO",
    "night_parking": True,
    "car_park_decks": 5,
    "gantry_height": 2.1,
}

_FAKE_AVAILABILITY_ROW = {
    "carpark_number": "ACB",
    "lot_type": "C",
    "total_lots": 100,
    "lots_available": 50,
    "timestamp": _TS,
}

_FAKE_TREND_ROW = {
    "bucket": _TS,
    "avg_occupancy_rate": 55.0,
    "min_available": 30,
    "max_available": 70,
    "avg_available": 50,
    "total_lots": 100,
}


def test_health(client):
    tc, _ = client
    r = tc.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_get_carparks(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = [_FAKE_CARPARK_ROW]

    r = tc.get("/carparks")
    assert r.status_code == 200
    data = r.json()
    assert data["total"] == 1
    assert data["carparks"][0]["carpark_number"] == "ACB"


def test_get_carpark_rate(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.first.return_value = {
        "short_term_parking": "WHOLE DAY",
        "night_parking": True,
    }

    r = tc.get("/carpark/ACB/rate?lot_type=C")
    assert r.status_code == 200
    data = r.json()
    assert "rate_per_30min" in data
    assert "rate_basis" in data


def test_get_carpark_rate_not_found(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.first.return_value = None

    r = tc.get("/carpark/UNKNOWN/rate")
    assert r.status_code == 404


def test_get_carpark_history_empty(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = []

    r = tc.get("/carpark/ACB/history?from_date=2024-01-01&to_date=2024-01-02")
    assert r.status_code == 200
    assert r.json()["readings"] == []


def test_get_carpark_history_with_readings(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = [
        {"timestamp": _TS, "lot_type": "C", "total_lots": 100, "lots_available": 40},
        {"timestamp": _TS, "lot_type": "C", "total_lots": 100, "lots_available": 35},
    ]

    r = tc.get("/carpark/ACB/history?from_date=2024-01-01&to_date=2024-01-02")
    assert r.status_code == 200
    data = r.json()
    assert data["carpark_id"] == "ACB"
    assert len(data["readings"]) == 2
    assert data["readings"][0]["lots_available"] == 40
    assert data["readings"][0]["lot_type"] == "C"


def test_get_carpark_history_with_lot_type_filter(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = [
        {"timestamp": _TS, "lot_type": "H", "total_lots": 10, "lots_available": 5},
    ]

    r = tc.get("/carpark/ACB/history?from_date=2024-01-01&to_date=2024-01-02&lot_type=H")
    assert r.status_code == 200
    data = r.json()
    assert data["readings"][0]["lot_type"] == "H"


def test_get_carpark_history_missing_required_params(client):
    tc, _ = client
    r = tc.get("/carpark/ACB/history")
    assert r.status_code == 422


def test_get_carpark_history_missing_to_date(client):
    tc, _ = client
    r = tc.get("/carpark/ACB/history?from_date=2024-01-01")
    assert r.status_code == 422


def test_get_carpark_history_period_in_response(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = []

    r = tc.get("/carpark/HE12/history?from_date=2024-03-01&to_date=2024-03-02")
    assert r.status_code == 200
    data = r.json()
    assert data["period"]["from_date"] == "2024-03-01"
    assert data["period"]["to_date"] == "2024-03-02"


def test_get_current(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = [_FAKE_AVAILABILITY_ROW]

    r = tc.get("/carpark/current")
    assert r.status_code == 200
    data = r.json()
    assert "carparks" in data
    assert len(data["carparks"]) == 1


def test_get_trend(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = [_FAKE_TREND_ROW]

    r = tc.get("/carpark/ACB/trend")
    assert r.status_code == 200
    data = r.json()
    assert "readings" in data
    assert len(data["readings"]) == 1


def test_get_trend_multiple_readings(client):
    tc, mock_db = client
    rows = [
        {**_FAKE_TREND_ROW, "bucket": datetime(2024, 1, 1, h, 0, tzinfo=timezone.utc)}
        for h in range(24)
    ]
    mock_db.execute.return_value.mappings.return_value.all.return_value = rows

    r = tc.get("/carpark/ACB/trend?days=7&lot_type=C")
    assert r.status_code == 200
    data = r.json()
    assert len(data["readings"]) == 24
    assert data["carpark_id"] == "ACB"
    assert data["lot_type"] == "C"


def test_get_trend_empty_returns_empty_readings(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = []

    r = tc.get("/carpark/ACB/trend")
    assert r.status_code == 200
    assert r.json()["readings"] == []


def test_get_trend_reading_fields(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = [_FAKE_TREND_ROW]

    r = tc.get("/carpark/ACB/trend")
    reading = r.json()["readings"][0]
    assert "bucket" in reading
    assert "avg_occupancy_rate" in reading
    assert "min_available" in reading
    assert "max_available" in reading
    assert "avg_available" in reading
    assert "total_lots" in reading


def test_get_trend_days_param_bounds(client):
    tc, mock_db = client
    mock_db.execute.return_value.mappings.return_value.all.return_value = []

    assert tc.get("/carpark/ACB/trend?days=0").status_code == 422
    assert tc.get("/carpark/ACB/trend?days=91").status_code == 422
    assert tc.get("/carpark/ACB/trend?days=1").status_code == 200
    assert tc.get("/carpark/ACB/trend?days=90").status_code == 200


def test_get_status(client):
    tc, mock_db = client

    exec_last = MagicMock()
    exec_last.scalar.return_value = _TS

    exec_count = MagicMock()
    exec_count.scalar.return_value = 42

    exec_failures = MagicMock()
    exec_failures.mappings.return_value.all.return_value = []

    mock_db.execute.side_effect = [exec_last, exec_count, exec_failures]

    r = tc.get("/carpark/status")
    assert r.status_code == 200
    data = r.json()
    assert data["total_records"] == 42
    assert "last_collection_time" in data
