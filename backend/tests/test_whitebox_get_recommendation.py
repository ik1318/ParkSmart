"""
White Box Testing: get_recommendation() — Basis Path Testing
==============================================================
Module: app/api/carpark.py
Method under test: get_recommendation() (POST /carpark/recommendation)

Control Flow Graph (CFG):
────────────────────────────
Node 1:  Entry — receive request, current_user
Node 2:  Decision — current_user is None?
Node 3:  [Guest] Call filter_carparks with default weights (0.33/0.33/0.34), return
Node 4:  [Authenticated] Extract user_preferred_params
Node 5:  Decision — free_parking_only is None?
Node 6:  preferred_free_parking = False
Node 7:  preferred_free_parking = True
Node 8:  Decision — night_parking_only is None?
Node 9:  preferred_night_parking = False
Node 10: preferred_night_parking = True
Node 11: Decision — request.preferred_type is None?
Node 12: Decision — user_preferred_params["lot-type"] is None?
Node 13: preferred_type = None
Node 14: preferred_type = user_preferred_params["lot-type"]
Node 15: preferred_type = request.preferred_type
Node 16: Decision — request.preferred_radius_km is None?
Node 17: Decision — user_preferred_params["radius_km"] is None?
Node 18: preferred_radius_km = 1
Node 19: preferred_radius_km = user_preferred_params["radius_km"]
Node 20: preferred_radius_km = request.preferred_radius_km
Node 21: Call filter_carparks with user weights, return

Cyclomatic Complexity:
  V(G) = 7 predicates + 1 = 8

Independent Basis Paths:
  Path 1: 1→2→3           (guest user — no auth)
  Path 2: 1→2→4→5→6→8→9→11→12→13→16→17→18→21   (auth, all params None)
  Path 3: 1→2→4→5→7→…     (auth, free_parking_only not None)
  Path 4: 1→2→4→…→8→10→…  (auth, night_parking_only not None)
  Path 5: 1→2→4→…→11→15   (auth, request.preferred_type provided)
  Path 6: 1→2→4→…→11→12→14 (auth, request type None, user type set)
  Path 7: 1→2→4→…→16→20   (auth, request.preferred_radius_km provided)
  Path 8: 1→2→4→…→16→17→19 (auth, request radius None, user radius set)
"""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.core.security import get_current_user_optional
from app.database import get_db
from app.main import app
from tests.conftest import make_fake_user


# ── Fixtures ─────────────────────────────────────────────────────────

@pytest.fixture
def guest_client():
    """Client with no authentication (current_user=None)."""
    mock_db = MagicMock()
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_current_user_optional] = lambda: None
    yield TestClient(app), mock_db
    app.dependency_overrides.clear()


@pytest.fixture
def auth_client_factory():
    """Factory to create authenticated client with custom user params."""
    def _make(preferred_search_params=None, **user_overrides):
        if preferred_search_params is None:
            preferred_search_params = {
                "radius_km": None,
                "lot-type": None,
                "free_parking_only": None,
                "night_parking_only": None,
            }
        user = make_fake_user(
            preferred_search_params=preferred_search_params,
            **user_overrides,
        )
        mock_db = MagicMock()
        app.dependency_overrides[get_db] = lambda: mock_db
        app.dependency_overrides[get_current_user_optional] = lambda: user
        return TestClient(app), mock_db, user

    yield _make
    app.dependency_overrides.clear()


RECOMMENDATION_URL = "/carpark/recommendation"
BASE_REQUEST = {
    "lat": 1.301,
    "lon": 103.854,
    "preferred_night_parking": None,
    "preferred_free_parking": None,
    "preferred_radius_km": None,
    "preferred_type": None,
}


# ═══════════════════════════════════════════════════════════════════════
# BASIS PATH TESTS
# ═══════════════════════════════════════════════════════════════════════

# Path 1: Guest user (current_user is None)
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path1_guest_user_default_weights(filter_mock, guest_client):
    """Path 1: Guest user → uses default weights 0.33/0.33/0.34, no parking prefs."""
    client, mock_db = guest_client
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    # Verify default weights
    assert args[0][2] == 0.33   # price_weight
    assert args[0][3] == 0.33   # proximity_weight
    assert args[0][4] == 0.34   # type_weight
    # Verify no parking prefs
    assert args[0][5] is False  # preferred_free_parking
    assert args[0][6] is False  # preferred_night_parking


# Path 2: Authenticated, all user params are None → defaults
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path2_auth_all_params_none(filter_mock, auth_client_factory):
    """Path 2: Authenticated user with all preferred_search_params=None.
    free_parking=False, night_parking=False, type=None, radius=1."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": None,
            "lot-type": None,
            "free_parking_only": None,
            "night_parking_only": None,
        }
    )
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][5] is False   # preferred_free_parking (None → False)
    assert args[0][6] is False   # preferred_night_parking (None → False)
    assert args[0][8] is None    # preferred_carpark_type (None stays None)
    assert args[0][7] == 1       # preferred_radius_km (None → default 1)


# Path 3: Authenticated, free_parking_only is NOT None → True
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path3_auth_free_parking_set(filter_mock, auth_client_factory):
    """Path 3: free_parking_only is not None → preferred_free_parking=True."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": None,
            "lot-type": None,
            "free_parking_only": True,
            "night_parking_only": None,
        }
    )
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][5] is True  # preferred_free_parking


# Path 4: Authenticated, night_parking_only is NOT None → True
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path4_auth_night_parking_set(filter_mock, auth_client_factory):
    """Path 4: night_parking_only is not None → preferred_night_parking=True."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": None,
            "lot-type": None,
            "free_parking_only": None,
            "night_parking_only": True,
        }
    )
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][6] is True  # preferred_night_parking


# Path 5: Authenticated, request.preferred_type provided (overrides user)
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path5_request_type_overrides_user(filter_mock, auth_client_factory):
    """Path 5: request.preferred_type is set → uses request value, ignoring user pref."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": None,
            "lot-type": "MULTI-STOREY CAR PARK",
            "free_parking_only": None,
            "night_parking_only": None,
        }
    )
    request_body = {**BASE_REQUEST, "preferred_type": "SURFACE CAR PARK",
                     "preferred_radius_km": None}
    resp = client.post(RECOMMENDATION_URL, json=request_body)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][8] == "SURFACE CAR PARK"  # request overrides user


# Path 6: Authenticated, request type None, user type set
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path6_user_type_used_when_request_none(filter_mock, auth_client_factory):
    """Path 6: request.preferred_type=None, user lot-type set → uses user value."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": None,
            "lot-type": "MULTI-STOREY CAR PARK",
            "free_parking_only": None,
            "night_parking_only": None,
        }
    )
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][8] == "MULTI-STOREY CAR PARK"  # user pref used


# Path 7: Authenticated, request.preferred_radius_km provided
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path7_request_radius_overrides_user(filter_mock, auth_client_factory):
    """Path 7: request.preferred_radius_km set → uses request value."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": 5.0,
            "lot-type": None,
            "free_parking_only": None,
            "night_parking_only": None,
        }
    )
    request_body = {**BASE_REQUEST, "preferred_radius_km": 3.0,
                     "preferred_type": None}
    resp = client.post(RECOMMENDATION_URL, json=request_body)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][7] == 3.0  # request overrides user


# Path 8: Authenticated, request radius None, user radius set
@patch("app.api.carpark.filter_carparks", return_value=[])
def test_path8_user_radius_used_when_request_none(filter_mock, auth_client_factory):
    """Path 8: request.preferred_radius_km=None, user radius_km set → uses user value."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": 5.0,
            "lot-type": None,
            "free_parking_only": None,
            "night_parking_only": None,
        }
    )
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][7] == 5.0  # user pref used


# ═══════════════════════════════════════════════════════════════════════
# COMBINED PATHS: Full parameter coverage
# ═══════════════════════════════════════════════════════════════════════

@patch("app.api.carpark.filter_carparks", return_value=[])
def test_auth_all_user_prefs_set(filter_mock, auth_client_factory):
    """All user preferences populated, no request overrides."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": 2.5,
            "lot-type": "BASEMENT CAR PARK",
            "free_parking_only": True,
            "night_parking_only": True,
        }
    )
    resp = client.post(RECOMMENDATION_URL, json=BASE_REQUEST)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][5] is True               # free_parking
    assert args[0][6] is True               # night_parking
    assert args[0][7] == 2.5                # radius
    assert args[0][8] == "BASEMENT CAR PARK"  # type


@patch("app.api.carpark.filter_carparks", return_value=[])
def test_auth_all_request_overrides(filter_mock, auth_client_factory):
    """Request parameters override all user preferences."""
    client, mock_db, user = auth_client_factory(
        preferred_search_params={
            "radius_km": 2.5,
            "lot-type": "BASEMENT CAR PARK",
            "free_parking_only": None,
            "night_parking_only": None,
        }
    )
    request_body = {
        **BASE_REQUEST,
        "preferred_radius_km": 10.0,
        "preferred_type": "SURFACE CAR PARK",
        "preferred_night_parking": None,
        "preferred_free_parking": None,
    }
    resp = client.post(RECOMMENDATION_URL, json=request_body)
    assert resp.status_code == 200

    filter_mock.assert_called_once()
    args = filter_mock.call_args
    assert args[0][7] == 10.0              # request radius
    assert args[0][8] == "SURFACE CAR PARK"  # request type
