from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from app.schemas import CarparkAvailabilityOut, PreferencesUpdate, UserCreate


def test_preferences_update_valid_weights():
    prefs = PreferencesUpdate(price_weight=0.5, proximity_weight=0.3, type_weight=0.2)
    assert prefs.price_weight == 0.5
    assert prefs.proximity_weight == 0.3
    assert prefs.type_weight == 0.2


def test_preferences_update_weights_not_summing_to_one():
    with pytest.raises(ValidationError):
        PreferencesUpdate(price_weight=0.5, proximity_weight=0.3, type_weight=0.1)


def test_occupancy_rate_computed():
    row = CarparkAvailabilityOut(
        carpark_number="ACB",
        lot_type="C",
        total_lots=100,
        lots_available=50,
        timestamp=datetime(2024, 1, 1, tzinfo=timezone.utc),
    )
    assert row.occupancy_rate == 50.0


def test_occupancy_rate_zero_total_lots():
    row = CarparkAvailabilityOut(
        carpark_number="ACB",
        lot_type="C",
        total_lots=0,
        lots_available=0,
        timestamp=datetime(2024, 1, 1, tzinfo=timezone.utc),
    )
    assert row.occupancy_rate == 0.0


def test_user_create_password_too_short():
    with pytest.raises(ValidationError):
        UserCreate(email="user@example.com", password="short")
