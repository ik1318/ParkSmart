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
    {
        "id": 33,
        "carpark_number": "A10",
        "address": "BLK 201/202 ANG MO KIO STREET 22",
        "x_coord": 29247.03,
        "y_coord": 38962.0,
        "car_park_type": "SURFACE CAR PARK",
        "type_of_parking_system": "ELECTRONIC PARKING",
        "short_term_parking": "WHOLE DAY",
        "free_parking": "SUN & PH FR 7AM-10.30PM",
        "night_parking": True,   # 't' in SQL translates to True
        "car_park_decks": 0,
        "gantry_height": 0.0,
        "car_park_basement": False,
        "created_at": "2026-03-27 13:07:05.562433",
        "latitude": 1.36863234,
        "longitude": 103.84452368,
        "location": "0101000020E61000000B930CAD0CF659406AC44806EBE5F53F"
    },
    {
        "id": 34,
        "carpark_number": "A100",
        "address": "BLK 650 ANG MO KIO STREET 61",
        "x_coord": 29033.1895,
        "y_coord": 39996.3712,
        "car_park_type": "SURFACE CAR PARK",
        "type_of_parking_system": "ELECTRONIC PARKING",
        "short_term_parking": "WHOLE DAY",
        "free_parking": "NO",
        "night_parking": True,
        "car_park_decks": 0,
        "gantry_height": 0.0,
        "car_park_basement": False,
        "created_at": "2026-03-27 13:07:05.562433",
        "latitude": 1.37798682,
        "longitude": 103.84260221,
        "location": "0101000020E610000030DFD131EDF559402F8163E83B0CF63F"
    }
    # ... you can add the rest of the rows following this pattern
]

def test_recommendation_unauthenticated(client):
    # Non-authenticated user
    tc, mock_db = client
    payload = {
        "lat": 1.301,
        "lon": 103.854,
        "preferred_night_parking": False,
        "preferred_free_parking": False,
        "preferred_radius_km": 2.0,
        "preferred_type": "SURFACE PARKING"
    }
    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = _FAKE_CARPARK_DATA
    mock_db.execute.return_value = mock_result
    
    r = tc.post("/carpark/recommendation", json=payload)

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


def test_recommendation_authenticated_no_preferred(authed_client):
    # Authenticated user, but no preferences
    tc, mock_db, current_user = authed_client

    payload = {
        "lat": 1.301,
        "lon": 103.854,
        "preferred_night_parking": None,
        "preferred_free_parking": None,
        "preferred_radius_km": None,
        "preferred_type": None
    }
    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = _FAKE_CARPARK_DATA
    mock_db.execute.return_value = mock_result

    r = tc.post("/carpark/recommendation", json=payload)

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

def test_recommendation_authenticated_preferred(authed_client):
    # Authenticated user with preferences
    tc, mock_db, current_user = authed_client

    payload = {
        "lat": 1.301,
        "lon": 103.854,
        "preferred_night_parking": False,
        "preferred_free_parking": False,
        "preferred_radius_km": 2.0,
        "preferred_type": "SURFACE PARKING"
    }
    mock_result = MagicMock()
    mock_result.mappings.return_value.all.return_value = _FAKE_CARPARK_DATA
    mock_db.execute.return_value = mock_result

    r = tc.post("/carpark/recommendation", json=payload)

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