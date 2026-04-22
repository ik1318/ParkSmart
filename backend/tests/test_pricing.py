from datetime import datetime, timezone

from app.services.pricing import get_rate

# Monday 2024-01-08 10:00 SGT (UTC+8) → store as naive but weekday=0
MON_10AM = datetime(2024, 1, 8, 10, 0, tzinfo=timezone.utc)   # Monday
SUN_10AM = datetime(2024, 1, 14, 10, 0, tzinfo=timezone.utc)  # Sunday
SAT_9AM  = datetime(2024, 1, 13, 9, 0, tzinfo=timezone.utc)   # Saturday
MON_2PM  = datetime(2024, 1, 8, 14, 0, tzinfo=timezone.utc)   # Monday 14:00 (peak window for SE24)


def test_standard_car_rate():
    result = get_rate("XX99", "C", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 0.60
    assert result.rate_basis == "standard"


def test_central_area_peak_rate():
    # ACB is a Central Area carpark; Mon 10am is within Mon–Sat 7am–5pm
    result = get_rate("ACB", "C", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 1.20
    assert result.rate_basis == "central_area_peak"


def test_central_area_sunday_is_standard():
    # BBB is Central Area but has no peak-hour surcharge window.
    # On Sunday (weekday 6), _is_central_area_peak is False → falls back to standard.
    result = get_rate("BBB", "C", "WHOLE DAY", False, SUN_10AM)
    assert result.rate_per_30min == 0.60
    assert result.rate_basis == "standard"


def test_peak_hour_surcharge_non_central():
    # SE24 has a daily peak window 10:00–22:00; not in Central Area
    result = get_rate("SE24", "C", "WHOLE DAY", False, MON_2PM)
    assert result.rate_per_30min == 0.80
    assert result.rate_basis == "peak_surcharge"


def test_central_area_plus_peak_surcharge():
    # ACB is Central Area AND has a peak surcharge on weekends 08:00–19:00
    result = get_rate("ACB", "C", "WHOLE DAY", False, SAT_9AM)
    assert result.rate_per_30min == 1.40
    assert result.rate_basis == "peak_surcharge"


def test_heavy_vehicle_rate():
    result = get_rate("XX99", "H", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 1.20
    assert result.rate_basis == "heavy_vehicle"


def test_motorcycle_y_rate():
    result = get_rate("XX99", "Y", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 0.65
    assert result.rate_basis == "motorcycle"


def test_motorcycle_s_rate():
    result = get_rate("XX99", "S", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 0.65
    assert result.rate_basis == "motorcycle"


def test_no_short_term_parking():
    result = get_rate("XX99", "C", "NO", False, MON_10AM)
    assert result.rate_per_30min == 0.00
    assert result.rate_basis == "no_short_term"
    assert result.night_parking_cap is None
    assert result.daily_cap is None


def test_night_parking_cap_present():
    result = get_rate("XX99", "C", "WHOLE DAY", True, MON_10AM)
    assert result.night_parking_cap == 5.00


def test_no_night_parking_cap():
    result = get_rate("XX99", "C", "WHOLE DAY", False, MON_10AM)
    assert result.night_parking_cap is None
