import axios from "axios";

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface FavouriteCarpark {
  carpark_number: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  car_park_type: string | null;
  type_of_parking_system: string | null;
  short_term_parking: string | null;
  free_parking: string | null;
  night_parking: boolean | null;
  car_park_decks: number | null;
  gantry_height: number | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Favourites  (JWT token is already on axios.defaults from useAuthStore.setToken)
// ─────────────────────────────────────────────────────────────────────────────

export async function fetchFavourites(): Promise<FavouriteCarpark[]> {
  try {
    const response = await axios.get<FavouriteCarpark[]>(
      `${API_BASE_URL}/users/me/favourites`
    );
    return response.data;
  } catch (error) {
    console.error("fetchFavourites failed:", error);
    return [];
  }
}

export async function addFavourite(carparkNumber: string): Promise<boolean> {
  try {
    await axios.post(`${API_BASE_URL}/users/me/favourites`, {
      carpark_number: carparkNumber,
    });
    return true;
  } catch (error: any) {
    // 409 = already saved — treat as success
    if (error?.response?.status === 409) return true;
    console.error("addFavourite failed:", error);
    return false;
  }
}

export async function removeFavourite(carparkNumber: string): Promise<boolean> {
  try {
    await axios.delete(`${API_BASE_URL}/users/me/favourites/${carparkNumber}`);
    return true;
  } catch (error) {
    console.error("removeFavourite failed:", error);
    return false;
  }
}
