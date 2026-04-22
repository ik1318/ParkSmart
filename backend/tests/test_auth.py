from tests.conftest import TEST_EMAIL, TEST_PASSWORD, make_fake_user


def test_register_new_user(client):
    tc, mock_db = client
    mock_db.query.return_value.filter.return_value.first.return_value = None

    r = tc.post("/auth/register", json={
        "email": TEST_EMAIL,
        "password": TEST_PASSWORD,
        "display_name": "Test User",
    })

    assert r.status_code == 201
    assert "access_token" in r.json()


def test_register_duplicate_email(client):
    tc, mock_db = client
    mock_db.query.return_value.filter.return_value.first.return_value = make_fake_user()

    r = tc.post("/auth/register", json={
        "email": TEST_EMAIL,
        "password": TEST_PASSWORD,
    })

    assert r.status_code == 409


def test_register_password_too_short(client):
    tc, mock_db = client

    r = tc.post("/auth/register", json={
        "email": TEST_EMAIL,
        "password": "short",
    })

    assert r.status_code == 422


def test_login_correct_credentials(client):
    tc, mock_db = client
    mock_db.query.return_value.filter.return_value.first.return_value = make_fake_user()

    r = tc.post("/auth/login", json={
        "email": TEST_EMAIL,
        "password": TEST_PASSWORD,
    })

    assert r.status_code == 200
    assert "access_token" in r.json()


def test_login_wrong_password(client):
    tc, mock_db = client
    mock_db.query.return_value.filter.return_value.first.return_value = make_fake_user()

    r = tc.post("/auth/login", json={
        "email": TEST_EMAIL,
        "password": "wrongpassword",
    })

    assert r.status_code == 401


def test_login_unknown_email(client):
    tc, mock_db = client
    mock_db.query.return_value.filter.return_value.first.return_value = None

    r = tc.post("/auth/login", json={
        "email": "nobody@example.com",
        "password": TEST_PASSWORD,
    })

    assert r.status_code == 401
