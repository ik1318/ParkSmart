/**
 * useRecommendation
 *
 * Shared hook that requests location permission, calls the backend
 * recommendation endpoint, and stores the result in Zustand.
 *
 * - First run: requests geolocation permission and caches the coords.
 * - Subsequent runs (filter changes): re-fetch using cached coords,
 *   debounced, with AbortController cancellation.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { fetchRecommendation } from '@/src/api/client';
import { useCarparksStore } from '@/src/store/useCarparksStore';
import { useUserStore } from '@/src/store/useUserStore';
import type { RecommendationFilters, LotType } from '@/src/api/types';

const FILTER_DEBOUNCE_MS = 200;

export function useRecommendation(
  isLocating: boolean,
  setIsLocating: (v: boolean) => void,
  setLocationDenied: (v: boolean) => void,
) {
  const carparks = useCarparksStore((s) => s.carparks);
  const bestMatchId = useCarparksStore((s) => s.bestMatchId);
  const setBestMatchId = useCarparksStore((s) => s.setBestMatchId);
  const setRecommendedOrder = useCarparksStore((s) => s.setRecommendedOrder);
  const searchAnchor = useCarparksStore((s) => s.searchAnchor);
  const userLocation = useCarparksStore((s) => s.userLocation);
  const setUserLocation = useCarparksStore((s) => s.setUserLocation);

  // Subscribe to the filter slices that affect ranking.
  // `query` and `shadedOnly` are client-side only and MUST NOT be included here,
  // otherwise every keystroke in the search box would refetch.
  const availability = useCarparksStore((s) => s.filters.availability);
  const radiusKm = useCarparksStore((s) => s.filters.radiusKm);
  const type = useCarparksStore((s) => s.filters.type);
  const lotType = useCarparksStore((s) => s.filters.lotType);
  const nightParkingOnly = useCarparksStore((s) => s.filters.nightParkingOnly);
  const freeParkingOnly = useCarparksStore((s) => s.filters.freeParkingOnly);
  const priceWeight = useCarparksStore((s) => s.filters.priceWeight);
  const proximityWeight = useCarparksStore((s) => s.filters.proximityWeight);
  const typeWeight = useCarparksStore((s) => s.filters.typeWeight);
  const userProfile = useUserStore((s) => s.profile);

  const inFlight = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isRefreshingRec, setIsRefreshingRec] = useState(false);
  const [lastSuccessAnchor, setLastSuccessAnchor] = useState<string | null>(null);

  const currentFilters = useCallback(
    (): Partial<RecommendationFilters> => {
      // Fall back to the user's saved preferences for any filter the
      // explicit UI hasn't set. Keeps guest users on defaults.
      const sp = userProfile?.preferred_search_params;
      return {
        availability,
        radiusKm: searchAnchor ? 4 : (radiusKm ?? sp?.radius_km ?? 2),
        type,
        lotType: lotType ?? ((sp?.lot_type as LotType | null) ?? undefined),
        nightParkingOnly: nightParkingOnly || (sp?.night_parking_only ?? false),
        freeParkingOnly: freeParkingOnly || (sp?.free_parking_only ?? false),
        priceWeight: priceWeight ?? 0.33,
        proximityWeight: proximityWeight ?? 0.33,
        typeWeight: typeWeight ?? 0.34,
      };
    },
    [availability, radiusKm, type, lotType, nightParkingOnly, freeParkingOnly, priceWeight, proximityWeight, typeWeight, userProfile, searchAnchor]
  );

  const runWithCoords = useCallback(
    async (lat: number, lon: number) => {
      setUserLocation({ latitude: lat, longitude: lon });
      const ids = await fetchRecommendation(lat, lon, currentFilters());
      setIsLocating(false);
      inFlight.current = false;
      if (ids.length > 0) {
        setBestMatchId(ids[0]);
        // Slice to top 25 for faster frontend processing
        const topIds = ids.slice(0, 25);
        setRecommendedOrder(topIds);
        setLastSuccessAnchor(`${lat.toFixed(4)},${lon.toFixed(4)}`);
        setLocationDenied(false);
      }
    },
    [currentFilters, setBestMatchId, setIsLocating, setLocationDenied]
  );

  const requestLocation = useCallback(() => {
    // Initial geolocation path. Only runs if we don't already have a result.
    if (inFlight.current || bestMatchId) return;
    inFlight.current = true;
    setIsLocating(true);
    setLocationDenied(false);

    if (Platform.OS === 'web') {
      if (!navigator.geolocation) {
        setIsLocating(false);
        setLocationDenied(true);
        inFlight.current = false;
        return;
      }
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => void runWithCoords(coords.latitude, coords.longitude),
        () => {
          setIsLocating(false);
          setLocationDenied(true);
          inFlight.current = false;
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      );
    } else {
      void (async () => {
        try {
          const Location = await import('expo-location');
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status !== 'granted') {
            setIsLocating(false);
            setLocationDenied(true);
            inFlight.current = false;
            return;
          }
          const lastKnown = await Location.getLastKnownPositionAsync({
            maxAge: 5 * 60 * 1000,
            requiredAccuracy: 200,
          });
          const pos = lastKnown ?? await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Low,
          });
          void runWithCoords(pos.coords.latitude, pos.coords.longitude);
        } catch {
          setIsLocating(false);
          setLocationDenied(true);
          inFlight.current = false;
        }
      })();
    }
  }, [bestMatchId, runWithCoords, setIsLocating, setLocationDenied]);

  // Filter-driven refresh path — bypasses the bestMatchId guard and
  // reuses the cached coords from the initial geolocation.
  const refreshWithFilters = useCallback(async () => {
    // Priority: use the search anchor (destination search) over physical GPS location.
    const coords = searchAnchor ? { lat: searchAnchor.lat, lon: searchAnchor.lon } : (userLocation ? { lat: userLocation.latitude, lon: userLocation.longitude } : null);
    if (!coords) return;
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsRefreshingRec(true);
    try {
      const ids = await fetchRecommendation(coords.lat, coords.lon, currentFilters(), ctrl.signal);
      if (ctrl.signal.aborted) return;

      if (ids.length > 0) {
        setBestMatchId(ids[0]);
        // Slice to top 25 for faster frontend processing
        const topIds = ids.slice(0, 25);
        setRecommendedOrder(topIds);
        setLastSuccessAnchor(`${coords.lat.toFixed(4)},${coords.lon.toFixed(4)}`);
      } else {
        setBestMatchId(null);
        setRecommendedOrder([]);
        setLastSuccessAnchor(null);
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setIsRefreshingRec(false);
    }
  }, [currentFilters, setBestMatchId, searchAnchor, userLocation, setRecommendedOrder]);

  // Kick off automatically once carparks are loaded
  useEffect(() => {
    if (carparks.length === 0 || bestMatchId) return;
    requestLocation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carparks.length]);

  // Debounced refetch on filter changes (skipped on first mount — no coords yet)
  useEffect(() => {
    if (!userLocation && !searchAnchor) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void refreshWithFilters();
    }, FILTER_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [availability, radiusKm, type, lotType, nightParkingOnly, freeParkingOnly, priceWeight, proximityWeight, typeWeight, refreshWithFilters, searchAnchor]);

  // Abort any in-flight request on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // Native: re-check when returning from Settings
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active' && !bestMatchId && !isLocating) requestLocation();
    });
    return () => sub.remove();
  }, [bestMatchId, isLocating, requestLocation]);

  // Web: listen for permission change without reload
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!navigator.permissions) return;
    let perm: PermissionStatus | null = null;
    navigator.permissions.query({ name: 'geolocation' as PermissionName }).then((s) => {
      perm = s;
      s.onchange = () => {
        if (s.state === 'granted' && !bestMatchId && !isLocating) requestLocation();
      };
    });
    return () => { if (perm) perm.onchange = null; };
  }, [bestMatchId, isLocating, requestLocation]);

  return { requestLocation, isRefreshingRec, lastSuccessAnchor };
}
