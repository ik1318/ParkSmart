"""
White Box Testing: get_rate() — Basis Path Testing
====================================================
Module: app/services/pricing.py
Methods under test: get_rate(), _is_central_area_peak(), _is_in_peak_window()

Control Flow Graph (CFG) for get_rate():
────────────────────────────────────────
Node 1: Entry — compute is_central, night_cap, daily_cap
Node 2: Decision — not short_term_parking or upper() == "NO"?
Node 3: Return no_short_term (early exit)
Node 4: Decision — lot_type in ("Y", "S")?
Node 5: Return motorcycle (early exit)
Node 6: Decision — lot_type == "H"?
Node 7: Return heavy_vehicle (early exit)
Node 8: Compute in_peak_window
Node 9: Decision — _is_central_area_peak()?
Node 10: Set base = 1.20, Decision — in_peak_window?
Node 11: Return peak_surcharge (central + peak)
Node 12: Return central_area_peak
Node 13: Decision — in_peak_window? (non-central)
Node 14: Return peak_surcharge (non-central)
Node 15: Return standard

Cyclomatic Complexity:
  V(G) = E - N + 2P = 17 - 15 + 2 = 4
  Or by predicates: V(G) = 5 predicates + 1 = 6

Independent Basis Paths:
  Path 1: 1 → 2 → 3                         (no short-term parking)
  Path 2: 1 → 2 → 4 → 5                     (motorcycle)
  Path 3: 1 → 2 → 4 → 6 → 7                 (heavy vehicle)
  Path 4: 1 → 2 → 4 → 6 → 8 → 9 → 10 → 11  (central + peak surcharge)
  Path 5: 1 → 2 → 4 → 6 → 8 → 9 → 10 → 12  (central, no peak)
  Path 6: 1 → 2 → 4 → 6 → 8 → 9 → 13 → 14  (non-central + peak surcharge)
  Path 7: 1 → 2 → 4 → 6 → 8 → 9 → 13 → 15  (standard rate)

Additional paths for helper methods:
  Path 8: _is_central_area_peak — carpark NOT in central set
  Path 9: _is_central_area_peak — in central, Sunday (weekday=6)
  Path 10: _is_in_peak_window — carpark not in PEAK_HOUR_CARPARKS
  Path 11: _is_in_peak_window — in dict, wrong weekday
  Path 12: _is_in_peak_window — in dict, right weekday, outside time range
"""

from datetime import datetime, time, timezone
from app.services.pricing import (
    get_rate, _is_central_area_peak, _is_in_peak_window,
    RateResult, CENTRAL_AREA_CARPARKS, PEAK_HOUR_CARPARKS,
)


# ── Test datetimes ───────────────────────────────────────────────────
MON_10AM = datetime(2024, 1, 8, 10, 0, tzinfo=timezone.utc)    # Monday
MON_2PM  = datetime(2024, 1, 8, 14, 0, tzinfo=timezone.utc)    # Monday 14:00
SAT_9AM  = datetime(2024, 1, 13, 9, 0, tzinfo=timezone.utc)    # Saturday
SUN_10AM = datetime(2024, 1, 14, 10, 0, tzinfo=timezone.utc)   # Sunday
MON_6AM  = datetime(2024, 1, 8, 6, 0, tzinfo=timezone.utc)     # Monday 06:00 (before peak)
MON_5PM  = datetime(2024, 1, 8, 17, 0, tzinfo=timezone.utc)    # Monday 17:00 (at boundary)
MON_11PM = datetime(2024, 1, 8, 23, 0, tzinfo=timezone.utc)    # Monday 23:00 (night)


# ═══════════════════════════════════════════════════════════════════════
# BASIS PATH TESTS for get_rate()
# ═══════════════════════════════════════════════════════════════════════

# Path 1: No short-term parking → early exit
def test_path1_no_short_term_parking_none():
    """Path 1a: short_term_parking is None → rate=0, basis='no_short_term'."""
    result = get_rate("XX99", "C", None, False, MON_10AM)
    assert result.rate_per_30min == 0.0
    assert result.rate_basis == "no_short_term"
    assert result.night_parking_cap is None
    assert result.daily_cap is None


def test_path1_no_short_term_parking_NO():
    """Path 1b: short_term_parking='NO' → rate=0, basis='no_short_term'."""
    result = get_rate("XX99", "C", "NO", False, MON_10AM)
    assert result.rate_per_30min == 0.0
    assert result.rate_basis == "no_short_term"


# Path 2: Motorcycle lot types
def test_path2_motorcycle_Y():
    """Path 2a: lot_type='Y' → $0.65 flat session rate."""
    result = get_rate("XX99", "Y", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 0.65
    assert result.rate_basis == "motorcycle"


def test_path2_motorcycle_S():
    """Path 2b: lot_type='S' (sidecar) → same $0.65 rate as Y."""
    result = get_rate("XX99", "S", "WHOLE DAY", True, MON_10AM)
    assert result.rate_per_30min == 0.65
    assert result.rate_basis == "motorcycle"
    assert result.night_parking_cap == 5.00  # night_parking=True


# Path 3: Heavy vehicle
def test_path3_heavy_vehicle():
    """Path 3: lot_type='H' → $1.20/30min regardless of location/time."""
    result = get_rate("ACB", "H", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 1.20
    assert result.rate_basis == "heavy_vehicle"
    assert result.night_parking_cap is None
    assert result.daily_cap is None


# Path 4: Central area + peak surcharge
def test_path4_central_plus_peak_surcharge():
    """Path 4: Central area carpark during peak hours + peak surcharge window.
    ACB is central AND has peak surcharge on Sat 8am-7pm.
    Sat 9am → central peak ($1.20) + surcharge ($0.20) = $1.40."""
    result = get_rate("ACB", "C", "WHOLE DAY", False, SAT_9AM)
    assert result.rate_per_30min == 1.40
    assert result.rate_basis == "peak_surcharge"


# Path 5: Central area peak, no surcharge window
def test_path5_central_peak_no_surcharge():
    """Path 5: Central area during Mon-Sat 7am-5pm but NOT in peak surcharge window.
    ACB Mon 10am: central peak applies, but ACB peak window is weekends only."""
    result = get_rate("ACB", "C", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 1.20
    assert result.rate_basis == "central_area_peak"


# Path 6: Non-central + peak surcharge
def test_path6_non_central_peak_surcharge():
    """Path 6: Non-central carpark in peak surcharge window.
    SE24 has daily peak 10am-10pm. Mon 2pm = $0.60 + $0.20 = $0.80."""
    result = get_rate("SE24", "C", "WHOLE DAY", False, MON_2PM)
    assert result.rate_per_30min == 0.80
    assert result.rate_basis == "peak_surcharge"


# Path 7: Standard rate (non-central, no peak)
def test_path7_standard_rate():
    """Path 7: Non-central, non-peak → standard $0.60/30min."""
    result = get_rate("XX99", "C", "WHOLE DAY", False, MON_10AM)
    assert result.rate_per_30min == 0.60
    assert result.rate_basis == "standard"


# ═══════════════════════════════════════════════════════════════════════
# BASIS PATH TESTS for _is_central_area_peak()
# ═══════════════════════════════════════════════════════════════════════

# Path 8: Not in central set
def test_path8_not_central_carpark():
    """_is_central_area_peak: carpark not in CENTRAL_AREA_CARPARKS → False."""
    assert _is_central_area_peak("XX99", MON_10AM) is False


# Path 9: Central but Sunday
def test_path9_central_sunday():
    """_is_central_area_peak: central carpark on Sunday (weekday=6) → False."""
    assert _is_central_area_peak("ACB", SUN_10AM) is False


def test_central_before_7am():
    """_is_central_area_peak: central carpark before 7am → False."""
    assert _is_central_area_peak("ACB", MON_6AM) is False


def test_central_at_5pm_boundary():
    """_is_central_area_peak: central carpark at exactly 17:00 → False (< 17:00 fails)."""
    assert _is_central_area_peak("ACB", MON_5PM) is False


def test_central_mon_10am_true():
    """_is_central_area_peak: central carpark Mon 10am → True."""
    assert _is_central_area_peak("ACB", MON_10AM) is True


# ═══════════════════════════════════════════════════════════════════════
# BASIS PATH TESTS for _is_in_peak_window()
# ═══════════════════════════════════════════════════════════════════════

# Path 10: Not in peak carparks dict
def test_path10_not_in_peak_carparks():
    """_is_in_peak_window: carpark not in PEAK_HOUR_CARPARKS → False."""
    assert _is_in_peak_window("XX99", MON_10AM) is False


# Path 11: In dict, wrong weekday
def test_path11_peak_carpark_wrong_day():
    """_is_in_peak_window: ACB peak is weekends only; Monday → False."""
    assert _is_in_peak_window("ACB", MON_10AM) is False


# Path 12: In dict, right weekday, outside time range
def test_path12_peak_carpark_outside_time():
    """_is_in_peak_window: SE24 daily 10am-10pm; Mon 6am → False."""
    assert _is_in_peak_window("SE24", MON_6AM) is False


def test_peak_window_daily_in_range():
    """_is_in_peak_window: SE24 daily 10am-10pm; Mon 2pm → True."""
    assert _is_in_peak_window("SE24", MON_2PM) is True


def test_peak_window_weekend_in_range():
    """_is_in_peak_window: ACB weekends 8am-7pm; Sat 9am → True."""
    assert _is_in_peak_window("ACB", SAT_9AM) is True


# ═══════════════════════════════════════════════════════════════════════
# ADDITIONAL: night_parking_cap and daily_cap logic
# ═══════════════════════════════════════════════════════════════════════

def test_night_parking_cap_when_night_true():
    """night_parking=True → night_parking_cap=$5.00."""
    result = get_rate("XX99", "C", "WHOLE DAY", True, MON_10AM)
    assert result.night_parking_cap == 5.00


def test_night_parking_cap_when_night_false():
    """night_parking=False → night_parking_cap=None."""
    result = get_rate("XX99", "C", "WHOLE DAY", False, MON_10AM)
    assert result.night_parking_cap is None


def test_daily_cap_central_carpark():
    """Central area carpark → daily_cap=$20.00."""
    result = get_rate("ACB", "C", "WHOLE DAY", False, MON_10AM)
    assert result.daily_cap == 20.00


def test_daily_cap_non_central_carpark():
    """Non-central carpark → daily_cap=$12.00."""
    result = get_rate("XX99", "C", "WHOLE DAY", False, MON_10AM)
    assert result.daily_cap == 12.00
