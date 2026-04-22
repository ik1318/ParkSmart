import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from passlib.context import CryptContext

from app.core.security import get_current_user
from app.database import get_db
from app.main import app

_pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")

TEST_EMAIL = "test@test.com"
TEST_PASSWORD = "password123"
TEST_HASH = _pwd.hash(TEST_PASSWORD)
TEST_USER_ID = uuid.UUID("12345678-1234-5678-1234-567812345678")


def make_fake_user(**overrides):
    defaults = dict(
        id=TEST_USER_ID,
        email=TEST_EMAIL,
        display_name="Test User",
        hashed_password=TEST_HASH,
        price_weight=0.33,
        proximity_weight=0.33,
        type_weight=0.34,
        preferred_search_params={
            "radius_km": 1.0,
            "lot_type": "C",
            "free_parking_only": False,
            "night_parking_only": False,
        },
        created_at=datetime(2024, 1, 1, tzinfo=timezone.utc),
    )
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


@pytest.fixture
def fake_user():
    return make_fake_user()


@pytest.fixture
def mock_db():
    return MagicMock()


@pytest.fixture
def client(mock_db):
    app.dependency_overrides[get_db] = lambda: mock_db
    yield TestClient(app), mock_db
    app.dependency_overrides.clear()


@pytest.fixture
def authed_client(mock_db, fake_user):
    app.dependency_overrides[get_db] = lambda: mock_db
    app.dependency_overrides[get_current_user] = lambda: fake_user
    yield TestClient(app), mock_db, fake_user
    app.dependency_overrides.clear()
