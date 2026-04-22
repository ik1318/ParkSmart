"""HDB carpark pricing service.

All tariff constants are sourced from the HDB short-term parking charges page:
https://www.hdb.gov.sg/car-parks/shortterm-parking/short-term-parking-charges

Per-carpark availability data (short_term_parking, night_parking) is read
from the carparks table, which is seeded from HDBCarparkInformation.csv.
"""

from dataclasses import dataclass
from datetime import datetime, time


# Central Area carparks — sourced from HDB website
CENTRAL_AREA_CARPARKS: frozenset[str] = frozenset({
    "ACB",   # Block 270, 271 Albert Centre
    "BBB",   # Block 232 Bras Basah Complex
    "BRB1",  # Block 665 Tekka Centre
    "CY",    # Block 269, 269A, 269B Cheng Yan Court
    "DUXM",  # Block 1 The Pinnacle @ Duxton
    "HLM",   # Block 531A Upper Cross Street
    "KAB",   # Block 334 Kreta Ayer Road
    "KAM",   # Block 335 Kreta Ayer Road
    "KAS",   # Block 333 Kreta Ayer Road
    "PRM",   # Block 33 Park Crescent
    "SLS",   # Block 4 Sago Lane
    "SR1",   # Block 10 Selegie Road
    "SR2",   # Block 8, 9 Selegie Road
    "TPM",   # Tanjong Pagar Plaza
    "UCS",   # Block 34 Upper Cross Street
    "WCB",   # Block 261, 262, 264 Waterloo Centre
})

# Peak hour surcharge carparks — sourced from HDB website.
# Each entry is a list of (weekdays, start_time, end_time) tuples.
# weekdays: frozenset of ints (0=Mon…6=Sun), or the string "daily".
# During these windows an additional $0.20/30min surcharge applies on top of
# the standard or central-area-peak rate.
_DAILY = "daily"

PEAK_HOUR_CARPARKS: dict[str, list[tuple]] = {
    "ACB":  [(frozenset({5, 6}),          time(8, 0),  time(19, 0))],
    "CY":   [(frozenset({0, 1, 2, 3, 4}), time(10, 0), time(18, 0)),
             (frozenset({5, 6}),          time(8, 0),  time(19, 0))],
    "SE21": [(frozenset({0,1,2,3,4,5}),   time(10, 0), time(22, 0))],
    "SE22": [(frozenset({0,1,2,3,4,5}),   time(10, 0), time(22, 0))],
    "SE24": [(_DAILY,                     time(10, 0), time(22, 0))],
    "MP14": [(_DAILY,                     time(8, 0),  time(20, 0))],
    "MP15": [(_DAILY,                     time(8, 0),  time(20, 0))],
    "MP16": [(_DAILY,                     time(8, 0),  time(20, 0))],
    "HG9":  [(frozenset({0, 1, 2, 3, 4}), time(11, 0), time(20, 0)),
             (frozenset({5, 6}),          time(9, 0),  time(20, 0))],
    "HG9T": [(frozenset({0, 1, 2, 3, 4}), time(11, 0), time(20, 0)),
             (frozenset({5, 6}),          time(9, 0),  time(20, 0))],
    "HG15": [(frozenset({0, 1, 2, 3, 4}), time(11, 0), time(20, 0)),
             (frozenset({5, 6}),          time(9, 0),  time(20, 0))],
    "HG16": [(frozenset({0, 1, 2, 3, 4}), time(11, 0), time(20, 0)),
             (frozenset({5, 6}),          time(9, 0),  time(20, 0))],
}

# Tariff rates — sourced from HDB website
_CAR_STANDARD_RATE = 0.60      # $ per 30 min, outside Central Area
_CAR_CENTRAL_PEAK_RATE = 1.20  # $ per 30 min, Central Area Mon–Sat 7am–5pm
_CAR_PEAK_SURCHARGE = 0.20     # $ per 30 min additional during peak hour windows
_HEAVY_RATE = 1.20             # $ per 30 min, heavy vehicles at all times
_MOTORCYCLE_RATE = 0.65        # $ per lot per session (day or night), lot types Y and S

# Night Parking Scheme caps — sourced from HDB website
_NPS_NIGHT_CAP = 5.00          # $ cap 10:30pm–7am next day (NPS carparks only)
_DAILY_CAP_STANDARD = 12.00    # $ whole-day cap, non-Central Area
_DAILY_CAP_CENTRAL = 20.00     # $ whole-day cap, Central Area


@dataclass
class RateResult:
    rate_per_30min: float
    rate_basis: str
    night_parking_cap: float | None
    daily_cap: float | None


def _is_central_area_peak(carpark_number: str, dt: datetime) -> bool:
    """Mon–Sat 7am–5pm for Central Area carparks."""
    return (
        carpark_number in CENTRAL_AREA_CARPARKS
        and dt.weekday() < 6
        and time(7, 0) <= dt.time() < time(17, 0)
    )


def _is_in_peak_window(carpark_number: str, dt: datetime) -> bool:
    """Check whether dt falls within a peak hour surcharge window."""
    windows = PEAK_HOUR_CARPARKS.get(carpark_number)
    if not windows:
        return False
    for weekdays, start, end in windows:
        in_day = weekdays == _DAILY or dt.weekday() in weekdays
        if in_day and start <= dt.time() < end:
            return True
    return False


def get_rate(
    carpark_number: str,
    lot_type: str,
    short_term_parking: str | None,
    night_parking: bool | None,
    dt: datetime,
) -> RateResult:
    """Return the applicable HDB short-term parking rate for a given datetime.

    Args:
        carpark_number: Carpark identifier from the carparks table.
        lot_type: 'C' (car), 'H' (heavy vehicle), 'Y' (motorcycle),
                  'S' (motorcycle with side car — same rate as Y per HDB).
        short_term_parking: carparks.short_term_parking value from CSV
                            e.g. 'WHOLE DAY', '7AM-10.30PM', 'NO'.
        night_parking: carparks.night_parking boolean from CSV.
        dt: The datetime to price (timezone-aware recommended).
    """
    is_central = carpark_number in CENTRAL_AREA_CARPARKS
    night_cap = _NPS_NIGHT_CAP if night_parking else None
    daily_cap = _DAILY_CAP_CENTRAL if is_central else _DAILY_CAP_STANDARD

    if not short_term_parking or short_term_parking.upper() == "NO":
        return RateResult(
            rate_per_30min=0.0,
            rate_basis="no_short_term",
            night_parking_cap=None,
            daily_cap=None,
        )

    # Motorcycles (Y) and motorcycles with sidecar (S) — flat session rate.
    # HDB website lists no separate tariff for S, so it mirrors Y.
    if lot_type in ("Y", "S"):
        return RateResult(
            rate_per_30min=_MOTORCYCLE_RATE,
            rate_basis="motorcycle",
            night_parking_cap=night_cap,
            daily_cap=None,
        )

    # Heavy vehicles — $1.20/30min regardless of location or time
    if lot_type == "H":
        return RateResult(
            rate_per_30min=_HEAVY_RATE,
            rate_basis="heavy_vehicle",
            night_parking_cap=None,
            daily_cap=None,
        )

    # Cars (C) — Central Area + peak hour surcharge logic
    in_peak_window = _is_in_peak_window(carpark_number, dt)

    if _is_central_area_peak(carpark_number, dt):
        base = _CAR_CENTRAL_PEAK_RATE
        if in_peak_window:
            return RateResult(
                rate_per_30min=round(base + _CAR_PEAK_SURCHARGE, 2),
                rate_basis="peak_surcharge",
                night_parking_cap=night_cap,
                daily_cap=daily_cap,
            )
        return RateResult(
            rate_per_30min=base,
            rate_basis="central_area_peak",
            night_parking_cap=night_cap,
            daily_cap=daily_cap,
        )

    if in_peak_window:
        return RateResult(
            rate_per_30min=round(_CAR_STANDARD_RATE + _CAR_PEAK_SURCHARGE, 2),
            rate_basis="peak_surcharge",
            night_parking_cap=night_cap,
            daily_cap=daily_cap,
        )

    return RateResult(
        rate_per_30min=_CAR_STANDARD_RATE,
        rate_basis="standard",
        night_parking_cap=night_cap,
        daily_cap=daily_cap,
    )
