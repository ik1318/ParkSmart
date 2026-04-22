from types import SimpleNamespace
from unittest.mock import MagicMock

from tests.conftest import TEST_EMAIL, make_fake_user


def test_get_me(authed_client):
    tc, mock_db, fake_user = authed_client
    r = tc.get("/users/me")
    assert r.status_code == 200
    assert r.json()["email"] == TEST_EMAIL


def test_get_me_unauthenticated(client):
    tc, mock_db = client
    r = tc.get("/users/me")
    assert r.status_code == 401


def test_update_preferences_valid(authed_client):
    tc, mock_db, fake_user = authed_client
    r = tc.put("/users/me/preferences", json={
        "price_weight": 0.5,
        "proximity_weight": 0.3,
        "type_weight": 0.2,
    })
    assert r.status_code == 200
    data = r.json()
    assert data["price_weight"] == 0.5
    assert data["proximity_weight"] == 0.3
    assert data["type_weight"] == 0.2


def test_update_preferences_invalid_weights(authed_client):
    tc, mock_db, fake_user = authed_client
    r = tc.put("/users/me/preferences", json={
        "price_weight": 0.5,
        "proximity_weight": 0.3,
        "type_weight": 0.1,  # sums to 0.9
    })
    assert r.status_code == 422


def test_add_favourite(authed_client):
    tc, mock_db, fake_user = authed_client
    fake_carpark = SimpleNamespace(carpark_number="ACB")
    # first call: carpark lookup → found; second call: existing favourite → not found
    mock_db.query.return_value.filter.return_value.first.side_effect = [fake_carpark, None]

    r = tc.post("/users/me/favourites", json={"carpark_number": "ACB"})
    assert r.status_code == 201


def test_add_favourite_duplicate(authed_client):
    tc, mock_db, fake_user = authed_client
    fake_carpark = SimpleNamespace(carpark_number="ACB")
    fake_favourite = MagicMock()
    # first call: carpark found; second call: favourite already exists
    mock_db.query.return_value.filter.return_value.first.side_effect = [fake_carpark, fake_favourite]

    r = tc.post("/users/me/favourites", json={"carpark_number": "ACB"})
    assert r.status_code == 409


def test_remove_favourite(authed_client):
    tc, mock_db, fake_user = authed_client
    fake_favourite = MagicMock()
    mock_db.query.return_value.filter.return_value.first.return_value = fake_favourite

    r = tc.delete("/users/me/favourites/ACB")
    assert r.status_code == 200
