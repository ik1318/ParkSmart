import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, Text, View } from "react-native";
import { fetchCarparks, fetchCarparksMock, getCachedCarparks, searchAmenities } from "../api/client";
import type { Carpark } from "../api/types";
import { BestMatchBanner } from "../components/BestMatchBanner";
import { ActiveSessionBar } from "../components/ActiveSessionBar";
import { CarparkCard } from "../components/CarparkCard";
import { FilterChips } from "../components/FilterChips";
import { SearchBar } from "../components/SearchBar";
import { useCarparksStore } from "../store/useCarparksStore";
import { useParkingSessionStore } from "../store/useParkingSessionStore";
import { useRecommendation } from "../hooks/useRecommendation";
import { CarparkDetailSheet } from "./CarparkDetailSheet";
import { SessionHistoryScreen } from "./SessionHistoryScreen";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

export function HomeScreen() {
  const colorScheme = useColorScheme() ?? 'light';
  const themeColors = Colors[colorScheme];
  const {
    filters,
    carparks,
    bestMatchId,
    recommendedOrder,
    setQuery,
    setAvailability,
    setShadedOnly,
    setType,
    setLotType,
    setNightParkingOnly,
    setFreeParkingOnly,
    setRadiusKm,
    setPriceMode,
    setPriceWeight,
    setProximityWeight,
    setTypeWeight,
    setCarparks,
    searchAnchor,
    setSearchAnchor,
  } = useCarparksStore();

  const activeSession = useParkingSessionStore((s) => s.activeSession);

  const [loading, setLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationDenied, setLocationDenied] = useState(false);
  const [selectedCarpark, setSelectedCarpark] = useState<Carpark | undefined>(undefined);
  const [showHistory, setShowHistory] = useState(false);

  // Shared recommendation hook — handles location permission, API call,
  // AppState re-check (native) and permissions change listener (web).
  const { requestLocation } = useRecommendation(isLocating, setIsLocating, setLocationDenied);

  // ── Fetch carpark metadata + live availability ─────────────────────────────
  useEffect(() => {
    const useMock = process.env.EXPO_PUBLIC_USE_MOCK_API === "1";
    const fetchFn = useMock ? fetchCarparksMock : fetchCarparks;

    let cancelled = false;
    setLoading(true);

    // Stale-while-revalidate: paint cached list instantly, then refresh.
    if (!useMock) {
      getCachedCarparks().then((cached) => {
        if (!cancelled && cached && cached.length > 0) {
          setCarparks(cached);
          setLoading(false);
        }
      });
    }

    fetchFn()
      .then((data) => { if (!cancelled) setCarparks(data); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [setCarparks]);

  // ── Filter + sort — backend best match pinned to top ──────────────────────
  const filtered = useMemo(() => {
    const normalizedQuery = filters.query.trim().toLowerCase();
    const hasAnchor = Boolean(searchAnchor && normalizedQuery !== "");

    const maxPerHour: number | undefined =
      filters.priceMode === "under1" ? 1
      : filters.priceMode === "under2" ? 2
      : filters.priceMode === "under5" ? 5
      : undefined;

    const list = carparks
      .filter((carpark) => {
        if (hasAnchor) return true;
        return (
          normalizedQuery.length === 0 ||
          carpark.address.toLowerCase().includes(normalizedQuery) ||
          carpark.postal_code.includes(normalizedQuery) ||
          carpark.carpark_id.toLowerCase().includes(normalizedQuery)
        );
      })
      .filter((c) => !filters.availability || c.availability_status === filters.availability)
      .filter((c) => !filters.shadedOnly || c.is_shaded)
      .filter((c) => !filters.type || c.carpark_type === filters.type)
      .filter((c) => !filters.nightParkingOnly || c.night_parking === true)
      .filter((c) => {
        if (maxPerHour === undefined) return true;
        if (c.estimated_total_cost == null) return false;
        return c.estimated_total_cost / 2 <= maxPerHour;
      });

    if (filters.priceMode === "cheapest") {
      return [...list].sort((a, b) => {
        const ca = a.estimated_total_cost ?? Number.POSITIVE_INFINITY;
        const cb = b.estimated_total_cost ?? Number.POSITIVE_INFINITY;
        return ca - cb;
      });
    }

    return [...list].sort((a, b) => {
      // 1. If we have an explicit rank from the backend recommendation engine, follow it.
      if (recommendedOrder.length > 0) {
        const ra = recommendedOrder.indexOf(a.carpark_id);
        const rb = recommendedOrder.indexOf(b.carpark_id);
        const ia = ra === -1 ? Number.POSITIVE_INFINITY : ra;
        const ib = rb === -1 ? Number.POSITIVE_INFINITY : rb;
        if (ia !== ib) return ia - ib;
      }

      // 2. Fall back to bestMatchId (explicit GPS-based pinning)
      if (bestMatchId) {
        if (a.carpark_id === bestMatchId) return -1;
        if (b.carpark_id === bestMatchId) return 1;
      }

      // 3. Finally, fall back to global recommendation_score
      return (b.recommendation_score ?? 0) - (a.recommendation_score ?? 0);
    });
  }, [carparks, filters.availability, filters.query, filters.shadedOnly, filters.type, filters.nightParkingOnly, filters.priceMode, bestMatchId, recommendedOrder, searchAnchor]);

  // When the user is actively searching, show the best-scored carpark
  // from the filtered results, not the GPS-based global best match
  // (which may not even appear in the filtered list).
  //
  // Fallback chain for the banner carpark:
  //   1. If searching → top of filtered (already sorted by score).
  //   2. If a GPS-based bestMatchId exists → that carpark, when present in filtered.
  //   3. Else (guest denied geoloc, empty backend result, etc.) → top of filtered
  //      by recommendation_score. Guarantees guests always see a banner so long
  //      as there's at least one carpark on screen.
  const isSearching = filters.query.trim().length > 0;
  const isDestinationSearch = Boolean(searchAnchor && isSearching);

  const bannerCarpark = isSearching
    ? filtered[0]
    : bestMatchId
      ? (filtered.find((c) => c.carpark_id === bestMatchId) ?? filtered[0])
      : filtered[0];

  // ── Destination Search Lookup ──────────────────────────────────────────────
  useEffect(() => {
    const q = filters.query.trim();
    if (q.length < 2) {
      setSearchAnchor(null);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        const results = await searchAmenities(q);
        if (results.length > 0) {
          const best = results[0];
          const queryLower = q.toLowerCase();
          const nameLower = best.name.toLowerCase();
          if (nameLower.includes(queryLower) || queryLower.includes(nameLower)) {
            setSearchAnchor({
              lat: best.latitude,
              lon: best.longitude,
              name: best.name,
            });
            return;
          }
        }
        setSearchAnchor(null);
      } catch {
        setSearchAnchor(null);
      }
    }, 400);

    return () => clearTimeout(timeout);
  }, [filters.query, setSearchAnchor]);

  return (
    <View style={{ flex: 1, backgroundColor: themeColors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <SearchBar value={filters.query} onChange={setQuery} />
        </View>
        <Pressable
          onPress={() => setShowHistory(true)}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 8,
            marginRight: 8,
          }}
        >
          <Text style={{ fontSize: 12, color: themeColors.tint, fontWeight: "600" }}>
            History
          </Text>
        </Pressable>
      </View>
      <FilterChips
        availability={filters.availability}
        shadedOnly={filters.shadedOnly}
        carparkType={filters.type}
        lotType={filters.lotType}
        nightParkingOnly={filters.nightParkingOnly}
        freeParkingOnly={filters.freeParkingOnly}
        radiusKm={filters.radiusKm}
        priceMode={filters.priceMode}
        priceWeight={filters.priceWeight}
        proximityWeight={filters.proximityWeight}
        typeWeight={filters.typeWeight}
        onChangeAvailability={setAvailability}
        onToggleShadedOnly={() => setShadedOnly(!filters.shadedOnly)}
        onChangeType={setType}
        onChangeLotType={setLotType}
        onToggleNightParking={() => setNightParkingOnly(!filters.nightParkingOnly)}
        onToggleFreeParking={() => setFreeParkingOnly(!filters.freeParkingOnly)}
        onChangeRadius={setRadiusKm}
        onChangePriceMode={setPriceMode}
        onChangePriceWeight={setPriceWeight}
        onChangeProximityWeight={setProximityWeight}
        onChangeTypeWeight={setTypeWeight}
      />
      <BestMatchBanner
        best={bannerCarpark}
        onPress={() => bannerCarpark && setSelectedCarpark(bannerCarpark)}
        isLocating={isLocating}
        // Only show the "Allow location" card when we truly have no carpark
        // to surface — if we have a client-side fallback, show that instead.
        locationDenied={locationDenied && !bestMatchId && !bannerCarpark}
        onRetryLocation={requestLocation}
      />
      {loading && (
        <Text style={{ paddingHorizontal: 12, color: themeColors.text }}>
          Loading...
        </Text>
      )}

      <FlatList<Carpark>
        data={filtered.filter((c) => c.carpark_id !== bannerCarpark?.carpark_id)}
        keyExtractor={(item) => item.carpark_id}
        renderItem={({ item }) => (
          <CarparkCard
            item={item}
            isBest={false}
            onPress={() => setSelectedCarpark(item)}
          />
        )}
        ListEmptyComponent={
          loading ? null : (
            <Text style={{ padding: 12, color: themeColors.text }}>
              No carparks match your search.
            </Text>
          )
        }
      />

      <CarparkDetailSheet
        item={selectedCarpark}
        visible={Boolean(selectedCarpark)}
        onClose={() => setSelectedCarpark(undefined)}
      />

      <ActiveSessionBar
        onPress={() => {
          if (activeSession) {
            const cp = carparks.find((c) => c.carpark_id === activeSession.carparkId);
            if (cp) setSelectedCarpark(cp);
          }
        }}
      />

      <Modal visible={showHistory} animationType="slide">
        <SessionHistoryScreen onClose={() => setShowHistory(false)} />
      </Modal>
    </View>
  );
}
