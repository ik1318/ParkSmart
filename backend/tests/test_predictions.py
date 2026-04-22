import pytest
# Remove "from unittest.mock import patch" since we are using the real function

FAKE_CARPARK_ID = "JM12"
FAKE_DB_RESULT = {
    "total_lots": 100, 
    "lots_available": 50
}

def test_predictions(client):
    """Test the GET /carpark/{carpark_id}/predict endpoint with dummy carpark"""
    test_http, mock_db = client
    mock_execute = mock_db.execute.return_value
    mock_execute.mappings.return_value.first.return_value = FAKE_DB_RESULT
    response = test_http.get(f"/carpark/{FAKE_CARPARK_ID}/predict")

    assert response.status_code == 200
    data = response.json()
    assert "carpark_prediction" in data
    assert isinstance(data["carpark_prediction"], list)
    
    for value in data["carpark_prediction"]:
        assert 0.0 <= value <= 100