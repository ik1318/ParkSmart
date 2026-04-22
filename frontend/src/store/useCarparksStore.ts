import { create } from "zustand";
import type { Carpark, AvailabilityStatus, LotType } from "../api/types";

export type PriceMode = "any" | "cheapest" | "under1" | "under2" | "under5";

type Filters = {
  query: string;
  availability?: AvailabilityStatus;
  radiusKm: number;
  shadedOnly: boolean;
  type?: Carpark["carpark_type"];
  lotType?: LotType;
  nightParkingOnly: boolean;
  freeParkingOnly: boolean;
  priceMode: PriceMode;
  priceWeight: number;
  proximityWeight: number;
  typeWeight: number;
};

export type SearchAnchor = {
  lat: number;
  lon: number;
  name: string;
};

export type UserLocation = {
  latitude: number;
  longitude: number;
};

type State = {
  filters: Filters;
  carparks: Carpark[];
  bestMatchId: string | null;
  recommendedOrder: string[];
  searchAnchor: SearchAnchor | null;
  userLocation: UserLocation | null;
  setQuery: (q: string) => void;
  setAvailability: (s?: AvailabilityStatus) => void;
  setRadiusKm: (r: number) => void;
  setShadedOnly: (v: boolean) => void;
  setType: (t?: Carpark["carpark_type"]) => void;
  setLotType: (t?: LotType) => void;
  setNightParkingOnly: (v: boolean) => void;
  setFreeParkingOnly: (v: boolean) => void;
  setPriceMode: (m: PriceMode) => void;
  setPriceWeight: (v: number) => void;
  setProximityWeight: (v: number) => void;
  setTypeWeight: (v: number) => void;
  setCarparks: (c: Carpark[]) => void;
  setBestMatchId: (id: string | null) => void;
  setRecommendedOrder: (ids: string[]) => void;
  setSearchAnchor: (anchor: SearchAnchor | null) => void;
  setUserLocation: (loc: UserLocation | null) => void;
};

export const useCarparksStore = create<State>((set) => ({
  filters: {
    query: "",
    availability: undefined,
    radiusKm: 2,
    shadedOnly: false,
    type: undefined,
    lotType: undefined,
    nightParkingOnly: false,
    freeParkingOnly: false,
    priceMode: "any",
    priceWeight: 0.33,
    proximityWeight: 0.33,
    typeWeight: 0.34,
  },
  carparks: [],
  bestMatchId: null,
  recommendedOrder: [],
  searchAnchor: null,
  userLocation: null,
  setQuery: (q) => set((s) => ({ filters: { ...s.filters, query: q } })),
  setAvailability: (a) => set((s) => ({ filters: { ...s.filters, availability: a } })),
  setRadiusKm: (r) => set((s) => ({ filters: { ...s.filters, radiusKm: r } })),
  setShadedOnly: (v) => set((s) => ({ filters: { ...s.filters, shadedOnly: v } })),
  setType: (t) => set((s) => ({ filters: { ...s.filters, type: t } })),
  setLotType: (t) => set((s) => ({ filters: { ...s.filters, lotType: t } })),
  setNightParkingOnly: (v) => set((s) => ({ filters: { ...s.filters, nightParkingOnly: v } })),
  setFreeParkingOnly: (v) => set((s) => ({ filters: { ...s.filters, freeParkingOnly: v } })),
  setPriceMode: (m) => set((s) => ({ filters: { ...s.filters, priceMode: m } })),
  setPriceWeight: (v) => set((s) => ({ filters: { ...s.filters, priceWeight: v } })),
  setProximityWeight: (v) => set((s) => ({ filters: { ...s.filters, proximityWeight: v } })),
  setTypeWeight: (v) => set((s) => ({ filters: { ...s.filters, typeWeight: v } })),
  setCarparks: (c) => set(() => ({ carparks: c })),
  setBestMatchId: (id) => set(() => ({ bestMatchId: id })),
  setRecommendedOrder: (ids) => set(() => ({ recommendedOrder: ids })),
  setSearchAnchor: (anchor) => set(() => ({ searchAnchor: anchor })),
  setUserLocation: (loc) => set(() => ({ userLocation: loc })),
}));
