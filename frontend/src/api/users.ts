import axios from "axios";

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type LotTypePref = "C" | "H" | "Y";

export interface SearchParams {
  radius_km: number | null;
  lot_type: LotTypePref | null;
  free_parking_only: boolean | null;
  night_parking_only: boolean | null;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  price_weight: number;
  proximity_weight: number;
  type_weight: number;
  preferred_search_params: SearchParams;
  created_at: string;
}

export interface PreferencesUpdate {
  price_weight: number;
  proximity_weight: number;
  type_weight: number;
  preferred_search_params?: Partial<SearchParams> | null;
}

export async function fetchProfile(): Promise<UserProfile | null> {
  try {
    const res = await axios.get<UserProfile>(`${API_BASE_URL}/users/me`);
    return res.data;
  } catch (error) {
    console.warn("Profile fetch failed:", error);
    return null;
  }
}

export async function updatePreferences(body: PreferencesUpdate): Promise<UserProfile | null> {
  try {
    const res = await axios.put<UserProfile>(
      `${API_BASE_URL}/users/me/preferences`,
      body
    );
    return res.data;
  } catch (error) {
    console.warn("Preferences update failed:", error);
    return null;
  }
}
