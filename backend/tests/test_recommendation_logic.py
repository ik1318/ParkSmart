from unittest.mock import MagicMock, patch

from app.services.recommendation import filter_carparks
from app.services.pricing import RateResult


def make_carpark_dict(n, carpark_type, free_parking, night_parking):
    return {
        "id": n,
        "carpark_number": f"CP{n}",
        "car_park_type": carpark_type,
        "type_of_parking_system": "ELECTRONIC PARKING",
        "short_term_parking": "WHOLE DAY",
        "free_parking": free_parking,
        "night_parking": night_parking,
        "car_park_decks": 1,
        "gantry_height": 2.0,
        "car_park_basement": False,
        "latitude": 1.300,
        "longitude": 103.800,
        "address": "Test Address",
        "x_coord": 1.0,
        "y_coord": 1.0,
        "location": "POINT(103.8 1.3)",
        "created_at": "2026-01-01T00:00:00",
        "distance_meters": 100,
    }


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_type_priority(get_rate_mock):
    # Setup: two carparks, one matching preferred type and one not
    carparks = [
        make_carpark_dict(1, "SURFACE CAR PARK", "NO", False),
        make_carpark_dict(2, "MULTI-STOREY CAR PARK", "NO", False),
    ]
    # Ensure distance is defined; 1st is closer
    carparks[0]["distance_meters"] = 100
    carparks[1]["distance_meters"] = 200

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result

    # Mock rate for easy score calculations (rate per 30 min = 1.0 => price=2.0)
    get_rate_mock.return_value = RateResult(1.0, "standard", None, None)

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.33,
        proximity_weight=0.33,
        type_weight=0.34,
        preferred_free_parking=False,
        preferred_night_parking=False,
        preferred_radius_km=2.0,
        preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )

    assert len(sorted_carparks) == 2
    assert sorted_carparks[0].carpark_number == "CP1"
    assert sorted_carparks[1].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_radius_none_uses_default(get_rate_mock):
    carparks = [make_carpark_dict(1, "SURFACE CAR PARK", "NO", False)]
    carparks[0]["distance_meters"] = 100  # distance that is less than default radius*1000

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result
    get_rate_mock.return_value = RateResult(1.0, "standard", None, None)

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.33,
        proximity_weight=0.33,
        type_weight=0.34,
        preferred_free_parking=False,
        preferred_night_parking=False,
        preferred_radius_km=None,
        preferred_carpark_type=None,
        db=db,
    )

    # Should return something rather than crash from None comparison
    assert len(sorted_carparks) == 1
    assert sorted_carparks[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_prefers_nonzero_score_when_type_matches(get_rate_mock):
    carparks = [
        make_carpark_dict(1, "SURFACE CAR PARK", "NO", False),
        make_carpark_dict(2, "SURFACE CAR PARK", "NO", False),
    ]
    carparks[0]["distance_meters"] = 150
    carparks[1]["distance_meters"] = 50

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result
    get_rate_mock.return_value = RateResult(1.0, "standard", None, None)

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.5,
        proximity_weight=0.25,
        type_weight=0.25,
        preferred_free_parking=False,
        preferred_night_parking=False,
        preferred_radius_km=1.0,
        preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )

    # With the updated scoring formula, closer should be better.
    assert sorted_carparks[0].carpark_number == "CP2"
    assert sorted_carparks[1].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_closer_distance_has_higher_score(get_rate_mock):
    carparks = [
        make_carpark_dict(1, "SURFACE CAR PARK", "NO", False),
        make_carpark_dict(2, "SURFACE CAR PARK", "NO", False),
    ]
    carparks[0]["distance_meters"] = 100
    carparks[1]["distance_meters"] = 800

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result

    get_rate_mock.return_value = RateResult(1.0, "standard", None, None)

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.33,
        proximity_weight=0.33,
        type_weight=0.34,
        preferred_free_parking=False,
        preferred_night_parking=False,
        preferred_radius_km=2.0,
        preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )

    assert sorted_carparks[0].carpark_number == "CP1"
    assert sorted_carparks[1].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_cheaper_price_has_higher_score(get_rate_mock):
    carparks = [
        make_carpark_dict(1, "SURFACE CAR PARK", "NO", False),
        make_carpark_dict(2, "SURFACE CAR PARK", "NO", False),
    ]
    carparks[0]["distance_meters"] = 100
    carparks[1]["distance_meters"] = 100

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result

    def price_side_effect(cp, *args, **kwargs):
        return RateResult(0.5, "standard", None, None) if cp == "CP1" else RateResult(3.0, "standard", None, None)

    get_rate_mock.side_effect = price_side_effect

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.5,
        proximity_weight=0.25,
        type_weight=0.25,
        preferred_free_parking=False,
        preferred_night_parking=False,
        preferred_radius_km=2.0,
        preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )

    assert sorted_carparks[0].carpark_number == "CP1"
    assert sorted_carparks[1].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_night_parking_filter(get_rate_mock):
    carparks = [
        make_carpark_dict(1, "SURFACE CAR PARK", "NO", False),
        make_carpark_dict(2, "SURFACE CAR PARK", "NO", True),
    ]
    carparks[0]["distance_meters"] = 100
    carparks[1]["distance_meters"] = 100

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result
    get_rate_mock.return_value = RateResult(1.0, "standard", None, None)

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.33,
        proximity_weight=0.33,
        type_weight=0.34,
        preferred_free_parking=False,
        preferred_night_parking=True,
        preferred_radius_km=2.0,
        preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )

    assert len(sorted_carparks) == 1
    assert sorted_carparks[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_filter_carparks_free_parking_filter(get_rate_mock):
    carparks = [
        make_carpark_dict(1, "SURFACE CAR PARK", "NO", True),
        make_carpark_dict(2, "SURFACE CAR PARK", "YES", False),
    ]
    carparks[0]["distance_meters"] = 100
    carparks[1]["distance_meters"] = 100

    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result
    get_rate_mock.return_value = RateResult(1.0, "standard", None, None)

    sorted_carparks = filter_carparks(
        lat=1.301,
        lon=103.854,
        price_weight=0.33,
        proximity_weight=0.33,
        type_weight=0.34,
        preferred_free_parking=True,
        preferred_night_parking=False,
        preferred_radius_km=2.0,
        preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )

    assert len(sorted_carparks) == 1
    assert sorted_carparks[0].carpark_number == "CP2"
