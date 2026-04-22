import { create } from "zustand";
import { fetchFavourites, addFavourite, removeFavourite } from "../api/favourites";

type FavouritesState = {
  /** Set of carpark_number strings saved by the current user */
  favouriteIds: Set<string>;
  isLoading: boolean;

  /** Fetch favourites from backend — call once after login */
  loadFavourites: () => Promise<void>;

  /** True if this carpark number is saved */
  isFavourite: (carparkNumber: string) => boolean;

  /**
   * Optimistically toggles saved state, then syncs with backend.
   * Rolls back on network failure.
   */
  toggleFavourite: (carparkNumber: string) => Promise<void>;

  /** Call on logout */
  clearFavourites: () => void;
};

export const useFavouritesStore = create<FavouritesState>((set, get) => ({
  favouriteIds: new Set(),
  isLoading: false,

  loadFavourites: async () => {
    set({ isLoading: true });
    const data = await fetchFavourites();
    set({
      favouriteIds: new Set(data.map((c) => c.carpark_number)),
      isLoading: false,
    });
  },

  isFavourite: (carparkNumber) => get().favouriteIds.has(carparkNumber),

  toggleFavourite: async (carparkNumber) => {
    const prev = new Set(get().favouriteIds);
    const isCurrentlyFav = prev.has(carparkNumber);

    // Optimistic update
    const next = new Set(prev);
    isCurrentlyFav ? next.delete(carparkNumber) : next.add(carparkNumber);
    set({ favouriteIds: next });

    const success = isCurrentlyFav
      ? await removeFavourite(carparkNumber)
      : await addFavourite(carparkNumber);

    // Roll back on failure
    if (!success) set({ favouriteIds: prev });
  },

  clearFavourites: () => set({ favouriteIds: new Set() }),
}));
