/**
 * Client-side HDB carpark pricing engine.
 *
 * Ported from backend/app/services/pricing.py so parking sessions
 * can calculate costs offline without hitting the backend.
 *
 * All tariff constants sourced from the HDB short-term parking charges page:
 * https://www.hdb.gov.sg/car-parks/shortterm-parking/short-term-parking-charges
 */

// ── Central Area carparks ────────────────────────────────────────────────────
export const CENTRAL_AREA_CARPARKS = new Set([
  "ACB", "BBB", "BRB1", "CY", "DUXM", "HLM",
  "KAB", "KAM", "KAS", "PRM", "SLS", "SR1",
  "SR2", "TPM", "UCS", "WCB",
]);

// ── Peak hour surcharge windows ──────────────────────────────────────────────
type PeakWindow = {
  weekdays: number[] | "daily"; // 0=Mon … 6=Sun
  startHour: number;
  startMin: number;
  endHour: number;
  endMin: number;
};

const PEAK_HOUR_CARPARKS: Record<string, PeakWindow[]> = {
  ACB:  [{ weekdays: [5, 6], startHour: 8, startMin: 0, endHour: 19, endMin: 0 }],
  CY:   [
    { weekdays: [0, 1, 2, 3, 4], startHour: 10, startMin: 0, endHour: 18, endMin: 0 },
    { weekdays: [5, 6], startHour: 8, startMin: 0, endHour: 19, endMin: 0 },
  ],
  SE21: [{ weekdays: [0, 1, 2, 3, 4, 5], startHour: 10, startMin: 0, endHour: 22, endMin: 0 }],
  SE22: [{ weekdays: [0, 1, 2, 3, 4, 5], startHour: 10, startMin: 0, endHour: 22, endMin: 0 }],
  SE24: [{ weekdays: "daily", startHour: 10, startMin: 0, endHour: 22, endMin: 0 }],
  MP14: [{ weekdays: "daily", startHour: 8, startMin: 0, endHour: 20, endMin: 0 }],
  MP15: [{ weekdays: "daily", startHour: 8, startMin: 0, endHour: 20, endMin: 0 }],
  MP16: [{ weekdays: "daily", startHour: 8, startMin: 0, endHour: 20, endMin: 0 }],
  HG9:  [
    { weekdays: [0, 1, 2, 3, 4], startHour: 11, startMin: 0, endHour: 20, endMin: 0 },
    { weekdays: [5, 6], startHour: 9, startMin: 0, endHour: 20, endMin: 0 },
  ],
  HG9T: [
    { weekdays: [0, 1, 2, 3, 4], startHour: 11, startMin: 0, endHour: 20, endMin: 0 },
    { weekdays: [5, 6], startHour: 9, startMin: 0, endHour: 20, endMin: 0 },
  ],
  HG15: [
    { weekdays: [0, 1, 2, 3, 4], startHour: 11, startMin: 0, endHour: 20, endMin: 0 },
    { weekdays: [5, 6], startHour: 9, startMin: 0, endHour: 20, endMin: 0 },
  ],
  HG16: [
    { weekdays: [0, 1, 2, 3, 4], startHour: 11, startMin: 0, endHour: 20, endMin: 0 },
    { weekdays: [5, 6], startHour: 9, startMin: 0, endHour: 20, endMin: 0 },
  ],
};

// ── Tariff rates ($ per 30 min unless noted) ─────────────────────────────────
const CAR_STANDARD_RATE = 0.60;
const CAR_CENTRAL_PEAK_RATE = 1.20;
const CAR_PEAK_SURCHARGE = 0.20;
const HEAVY_RATE = 1.20;
const MOTORCYCLE_RATE = 0.65; // flat per session (day or night)

// ── Caps ─────────────────────────────────────────────────────────────────────
const NPS_NIGHT_CAP = 5.00;        // 10:30pm–7am (NPS carparks only)
const DAILY_CAP_STANDARD = 12.00;
const DAILY_CAP_CENTRAL = 20.00;

// ── Types ────────────────────────────────────────────────────────────────────
export type RateBasis =
  | "no_short_term"
  | "motorcycle"
  | "heavy_vehicle"
  | "central_area_peak"
  | "peak_surcharge"
  | "standard";

export type RateResult = {
  ratePer30Min: number;
  rateBasis: RateBasis;
  nightParkingCap: number | null;
  dailyCap: number | null;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function timeToMinutes(h: number, m: number): number {
  return h * 60 + m;
}

function dtMinutes(dt: Date): number {
  return dt.getHours() * 60 + dt.getMinutes();
}

function isCentralAreaPeak(carparkNumber: string, dt: Date): boolean {
  return (
    CENTRAL_AREA_CARPARKS.has(carparkNumber) &&
    dt.getDay() !== 0 && // not Sunday (JS: 0=Sun)
    // Mon–Sat in JS: getDay() 1–6
    dtMinutes(dt) >= timeToMinutes(7, 0) &&
    dtMinutes(dt) < timeToMinutes(17, 0)
  );
}

function isInPeakWindow(carparkNumber: string, dt: Date): boolean {
  const windows = PEAK_HOUR_CARPARKS[carparkNumber];
  if (!windows) return false;

  // JS getDay(): 0=Sun, 1=Mon … 6=Sat → convert to Python's 0=Mon … 6=Sun
  const pyWeekday = (dt.getDay() + 6) % 7;

  for (const w of windows) {
    const inDay = w.weekdays === "daily" || w.weekdays.includes(pyWeekday);
    const dtMins = dtMinutes(dt);
    if (inDay && dtMins >= timeToMinutes(w.startHour, w.startMin) && dtMins < timeToMinutes(w.endHour, w.endMin)) {
      return true;
    }
  }
  return false;
}

// ── Main rate function ───────────────────────────────────────────────────────

/**
 * Return the applicable HDB short-term parking rate at a given datetime.
 * Direct port of backend get_rate().
 */
export function getRate(
  carparkNumber: string,
  lotType: string,
  shortTermParking: string | null,
  nightParking: boolean,
  dt: Date,
): RateResult {
  const isCentral = CENTRAL_AREA_CARPARKS.has(carparkNumber);
  const nightCap = nightParking ? NPS_NIGHT_CAP : null;
  const dailyCap = isCentral ? DAILY_CAP_CENTRAL : DAILY_CAP_STANDARD;

  if (!shortTermParking || shortTermParking.toUpperCase() === "NO") {
    return { ratePer30Min: 0, rateBasis: "no_short_term", nightParkingCap: null, dailyCap: null };
  }

  // Motorcycles
  if (lotType === "Y" || lotType === "S") {
    return { ratePer30Min: MOTORCYCLE_RATE, rateBasis: "motorcycle", nightParkingCap: nightCap, dailyCap: null };
  }

  // Heavy vehicles
  if (lotType === "H") {
    return { ratePer30Min: HEAVY_RATE, rateBasis: "heavy_vehicle", nightParkingCap: null, dailyCap: null };
  }

  // Cars
  const inPeakWindow = isInPeakWindow(carparkNumber, dt);

  if (isCentralAreaPeak(carparkNumber, dt)) {
    const base = CAR_CENTRAL_PEAK_RATE;
    if (inPeakWindow) {
      return {
        ratePer30Min: Math.round((base + CAR_PEAK_SURCHARGE) * 100) / 100,
        rateBasis: "peak_surcharge",
        nightParkingCap: nightCap,
        dailyCap,
      };
    }
    return { ratePer30Min: base, rateBasis: "central_area_peak", nightParkingCap: nightCap, dailyCap };
  }

  if (inPeakWindow) {
    return {
      ratePer30Min: Math.round((CAR_STANDARD_RATE + CAR_PEAK_SURCHARGE) * 100) / 100,
      rateBasis: "peak_surcharge",
      nightParkingCap: nightCap,
      dailyCap,
    };
  }

  return { ratePer30Min: CAR_STANDARD_RATE, rateBasis: "standard", nightParkingCap: nightCap, dailyCap };
}

// ── Session cost calculator ──────────────────────────────────────────────────

export type SessionCostResult = {
  totalCost: number;
  durationMinutes: number;
  blocks: number; // number of 30-min blocks charged
  currentRate: RateResult;
};

/**
 * Calculate total parking cost between two timestamps by iterating
 * 30-minute blocks. Handles rate changes across peak/off-peak boundaries,
 * daily caps, and night parking caps.
 */
export function calculateSessionCost(
  carparkNumber: string,
  lotType: string,
  shortTermParking: string | null,
  nightParking: boolean,
  startTime: Date,
  endTime: Date,
): SessionCostResult {
  // Motorcycles are flat per-session, not per-block
  if (lotType === "Y" || lotType === "S") {
    const rate = getRate(carparkNumber, lotType, shortTermParking, nightParking, startTime);
    return {
      totalCost: rate.ratePer30Min,
      durationMinutes: Math.round((endTime.getTime() - startTime.getTime()) / 60000),
      blocks: 1,
      currentRate: rate,
    };
  }

  const BLOCK_MS = 30 * 60 * 1000; // 30 minutes
  let total = 0;
  let blocks = 0;
  let cursor = new Date(startTime.getTime());
  let currentRate = getRate(carparkNumber, lotType, shortTermParking, nightParking, cursor);

  // Track daily accumulation (resets at midnight)
  let dailyAccum = 0;
  let currentDay = cursor.getDate();

  while (cursor.getTime() < endTime.getTime()) {
    const rate = getRate(carparkNumber, lotType, shortTermParking, nightParking, cursor);
    currentRate = rate;

    // Reset daily accumulation on day change
    if (cursor.getDate() !== currentDay) {
      dailyAccum = 0;
      currentDay = cursor.getDate();
    }

    let blockCost = rate.ratePer30Min;

    // Apply daily cap
    if (rate.dailyCap !== null && dailyAccum + blockCost > rate.dailyCap) {
      blockCost = Math.max(0, rate.dailyCap - dailyAccum);
    }

    // Apply night parking cap (10:30pm–7am)
    const hour = cursor.getHours();
    const min = cursor.getMinutes();
    const isNightWindow = (hour > 22 || (hour === 22 && min >= 30) || hour < 7);
    if (rate.nightParkingCap !== null && isNightWindow) {
      // Night cap is separate from daily cap — applied to the night window only
      // For simplicity, once daily accumulation in night window exceeds cap, no charge
      if (dailyAccum >= rate.nightParkingCap && isNightWindow) {
        blockCost = 0;
      }
    }

    total += blockCost;
    dailyAccum += blockCost;
    blocks++;
    cursor = new Date(cursor.getTime() + BLOCK_MS);
  }

  return {
    totalCost: Math.round(total * 100) / 100,
    durationMinutes: Math.round((endTime.getTime() - startTime.getTime()) / 60000),
    blocks,
    currentRate,
  };
}

// ── Next rate change helper ──────────────────────────────────────────────────

/**
 * Given the current time and carpark, find the next timestamp when the rate
 * will change (peak start/end, central area peak boundary, midnight).
 * Used to schedule UI updates at the exact moment rates change,
 * instead of polling every minute.
 */
export function getNextRateChangeTime(
  carparkNumber: string,
  lotType: string,
  dt: Date,
): Date | null {
  // Motorcycles and heavy vehicles have flat rates — no changes
  if (lotType === "Y" || lotType === "S" || lotType === "H") return null;

  const candidates: Date[] = [];
  const today = new Date(dt);

  // Central area peak boundaries: 7am and 5pm
  if (CENTRAL_AREA_CARPARKS.has(carparkNumber)) {
    const sevenAm = new Date(today);
    sevenAm.setHours(7, 0, 0, 0);
    if (sevenAm > dt) candidates.push(sevenAm);

    const fivePm = new Date(today);
    fivePm.setHours(17, 0, 0, 0);
    if (fivePm > dt) candidates.push(fivePm);
  }

  // Peak hour windows for this carpark
  const windows = PEAK_HOUR_CARPARKS[carparkNumber];
  if (windows) {
    const pyWeekday = (dt.getDay() + 6) % 7;
    for (const w of windows) {
      const inDay = w.weekdays === "daily" || w.weekdays.includes(pyWeekday);
      if (!inDay) continue;

      const start = new Date(today);
      start.setHours(w.startHour, w.startMin, 0, 0);
      if (start > dt) candidates.push(start);

      const end = new Date(today);
      end.setHours(w.endHour, w.endMin, 0, 0);
      if (end > dt) candidates.push(end);
    }
  }

  // Midnight — daily cap resets
  const midnight = new Date(today);
  midnight.setDate(midnight.getDate() + 1);
  midnight.setHours(0, 0, 0, 0);
  candidates.push(midnight);

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.getTime() - b.getTime());
  return candidates[0];
}
