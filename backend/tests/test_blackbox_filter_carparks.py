"""
Black Box Testing: filter_carparks()
=====================================
Control class: RecommendationService (app/services/recommendation.py)
Method under test: filter_carparks()

Techniques used:
  1. Equivalence Class Partitioning (ECP)
  2. Boundary Value Analysis (BVA)

Equivalence Classes:
─────────────────────────────────────────────────────────────────────────
Parameter                  | EC ID | Class Description          | Representative
─────────────────────────────────────────────────────────────────────────
preferred_radius_km        | R1    | None (use default 1.0)     | None
                           | R2    | Small radius (0 < r < 1)   | 0.5
                           | R3    | Medium radius (1 <= r < 5) | 2.0
                           | R4    | Large radius (>= 5)        | 10.0
─────────────────────────────────────────────────────────────────────────
preferred_carpark_type     | T1    | None (default "C")         | None
                           | T2    | Matching type              | "SURFACE CAR PARK"
                           | T3    | Non-matching type          | "BASEMENT CAR PARK"
─────────────────────────────────────────────────────────────────────────
preferred_free_parking     | F1    | True  (only free parking)  | True
                           | F2    | False (only paid parking)  | False
─────────────────────────────────────────────────────────────────────────
preferred_night_parking    | N1    | True  (only night parking) | True
                           | N2    | False (no night parking)   | False
─────────────────────────────────────────────────────────────────────────
price_weight               | PW1   | Zero weight (0.0)          | 0.0
                           | PW2   | Partial weight (0 < w < 1) | 0.5
                           | PW3   | Full weight (1.0)          | 1.0
─────────────────────────────────────────────────────────────────────────
proximity_weight           | DW1   | Zero weight (0.0)          | 0.0
                           | DW2   | Partial weight (0 < w < 1) | 0.5
                           | DW3   | Full weight (1.0)          | 1.0
─────────────────────────────────────────────────────────────────────────
carpark_distance (derived) | D1    | Within radius              | 100m (radius=1km)
                           | D2    | At radius boundary         | 1000m (radius=1km)
                           | D3    | Beyond radius              | 1500m (radius=1km)
─────────────────────────────────────────────────────────────────────────
carpark_price (derived)    | CP1   | Free (price <= 0)          | 0.0
                           | CP2   | Low price (0 < p < 6)      | 1.0
                           | CP3   | High price (price >= 6)    | 6.0
─────────────────────────────────────────────────────────────────────────
DB results                 | DB1   | Empty result set           | []
                           | DB2   | Single carpark             | [cp1]
                           | DB3   | Multiple carparks          | [cp1, cp2, ...]
─────────────────────────────────────────────────────────────────────────

Boundary Values:
  - preferred_radius_km: None (default), 0.001 (near-zero), 1.0 (default boundary)
  - carpark_price: 0 (free boundary), 6.0 (max boundary), just below 6
  - carpark_distance: 0 (at location), max_distance - 1 (just inside), max_distance (at boundary)
  - weight combinations: all zero (edge), all equal (0.33/0.33/0.34)
"""

from unittest.mock import MagicMock, patch
from app.services.recommendation import filter_carparks
from app.services.pricing import RateResult


# ── Helpers ──────────────────────────────────────────────────────────────

def make_carpark(n, carpark_type="SURFACE CAR PARK", free_parking="NO",
                 night_parking=False, distance_meters=100):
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
        "distance_meters": distance_meters,
    }


def mock_db_with(carparks):
    db = MagicMock()
    result = MagicMock()
    result.mappings.return_value.all.return_value = carparks
    db.execute.return_value = result
    return db


def call_filter(db, rate_mock, **overrides):
    defaults = dict(
        lat=1.301, lon=103.854,
        price_weight=0.33, proximity_weight=0.33, type_weight=0.34,
        preferred_free_parking=False, preferred_night_parking=False,
        preferred_radius_km=2.0, preferred_carpark_type="SURFACE CAR PARK",
        db=db,
    )
    defaults.update(overrides)
    rate_mock.return_value = RateResult(1.0, "standard", None, None)
    return filter_carparks(**defaults)


# ═══════════════════════════════════════════════════════════════════════
# 1. EQUIVALENCE CLASS TESTS
# ═══════════════════════════════════════════════════════════════════════


# ── EC: preferred_radius_km ──────────────────────────────────────────

@patch("app.services.recommendation.get_rate")
def test_ec_R1_radius_none_defaults_to_1km(rate_mock):
    """R1: None radius defaults to 1.0 km. Carpark at 500m should be included."""
    db = mock_db_with([make_carpark(1, distance_meters=500)])
    result = call_filter(db, rate_mock, preferred_radius_km=None, preferred_carpark_type=None)
    assert len(result) == 1


@patch("app.services.recommendation.get_rate")
def test_ec_R2_small_radius_filters_distant(rate_mock):
    """R2: 0.5 km radius. Carpark at 600m should get score_distance=0."""
    carparks = [
        make_carpark(1, distance_meters=100),
        make_carpark(2, distance_meters=600),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_radius_km=0.5)
    # CP2 at 600m > 500m radius, gets 0 proximity score but still returned
    assert len(result) == 2
    # CP1 should rank higher (has proximity score)
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_ec_R3_medium_radius(rate_mock):
    """R3: 2.0 km radius. Both carparks within radius."""
    carparks = [
        make_carpark(1, distance_meters=500),
        make_carpark(2, distance_meters=1500),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_radius_km=2.0)
    assert len(result) == 2
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_ec_R4_large_radius_all_within(rate_mock):
    """R4: 10.0 km radius. All carparks well within range."""
    carparks = [
        make_carpark(1, distance_meters=1000),
        make_carpark(2, distance_meters=5000),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_radius_km=10.0)
    assert len(result) == 2
    assert result[0].carpark_number == "CP1"


# ── EC: preferred_carpark_type ───────────────────────────────────────

@patch("app.services.recommendation.get_rate")
def test_ec_T1_type_none_defaults_to_C(rate_mock):
    """T1: None type defaults to 'C'. Carpark with type 'C' gets type bonus."""
    carparks = [
        make_carpark(1, carpark_type="C", distance_meters=100),
        make_carpark(2, carpark_type="MULTI-STOREY CAR PARK", distance_meters=100),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_carpark_type=None)
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_ec_T2_matching_type_gets_bonus(rate_mock):
    """T2: Matching type gets type_weight bonus score."""
    carparks = [
        make_carpark(1, carpark_type="SURFACE CAR PARK", distance_meters=200),
        make_carpark(2, carpark_type="MULTI-STOREY CAR PARK", distance_meters=100),
    ]
    db = mock_db_with(carparks)
    # Heavy type weight to make type the deciding factor
    result = call_filter(db, rate_mock,
                         price_weight=0.1, proximity_weight=0.1, type_weight=0.8,
                         preferred_carpark_type="SURFACE CAR PARK")
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_ec_T3_no_matching_type_zero_type_score(rate_mock):
    """T3: No carpark matches preferred type — all get type_score=0."""
    carparks = [
        make_carpark(1, carpark_type="SURFACE CAR PARK", distance_meters=100),
        make_carpark(2, carpark_type="MULTI-STOREY CAR PARK", distance_meters=200),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_carpark_type="BASEMENT CAR PARK")
    # Without type bonus, closer + cheaper wins
    assert result[0].carpark_number == "CP1"


# ── EC: preferred_free_parking ───────────────────────────────────────

@patch("app.services.recommendation.get_rate")
def test_ec_F1_free_parking_true_filters_paid(rate_mock):
    """F1: preferred_free_parking=True filters out carparks with free_parking='NO'."""
    carparks = [
        make_carpark(1, free_parking="NO"),
        make_carpark(2, free_parking="YES"),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_free_parking=True,
                         preferred_night_parking=False)
    assert len(result) == 1
    assert result[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_ec_F2_free_parking_false_filters_free(rate_mock):
    """F2: preferred_free_parking=False filters out carparks with free_parking='YES'."""
    carparks = [
        make_carpark(1, free_parking="NO"),
        make_carpark(2, free_parking="YES"),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_free_parking=False,
                         preferred_night_parking=False)
    assert len(result) == 1
    assert result[0].carpark_number == "CP1"


# ── EC: preferred_night_parking ──────────────────────────────────────

@patch("app.services.recommendation.get_rate")
def test_ec_N1_night_parking_true_filters_non_night(rate_mock):
    """N1: preferred_night_parking=True keeps only night_parking=True carparks."""
    carparks = [
        make_carpark(1, night_parking=False),
        make_carpark(2, night_parking=True),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_free_parking=False,
                         preferred_night_parking=True)
    assert len(result) == 1
    assert result[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_ec_N2_night_parking_false_filters_night(rate_mock):
    """N2: preferred_night_parking=False keeps only night_parking=False carparks."""
    carparks = [
        make_carpark(1, night_parking=False),
        make_carpark(2, night_parking=True),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock, preferred_free_parking=False,
                         preferred_night_parking=False)
    assert len(result) == 1
    assert result[0].carpark_number == "CP1"


# ── EC: price_weight variations ──────────────────────────────────────

@patch("app.services.recommendation.get_rate")
def test_ec_PW1_zero_price_weight_ignores_price(rate_mock):
    """PW1: price_weight=0 means price doesn't influence ranking."""
    carparks = [
        make_carpark(1, distance_meters=500),
        make_carpark(2, distance_meters=100),
    ]
    db = mock_db_with(carparks)

    def price_side_effect(cp, *args, **kwargs):
        # CP1 is much cheaper but further away
        if cp == "CP1":
            return RateResult(0.10, "standard", None, None)
        return RateResult(3.0, "standard", None, None)

    rate_mock.side_effect = price_side_effect

    result = call_filter(db, rate_mock,
                         price_weight=0.0, proximity_weight=0.5, type_weight=0.5)
    # With zero price weight, closer CP2 should win
    assert result[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_ec_PW3_full_price_weight_price_dominates(rate_mock):
    """PW3: price_weight=1.0 means price is the only factor."""
    carparks = [
        make_carpark(1, distance_meters=900),
        make_carpark(2, distance_meters=100),
    ]
    db = mock_db_with(carparks)

    def price_side_effect(cp, *args, **kwargs):
        if cp == "CP1":
            return RateResult(0.10, "standard", None, None)
        return RateResult(2.5, "standard", None, None)

    rate_mock.side_effect = price_side_effect

    result = call_filter(db, rate_mock,
                         price_weight=1.0, proximity_weight=0.0, type_weight=0.0)
    # CP1 is cheaper so should rank first despite being further
    assert result[0].carpark_number == "CP1"


# ── EC: DB results ───────────────────────────────────────────────────

@patch("app.services.recommendation.get_rate")
def test_ec_DB1_empty_result_set(rate_mock):
    """DB1: No carparks returned from DB — returns empty list."""
    db = mock_db_with([])
    result = call_filter(db, rate_mock)
    assert result == []


@patch("app.services.recommendation.get_rate")
def test_ec_DB2_single_carpark(rate_mock):
    """DB2: Single carpark returned."""
    db = mock_db_with([make_carpark(1)])
    result = call_filter(db, rate_mock)
    assert len(result) == 1
    assert result[0].carpark_number == "CP1"


# ═══════════════════════════════════════════════════════════════════════
# 2. BOUNDARY VALUE TESTS
# ═══════════════════════════════════════════════════════════════════════

@patch("app.services.recommendation.get_rate")
def test_bv_price_zero_gets_max_score(rate_mock):
    """BVA: carpark_price = 0 → score_price = 1.0 (maximum)."""
    db = mock_db_with([make_carpark(1)])
    rate_mock.return_value = RateResult(0.0, "standard", None, None)  # price = 0*2 = 0
    result = call_filter(db, rate_mock)
    assert len(result) == 1


@patch("app.services.recommendation.get_rate")
def test_bv_price_at_6_gets_zero_score(rate_mock):
    """BVA: carpark_price = 6.0 (rate*2=6) → score_price = 0.0."""
    carparks = [
        make_carpark(1, distance_meters=100),
        make_carpark(2, distance_meters=100),
    ]
    db = mock_db_with(carparks)

    def price_side_effect(cp, *args, **kwargs):
        if cp == "CP1":
            return RateResult(3.0, "standard", None, None)  # price = 3*2 = 6
        return RateResult(1.0, "standard", None, None)      # price = 1*2 = 2

    rate_mock.side_effect = price_side_effect

    result = call_filter(db, rate_mock,
                         price_weight=1.0, proximity_weight=0.0, type_weight=0.0)
    # CP2 (price=2, score > 0) should beat CP1 (price=6, score=0)
    assert result[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_bv_price_just_below_6(rate_mock):
    """BVA: carpark_price = 5.99 → score_price slightly above 0."""
    carparks = [
        make_carpark(1, distance_meters=100),
        make_carpark(2, distance_meters=100),
    ]
    db = mock_db_with(carparks)

    def price_side_effect(cp, *args, **kwargs):
        if cp == "CP1":
            return RateResult(2.995, "standard", None, None)  # price = 5.99
        return RateResult(3.0, "standard", None, None)        # price = 6.0

    rate_mock.side_effect = price_side_effect

    result = call_filter(db, rate_mock,
                         price_weight=1.0, proximity_weight=0.0, type_weight=0.0)
    # CP1 at 5.99 should barely beat CP2 at 6.0
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_bv_distance_at_boundary_gets_zero_proximity(rate_mock):
    """BVA: distance == max_distance → score_distance = 0.0."""
    carparks = [
        make_carpark(1, distance_meters=1000),   # exactly at 1km boundary
        make_carpark(2, distance_meters=500),     # within radius
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         preferred_radius_km=1.0,
                         price_weight=0.0, proximity_weight=1.0, type_weight=0.0)
    # CP1 at boundary gets 0 proximity, CP2 gets positive proximity
    assert result[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_bv_distance_just_inside_boundary(rate_mock):
    """BVA: distance = max_distance - 1 → very small but nonzero proximity score."""
    carparks = [
        make_carpark(1, distance_meters=999),
        make_carpark(2, distance_meters=1000),   # at boundary
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         preferred_radius_km=1.0,
                         price_weight=0.0, proximity_weight=1.0, type_weight=0.0)
    # CP1 (999m) barely inside radius beats CP2 (1000m) at boundary
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_bv_distance_beyond_boundary(rate_mock):
    """BVA: distance > max_distance → score_distance = 0.0."""
    carparks = [
        make_carpark(1, distance_meters=1500),   # beyond 1km
        make_carpark(2, distance_meters=200),    # well within
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         preferred_radius_km=1.0,
                         price_weight=0.0, proximity_weight=1.0, type_weight=0.0)
    assert result[0].carpark_number == "CP2"


@patch("app.services.recommendation.get_rate")
def test_bv_distance_zero_at_location(rate_mock):
    """BVA: distance = 0 → proximity_ratio = 1.0 (max proximity score)."""
    carparks = [
        make_carpark(1, distance_meters=0),
        make_carpark(2, distance_meters=500),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         preferred_radius_km=1.0,
                         price_weight=0.0, proximity_weight=1.0, type_weight=0.0)
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_bv_equal_weights(rate_mock):
    """BVA: Equal weights (0.33, 0.33, 0.34) — balanced scoring."""
    carparks = [
        make_carpark(1, carpark_type="SURFACE CAR PARK", distance_meters=100),
        make_carpark(2, carpark_type="MULTI-STOREY CAR PARK", distance_meters=200),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         price_weight=0.33, proximity_weight=0.33, type_weight=0.34,
                         preferred_carpark_type="SURFACE CAR PARK")
    # CP1 matches type AND is closer → should win
    assert result[0].carpark_number == "CP1"


# ═══════════════════════════════════════════════════════════════════════
# 3. COMBINED EQUIVALENCE CLASS TESTS (multi-parameter)
# ═══════════════════════════════════════════════════════════════════════

@patch("app.services.recommendation.get_rate")
def test_combined_free_and_night_parking(rate_mock):
    """Combined F1+N1: Both free_parking=True and night_parking=True.
    Only carparks with BOTH attributes should pass."""
    carparks = [
        make_carpark(1, free_parking="YES", night_parking=True, distance_meters=100),
        make_carpark(2, free_parking="YES", night_parking=False, distance_meters=100),
        make_carpark(3, free_parking="NO", night_parking=True, distance_meters=100),
        make_carpark(4, free_parking="NO", night_parking=False, distance_meters=100),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         preferred_free_parking=True, preferred_night_parking=True)
    assert len(result) == 1
    assert result[0].carpark_number == "CP1"


@patch("app.services.recommendation.get_rate")
def test_combined_type_match_vs_closer_distance(rate_mock):
    """Combined T2+D1: Type match far away vs non-match close.
    With high type_weight, type match should win."""
    carparks = [
        make_carpark(1, carpark_type="SURFACE CAR PARK", distance_meters=800),
        make_carpark(2, carpark_type="MULTI-STOREY CAR PARK", distance_meters=50),
    ]
    db = mock_db_with(carparks)
    result = call_filter(db, rate_mock,
                         price_weight=0.1, proximity_weight=0.1, type_weight=0.8,
                         preferred_carpark_type="SURFACE CAR PARK")
    assert result[0].carpark_number == "CP1"
