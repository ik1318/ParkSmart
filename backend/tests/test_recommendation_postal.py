import pytest
from unittest.mock import patch, MagicMock

from app.models import Carpark

_FAKE_CARPARK_DATA = [
    {
        "id": 23,
        "carpark_number": "AR1L",
        "address": "3 AND 5 DOVER ROAD",
        "x_coord": 22359.0217,
        "y_coord": 31801.6379,
        "car_park_type": "SURFACE CAR PARK",
        "type_of_parking_system": "ELECTRONIC PARKING",
        "short_term_parking": "NO",
        "free_parking": "NO",
        "night_parking": False,  # 'f' in SQL translates to False
        "car_park_decks": 0,
        "gantry_height": 4.5,
        "car_park_basement": False,
        "created_at": "2026-03-27 13:07:05.562433",
        "latitude": 1.30387657,
        "longitude": 103.78263145,
        "location": "0101000020E61000008CA438A216F2594000BBA2ADADDCF43F"
    },
]


@patch("app.api.carpark.geocode_postal_code")
def test_recommendation_by_postal_success(mock_geocode, client):
    tc, mock_db = client

    # Mock geocoding to return valid coordinates
    mock_geocode.return_value = (1.301, 103.854)

    payload = {
        "postal_code": "123456",
        "preferred_night_parking": None,
        "preferred_free_parking": None,
        "preferred_radius_km": None,
        "preferred_type": None
    }
    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = _FAKE_CARPARK_DATA
    mock_db.execute.return_value = mock_result

    r = tc.post("/carpark/recommendation/postal", json=payload)

    assert r.status_code == 200
    data = r.json()
    assert len(data) > 0, "Expected at least one carpark in response"
    returned_carpark = data[0]
    required_fields = [
        "carpark_number", "address", "latitude", "longitude",
        "car_park_type", "type_of_parking_system", "short_term_parking",
        "free_parking", "night_parking", "car_park_decks", "gantry_height"
    ]
    for field in required_fields:
        assert field in returned_carpark, f"Field '{field}' missing from API response"


@patch("app.api.carpark.geocode_postal_code")
def test_recommendation_by_postal_invalid_postal(mock_geocode, client):
    tc, mock_db = client

    # Mock geocoding to return None (invalid postal code)
    mock_geocode.return_value = None

    payload = {
        "postal_code": "999999",
        "preferred_night_parking": None,
        "preferred_free_parking": None,
        "preferred_radius_km": None,
        "preferred_type": None
    }

    r = tc.post("/carpark/recommendation/postal", json=payload)

    assert r.status_code == 400
    data = r.json()
    assert "Invalid or unrecognized postal code" in data["detail"]