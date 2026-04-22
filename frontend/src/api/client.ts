import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  Carpark,
  AvailabilityStatus,
  PredictionResponse,
  RecommendationFilters,
} from "./types";

export type { PredictionResponse } from "./types";

const api = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_BASE_URL || "http://localhost:8000",
});

const CARPARK_CACHE_KEY = "carparks.cache.v1";

export async function getCachedCarparks(): Promise<Carpark[] | null> {
  try {
    const raw = await AsyncStorage.getItem(CARPARK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts: number; data: Carpark[] };
    // 24-hour staleness cap so we never render truly ancient data
    if (Date.now() - parsed.ts > 24 * 60 * 60 * 1000) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

async function cacheCarparks(data: Carpark[]): Promise<void> {
  try {
    await AsyncStorage.setItem(
      CARPARK_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), data })
    );
  } catch {
    // Cache is best-effort; ignore quota / serialization errors
  }
}

// Central Area carparks (same set as backend pricing.py)
interface CarparkMetadata {
  carpark_number: string;
  address: string;
  latitude: number;
  longitude: number;
  car_park_type: string;
  type_of_parking_system: string;
  short_term_parking: string | null;
  free_parking: string;
  night_parking: boolean;
  car_park_decks: number;
  gantry_height: number;
  estimated_total_cost?: number | null;
}

interface CarparkAvailability {
  carpark_number: string;
  lot_type: string;
  total_lots: number;
  lots_available: number;
  timestamp: string;
  occupancy_rate: number;
}

export async function fetchCarparks(): Promise<Carpark[]> {
  const result = await fetchCarparksFresh();
  if (result.length > 0) void cacheCarparks(result);
  return result;
}

async function fetchCarparksFresh(): Promise<Carpark[]> {
  try {
    // 1. Fetch static metadata and live availability in parallel
    const [metaRes, availRes] = await Promise.all([
      api.get("/carparks"),
      api.get("/carpark/current")
    ]);

    const metadata: CarparkMetadata[] = metaRes.data.carparks;
    const availability: CarparkAvailability[] = availRes.data.carparks;

    // 2. Create a map for quick availability lookup
    const availMap = new Map<string, CarparkAvailability>();
    availability.forEach(a => {
      // For simplicity, we use the first lot type (usually 'C' for Cars)
      if (!availMap.has(a.carpark_number)) {
        availMap.set(a.carpark_number, a);
      }
    });

    // 3. Merge metadata with availability, excluding season-parking-only and 0-lot carparks
    return metadata.filter(m => {
      const live = availMap.get(m.carpark_number);
      const isShortTermOpen = m.short_term_parking && m.short_term_parking.toUpperCase() !== "NO";
      return live && live.total_lots > 0 && isShortTermOpen;
    }).map(m => {
      const live = availMap.get(m.carpark_number)!;

      const total = live.total_lots;
      const avail = live.lots_available ?? 0;
      
      let status: AvailabilityStatus = "Available";
      if (total > 0) {
        const ratio = avail / total;
        if (ratio === 0) status = "Full";
        else if (ratio < 0.15) status = "Limited";
      }

      // Map backend type to frontend type
      const rawType = m.car_park_type?.toUpperCase() || "";
      let mappedType: Carpark["carpark_type"] = "Unknown";
      if (rawType.includes("SURFACE")) mappedType = "Surface";
      else if (rawType.includes("MULTI-STOREY")) mappedType = "Multi-storey";
      else if (rawType.includes("BASEMENT")) mappedType = "Basement";

      return {
        carpark_id: m.carpark_number,
        postal_code: m.carpark_number,  // HDB uses carpark codes, no postal in dataset
        address: m.address || "Unknown Address",
        latitude: m.latitude,
        longitude: m.longitude,
        total_lots: total,
        carpark_type: mappedType,
        is_shaded: rawType.includes("MULTI-STOREY") || rawType.includes("BASEMENT"),
        current_availability: avail,
        availability_status: status,
        recommendation_score: live ? (avail / total) : 0,
        estimated_total_cost: m.estimated_total_cost ?? undefined,
        short_term_parking: m.short_term_parking,
        night_parking: m.night_parking,
      };
    });
  } catch (error) {
    console.error("Failed to fetch carparks:", error);
    return [];
  }
}

// Keep the mock function for fallback or testing if needed, but renamed
export async function fetchCarparksMock(): Promise<Carpark[]> {
  return [
    {
      carpark_id: "ACB",
      postal_code: "ACB",
      address: "Mock Address A",
      latitude: 1.3521,
      longitude: 103.8198,
      total_lots: 200,
      carpark_type: "Multi-storey",
      is_shaded: true,
      current_availability: 24,
      availability_status: "Limited",
      recommendation_score: 0.82,
      short_term_parking: "WHOLE DAY",
      night_parking: true,
    },
  ];
}

function mapCarparkTypeToBackend(t?: Carpark["carpark_type"]): string | null {
  if (!t || t === "Unknown") return null;
  if (t === "Surface") return "SURFACE CAR PARK";
  if (t === "Multi-storey") return "MULTI-STORY CAR PARK";
  if (t === "Basement") return "BASEMENT CAR PARK";
  return null;
}

function mapAvailabilityToBackend(s?: AvailabilityStatus): string | null {
  if (!s) return null;
  return s.toUpperCase();
}

/**
 * Call POST /carpark/recommendation with the user's location and filters.
 * Returns an ordered list of carpark_number strings, best match first.
 * The backend scores by price, proximity, and carpark type.
 */
export async function fetchRecommendation(
  lat: number,
  lon: number,
  filters?: Partial<RecommendationFilters>,
  signal?: AbortSignal
): Promise<string[]> {
  try {
    const res = await api.post(
      "/carpark/recommendation",
      {
        lat,
        lon,
        preferred_night_parking: filters?.nightParkingOnly ? true : null,
        preferred_free_parking: filters?.freeParkingOnly ? true : null,
        preferred_radius_km: filters?.radiusKm ?? 2.0,
        preferred_type: mapCarparkTypeToBackend(filters?.type),
        preferred_lot: filters?.lotType ?? "C",
        preferred_availability: mapAvailabilityToBackend(filters?.availability),
        price_weight: filters?.priceWeight ?? 0.33,
        proximity_weight: filters?.proximityWeight ?? 0.33,
        type_weight: filters?.typeWeight ?? 0.34,
      },
      { signal }
    );
    // Response is list[CarparkInfoOut] ordered best→worst
    // Each item has carpark_number
    const list: Array<{ carpark_number: string }> = res.data;
    return list.map((item) => item.carpark_number);
  } catch (error) {
    if (axios.isCancel(error)) return [];
    console.warn("Recommendation fetch failed:", error);
    return [];
  }
}

export async function fetchRecommendationByPostal(
  postalCode: string,
  filters?: Partial<RecommendationFilters>,
  signal?: AbortSignal
): Promise<string[]> {
  try {
    const res = await api.post(
      "/carpark/recommendation/postal",
      {
        postal_code: postalCode,
        preferred_night_parking: filters?.nightParkingOnly ? true : null,
        preferred_free_parking: filters?.freeParkingOnly ? true : null,
        preferred_radius_km: filters?.radiusKm ?? 2.0,
        preferred_type: mapCarparkTypeToBackend(filters?.type),
        preferred_lot: filters?.lotType ?? "C",
        preferred_availability: mapAvailabilityToBackend(filters?.availability),
        price_weight: filters?.priceWeight ?? 0.33,
        proximity_weight: filters?.proximityWeight ?? 0.33,
        type_weight: filters?.typeWeight ?? 0.34,
      },
      { signal }
    );
    // Response is list[CarparkInfoOut] ordered best→worst
    // Each item has carpark_number
    const list: Array<{ carpark_number: string }> = res.data;
    return list.map((item) => item.carpark_number);
  } catch (error) {
    if (axios.isCancel(error)) return [];
    console.warn("Postal recommendation fetch failed:", error);
    return [];
  }
}

// ── Nearby Amenities ──────────────────────────────────────────────────────────

export interface Amenity {
  id: number;
  name: string;
  /** hawker | park | mall | mrt | supermarket */
  category: string;
  latitude: number;
  longitude: number;
  address: string | null;
  /** distance in metres from the carpark (optional for search) */
  distance_m?: number;
}

export async function searchAmenities(query: string): Promise<Amenity[]> {
  try {
    const res = await api.get("/carpark/amenity-search", {
      params: { q: query },
    });
    return res.data;
  } catch (error) {
    console.warn("Amenity search failed:", error);
    return [];
  }
}

export async function fetchNearbyAmenities(
  carparkId: string,
  radiusM = 800
): Promise<Amenity[]> {
  try {
    const res = await api.get(`/carpark/${carparkId}/nearby-amenities`, {
      params: { radius_m: radiusM },
    });
    return res.data.amenities as Amenity[];
  } catch (error) {
    console.warn("Nearby amenities fetch failed:", error);
    return [];
  }
}

// ── Collection status ─────────────────────────────────────────────────────────

export interface CollectionFailure {
  collection_time: string;
  records_inserted: number;
  status: string;
  error_message: string | null;
  duration_ms: number | null;
}

export interface CarparkStatus {
  last_collection_time: string | null;
  total_records: number;
  recent_failures: CollectionFailure[];
}

export async function fetchStatus(): Promise<CarparkStatus | null> {
  try {
    const res = await api.get("/carpark/status");
    return res.data as CarparkStatus;
  } catch (error) {
    console.warn("Status fetch failed:", error);
    return null;
  }
}

// ── History / Trend ───────────────────────────────────────────────────────────

export interface HistoryReading {
  timestamp: string;
  lot_type: string;
  total_lots: number;
  lots_available: number;
  occupancy_rate: number;
}

export interface HistoryResponse {
  carpark_id: string;
  period: { from_date: string; to_date: string };
  readings: HistoryReading[];
}

export async function fetchHistory(
  carparkId: string,
  fromDate: Date,
  toDate: Date,
  lotType?: string
): Promise<HistoryResponse | null> {
  try {
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    const params: Record<string, string> = {
      from_date: fmt(fromDate),
      to_date: fmt(toDate),
    };
    if (lotType) params.lot_type = lotType;
    const res = await api.get(`/carpark/${carparkId}/history`, { params });
    return res.data as HistoryResponse;
  } catch (error) {
    console.warn("History fetch failed:", error);
    return null;
  }
}

export interface TrendReading {
  bucket: string;
  avg_occupancy_rate: number;
  min_available: number;
  max_available: number;
  avg_available: number;
  total_lots: number;
}

export interface TrendResponse {
  carpark_id: string;
  lot_type: string;
  interval: string;
  readings: TrendReading[];
}

export async function fetchTrend(
  carparkId: string,
  lotType: string = "C",
  days: number = 7
): Promise<TrendResponse | null> {
  try {
    const res = await api.get(`/carpark/${carparkId}/trend`, {
      params: { lot_type: lotType, days },
    });
    return res.data as TrendResponse;
  } catch (error) {
    console.warn("Trend fetch failed:", error);
    return null;
  }
}

// ── Carpark rate ──────────────────────────────────────────────────────────────

export interface CarparkRate {
  carpark_number: string;
  lot_type: string;
  queried_at: string;
  rate_per_30min: number;
  rate_basis: string;
  night_parking_cap: number | null;
  daily_cap: number | null;
}

export async function fetchRate(
  carparkId: string,
  lotType: string = "C",
  at?: Date
): Promise<CarparkRate | null> {
  try {
    const params: Record<string, string> = { lot_type: lotType };
    if (at) params.at = at.toISOString();
    const res = await api.get(`/carpark/${carparkId}/rate`, { params });
    return res.data as CarparkRate;
  } catch (error) {
    console.warn("Rate fetch failed:", error);
    return null;
  }
}

export async function fetchPrediction(carparkId: string): Promise<PredictionResponse | null> {
  try {
    const res = await api.get(`/carpark/${carparkId}/predict`);
    return res.data as PredictionResponse;
  } catch (error) {
    console.warn("Prediction fetch failed:", error);
    return null;
  }
}
