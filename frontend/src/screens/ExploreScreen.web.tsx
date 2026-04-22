import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fetchCarparks, fetchCarparksMock, fetchRecommendationByPostal, fetchStatus, getCachedCarparks, searchAmenities } from '@/src/api/client';
import type { Carpark, AvailabilityStatus } from '@/src/api/types';
import { FilterChips } from '@/src/components/FilterChips';
import { useCarparksStore } from '@/src/store/useCarparksStore';
import { useRecommendation } from '@/src/hooks/useRecommendation';
import { NearbyAmenities } from '@/src/components/NearbyAmenities';
import { CarparkDetailSheet } from './CarparkDetailSheet';

type Coordinate = {
  latitude: number;
  longitude: number;
};

const SIDEBAR_WIDTH = 340; // Slightly wider for premium feel

function getMarkerColor(status: AvailabilityStatus) {
  if (status === 'Available') return '#16a34a';
  if (status === 'Limited') return '#f59e0b';
  return '#dc2626';
}

export default function ExploreScreenWeb() {
  const {
    filters,
    carparks: storeCarparks,
    bestMatchId,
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
    setBestMatchId,
    recommendedOrder,
    setRecommendedOrder,
    searchAnchor,
    setSearchAnchor,
    userLocation,
    setUserLocation,
  } = useCarparksStore();

  const [selectedCarparkId, setSelectedCarparkId] = useState('');
  const [isLoadingCarparks, setIsLoadingCarparks] = useState(() => storeCarparks.length === 0);
  const [carparkFeedStatus, setCarparkFeedStatus] = useState('');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('');
  const [recentFailureCount, setRecentFailureCount] = useState(0);
  const [isLocatingUser, setIsLocatingUser] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const [showDetailSheet, setShowDetailSheet] = useState(false);
  const [temporaryLocation, setTemporaryLocation] = useState<Coordinate | null>(null);
  const [mapFocus, setMapFocus] = useState<'carpark' | 'user'>('carpark');
  const [postalCode, setPostalCode] = useState('');
  const [isLocatingPostal, setIsLocatingPostal] = useState(false);
  const [postalStatus, setPostalStatus] = useState('');
  const [hasUserFocused, setHasUserFocused] = useState(false);
  const [userAddress, setUserAddress] = useState<string | null>(null);

  // Stable map coordinates to avoid jumping to MacRitchie defaults
  const [stableMapCoords, setStableMapCoords] = useState<Coordinate>({ latitude: 1.3240, longitude: 103.9301 });

  // Recommendation states
  const [isLocatingRec, setIsLocatingRec] = useState(false);
  const [locationDeniedRec, setLocationDeniedRec] = useState(false);

  // Shared hook for recommendations
  const { requestLocation, isRefreshingRec, lastSuccessAnchor } = useRecommendation(isLocatingRec, setIsLocatingRec, setLocationDeniedRec);

  // Filtered and sorted carparks
  const filteredCarparks = useMemo(() => {
    const normalizedQuery = filters.query.trim().toLowerCase();
    const hasAnchor = Boolean(searchAnchor && normalizedQuery !== "");

    const maxPerHour = filters.priceMode === "under1" ? 1 : filters.priceMode === "under2" ? 2 : filters.priceMode === "under5" ? 5 : undefined;

    const list = storeCarparks
      .filter((carpark) => {
        if (hasAnchor) return true;
        return (
          normalizedQuery.length === 0 ||
          carpark.address.toLowerCase().includes(normalizedQuery) ||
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
      return [...list].sort((a, b) => (a.estimated_total_cost ?? Infinity) - (b.estimated_total_cost ?? Infinity));
    }

    const rank = new Map(recommendedOrder.map((id, i) => [id, i]));
    return [...list].sort((a, b) => {
      const ra = rank.get(a.carpark_id) ?? Number.POSITIVE_INFINITY;
      const rb = rank.get(b.carpark_id) ?? Number.POSITIVE_INFINITY;
      if (ra !== rb) return ra - rb;
      return (b.recommendation_score ?? 0) - (a.recommendation_score ?? 0);
    });
  }, [storeCarparks, filters.availability, filters.query, filters.shadedOnly, filters.type, filters.nightParkingOnly, filters.priceMode, recommendedOrder, searchAnchor]);

  // Determine if the current list data matches the intended search target
  const isListStale = useMemo(() => {
    if (!searchAnchor) return false;
    const currentKey = `${searchAnchor.lat.toFixed(4)},${searchAnchor.lon.toFixed(4)}`;
    return lastSuccessAnchor !== currentKey;
  }, [searchAnchor, lastSuccessAnchor]);

  const selectedCarpark = filteredCarparks.find((c) => c.carpark_id === selectedCarparkId) ?? filteredCarparks[0] ?? null;

  const isSearching = filters.query.trim().length > 0;
  const isDestinationSearch = Boolean(searchAnchor && isSearching);
  const bestMatchCarpark = isSearching
    ? filteredCarparks[0]
    : bestMatchId
      ? (storeCarparks.find((c) => c.carpark_id === bestMatchId) ?? filteredCarparks[0])
      : filteredCarparks[0];

  // Fetch carpark data on mount — stale-while-revalidate
  useEffect(() => {
    const useMock = process.env.EXPO_PUBLIC_USE_MOCK_API === '1';
    const fetchFn = useMock ? fetchCarparksMock : fetchCarparks;
    let isMounted = true;

    // If the store is already populated (e.g. from HomeScreen), skip the loader entirely.
    if (storeCarparks.length > 0) {
      setIsLoadingCarparks(false);
    } else if (!useMock) {
      // Paint cached data immediately, then revalidate in background.
      getCachedCarparks().then((cached) => {
        if (isMounted && cached && cached.length > 0) {
          setCarparks(cached);
          setIsLoadingCarparks(false);
        }
      });
    }

    fetchFn().then((data) => {
      if (!isMounted) return;
      if (data.length > 0) {
        setCarparks(data);
        setCarparkFeedStatus('');
      }
      setIsLoadingCarparks(false);
    });

    fetchStatus().then((status) => {
      if (!isMounted || !status) return;
      if (status.last_collection_time) {
        const t = new Date(status.last_collection_time);
        setLastUpdatedLabel(t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      }
    });

    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setCarparks]);

  // Synchronize search anchor with query
  useEffect(() => {
    const q = filters.query.trim();
    if (q.length < 2) {
      if (searchAnchor) setSearchAnchor(null);
      return;
    }
    const timeout = setTimeout(async () => {
      try {
        const results = await searchAmenities(q);
        if (results.length > 0) {
          const best = results[0];
          const queryLower = q.toLowerCase();
          if (best.name.toLowerCase().includes(queryLower) || queryLower.includes(best.name.toLowerCase())) {
            setSearchAnchor({ lat: best.latitude, lon: best.longitude, name: best.name });
            return;
          }
        }
        setSearchAnchor(null);
      } catch { setSearchAnchor(null); }
    }, 200); // Snappy 200ms debounce
    return () => clearTimeout(timeout);
  }, [filters.query, setSearchAnchor]);

  const selectCarpark = (carparkId: string) => {
    setSelectedCarparkId(carparkId);
    setMapFocus('carpark');
    setTemporaryLocation(null);
  };

  // Trigger search actions: Reset selection and lock focus to landmark
  // but do NOT auto-open the detail sheet. The sheet only opens when
  // the user explicitly taps a carpark card.
  useEffect(() => {
    if (bestMatchId && !selectedCarparkId) {
      selectCarpark(bestMatchId);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bestMatchId]);

  const locateByPostal = async () => {
    if (!postalCode || postalCode.length !== 6 || !/^\d{6}$/.test(postalCode)) {
      setPostalStatus('Please enter a valid 6-digit postal code.');
      return;
    }
    setIsLocatingPostal(true);
    setPostalStatus('');
    try {
      const ids = await fetchRecommendationByPostal(postalCode, {
        lotType: filters.lotType,
        nightParkingOnly: filters.nightParkingOnly,
        freeParkingOnly: filters.freeParkingOnly,
        radiusKm: filters.radiusKm,
        availability: filters.availability,
        type: filters.type,
        priceWeight: filters.priceWeight,
        proximityWeight: filters.proximityWeight,
        typeWeight: filters.typeWeight,
      });
      if (ids.length > 0) {
        setRecommendedOrder(ids);
        setBestMatchId(ids[0]);
        selectCarpark(ids[0]);
        setPostalStatus(`Found ${ids.length} carparks near postal code ${postalCode}.`);
      } else {
        setPostalStatus('No carparks found near this postal code.');
      }
    } catch (err) {
      console.warn('Postal recommendation failed:', err);
      setPostalStatus('Failed to find carparks for this postal code.');
    } finally {
      setIsLocatingPostal(false);
    }
  };

  // Trigger search actions: Reset selection and lock focus to landmark
  useEffect(() => {
    if (searchAnchor) {
      setSelectedCarparkId('');
      setMapFocus('carpark');
      setHasUserFocused(false);
    }
  }, [searchAnchor]);

  // Sync best match when it arrives
  useEffect(() => {
    if (bestMatchId && (!selectedCarparkId || isSearching)) {
      setSelectedCarparkId(bestMatchId);
      // Only auto-jump focus the map to the carpark if we are actively searching for a destination.
      // For GPS resets (Use My Location), we want to keep the map focused on the user's pin.
      if (isSearching) {
        setMapFocus('carpark');
      }
    }
  }, [bestMatchId, isSearching]);

  // Reset to User Location only when search is fully cleared
  useEffect(() => {
    if (filters.query.trim().length === 0) {
      setHasUserFocused(false);
      setMapFocus('user');
      setSearchAnchor(null);
      setSelectedCarparkId(''); // Clear selection on search reset
      // Re-fetch recommendations for current GPS spot to clear search results immediately
      if (userLocation) {
        setRecommendedOrder([]); // Clear old search order immediately for snappier feel
      }
    }
  }, [filters.query, setSearchAnchor, userLocation, setRecommendedOrder]);

  // Automatic reverse-geocoding when store location updates
  useEffect(() => {
    if (userLocation && !userAddress) {
      const { latitude: lat, longitude: lon } = userLocation;
      fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`)
        .then(r => r.json())
        .then(data => {
          if (data && data.display_name) {
            const parts = data.display_name.split(',');
            setUserAddress(parts[0].toUpperCase() + (parts[1] ? `, ${parts[1].toUpperCase()}` : ''));
          } else {
            setUserAddress('YOUR LOCATION');
          }
        })
        .catch(() => setUserAddress('YOUR LOCATION'));
    }
  }, [userLocation, userAddress]);
  const focusCarpark = (carparkId: string) => {
    if (carparkId === selectedCarparkId) {
      setShowDetailSheet(true);
    } else {
      setSelectedCarparkId(carparkId);
      setMapFocus('carpark');
      setTemporaryLocation(null);
      setHasUserFocused(true);
    }
  };

  const locateUser = () => {
    if (!navigator.geolocation) return;
    setIsLocatingUser(true);
    setQuery(''); // Clear search query immediately for instant feedback
    setSearchAnchor(null); // Clear search anchor immediately
    setSelectedCarparkId(''); // Reset selection when finding user
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const lat = coords.latitude;
      const lon = coords.longitude;
      setUserLocation({ latitude: lat, longitude: lon });
      setMapFocus('user');

      // Fetch address via Nominatim (Free reverse geocoding)
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`);
        const data = await res.json();
        if (data && data.display_name) {
          // Format the address to be concise and uppercase for a premium feel
          const parts = data.display_name.split(',');
          setUserAddress(parts[0].toUpperCase() + (parts[1] ? `, ${parts[1].toUpperCase()}` : ''));
        } else {
          setUserAddress('YOUR LOCATION');
        }
      } catch (err) {
        setUserAddress('YOUR LOCATION');
      }

      setIsLocatingUser(false);
      setTemporaryLocation(null);
      setHasUserFocused(false);
    }, () => {
      setIsLocatingUser(false);
      setUserAddress(null);
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  };

  // Smooth map focus with coordinate throttling & Search-Lock
  useEffect(() => {
    let next: Coordinate | null = null;

    // PRIORITY 1: Temporary location (manually clicked amenity)
    if (temporaryLocation) {
      next = temporaryLocation;
    }
    // PRIORITY 2: User Location focus (Requested via button)
    else if (mapFocus === 'user' && userLocation) {
      next = userLocation;
    }
    // PRIORITY 3: Manually selected carpark (Explicit list click)
    else if (hasUserFocused && selectedCarpark) {
      next = { latitude: selectedCarpark.latitude, longitude: selectedCarpark.longitude };
    }
    // PRIORITY 4: Search Anchor (Area focus during typing/idle)
    else if (searchAnchor) {
      next = { latitude: searchAnchor.lat, longitude: searchAnchor.lon };
    }
    // PRIORITY 5: Fallback to whatever is selected/first
    else if (selectedCarpark) {
      next = { latitude: selectedCarpark.latitude, longitude: selectedCarpark.longitude };
    }

    if (!next) return;

    // Drastic Move Check (~100m) to allow snappy "Jumps"
    const isMajorJump = Math.abs(next.latitude - stableMapCoords.latitude) > 0.001 ||
      Math.abs(next.longitude - stableMapCoords.longitude) > 0.001;

    // Small Move Check (~30m) to throttle iframe reloads during local browsing
    const isNoticeableMove = Math.abs(next.latitude - stableMapCoords.latitude) > 0.0003 ||
      Math.abs(next.longitude - stableMapCoords.longitude) > 0.0003;

    // Trigger update if:
    // 1. It's a major jump (Snappy area switch)
    // 2. It's an amenity click (Temporary location)
    // 3. It's a manual carpark selection (selectedCarparkId is set)
    // 4. We are NOT searching (Free browsing)
    if (isMajorJump || !!temporaryLocation || (selectedCarpark && isNoticeableMove) || (!isSearching && isNoticeableMove)) {
      setStableMapCoords(next);
    }
  }, [selectedCarpark, userLocation, temporaryLocation, mapFocus, stableMapCoords, searchAnchor, isSearching]);

  const mapEmbedUrl = `https://www.google.com/maps?q=${stableMapCoords.latitude},${stableMapCoords.longitude}&z=15&output=embed`;

  const renderCarparkCard = (item: Carpark, isBest = false) => {
    const isSelected = item.carpark_id === selectedCarparkId;
    const statusColor = getMarkerColor(item.availability_status);
    const hourlyCost = item.estimated_total_cost ? (item.estimated_total_cost / 2).toFixed(2) : null;
    const covering = item.is_shaded ? 'Covered' : 'Open-air';

    return (
      <Pressable
        onPress={() => focusCarpark(item.carpark_id)}
        style={[
          styles.carparkCard,
          isBest && styles.bestMatchCard,
          isSelected && !isBest && styles.carparkCardSelected,
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleGroup}>
            {isBest && <Text style={styles.bestMatchBadge}>✨ BEST MATCH</Text>}
            <Text style={[styles.addressText, isBest && styles.bestMatchTitle]} numberOfLines={2}>
              {item.address}
            </Text>
          </View>
          <View style={styles.cardHeaderRight}>
            <View style={[styles.statusBadge, { backgroundColor: statusColor + '18' }]}>
              <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                {item.availability_status}
              </Text>
            </View>
            {isSelected && <Text style={styles.detailChevron}>→</Text>}
          </View>
        </View>

        <View style={styles.cardMetadataRow}>
          <Text style={styles.metaText}>
            {item.current_availability}/{item.total_lots} lots · {item.carpark_type} · {covering}
          </Text>
        </View>

        {hourlyCost && (
          <Text style={styles.costText}>
            Est. cost/hr: ${hourlyCost}
          </Text>
        )}

        {isSelected && (
          <View style={styles.selectedHintRow}>
            <Text style={styles.selectedHintText}>Tap for more details</Text>
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* ── Map Surface ── */}
        <View style={styles.mapSurface}>
          <iframe title="Map" src={mapEmbedUrl} style={{ border: 0, width: '100%', height: '100%' }} />
        </View>

        {/* ── Map Controls Overlay ── */}
        <View style={styles.mapTopOverlay}>
          <View style={styles.mapInfoCard}>
            <Text style={styles.mapInfoTitle}>Map Focus</Text>
            <Text style={styles.mapInfoSubtitle} numberOfLines={2}>
              {mapFocus === 'user' && userLocation
                ? (userAddress || 'Your Location')
                : selectedCarpark?.address || 'Select a carpark'}
            </Text>
            <View style={styles.locationControls}>
              <TextInput
                value={postalCode}
                onChangeText={setPostalCode}
                placeholder="Enter postal code (e.g. 123456)"
                placeholderTextColor="#64748b"
                keyboardType="numeric"
                maxLength={6}
                style={styles.postalInput}
              />
              <Pressable
                onPress={locateByPostal}
                disabled={isLocatingPostal}
                style={[styles.postalButton, isLocatingPostal && styles.locationButtonDisabled]}>
                <Text style={styles.locationButtonText}>{isLocatingPostal ? 'Finding...' : 'Find by Postal'}</Text>
              </Pressable>
            </View>
            {postalStatus ? <Text style={styles.locationStatusText}>{postalStatus}</Text> : null}
          </View>
        </View>

        {/* ── Floating Use My Location (bottom of map) ── */}
        <View style={styles.mapBottomOverlay} pointerEvents="box-none">
          <Pressable
            onPress={locateUser}
            disabled={isLocatingUser}
            style={[styles.floatingLocateBtn, isLocatingUser && styles.locationButtonDisabled]}>
            <Text style={styles.locationButtonText}>
              {isLocatingUser ? 'Locating…' : '📍 Use My Location'}
            </Text>
          </Pressable>
          {locationStatus ? (
            <View style={styles.locationStatusPill}>
              <Text style={styles.locationStatusText}>{locationStatus}</Text>
            </View>
          ) : null}
        </View>

        {/* ── Sidebar ── */}
        <View style={styles.sidebarShell}>
          <View style={styles.sidebarPanel}>
            <View style={styles.sidebarHeaderGroup}>
              <Text style={styles.sidebarTitle}>Carparks</Text>
            </View>

            <View style={styles.searchContainer}>
              <TextInput
                value={filters.query}
                onChangeText={setQuery}
                placeholder="Search area or landmark"
                placeholderTextColor="#94a3b8"
                style={styles.searchInput}
              />
            </View>

            <View style={styles.filterContainer}>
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
                themeVariant="light"
              />
            </View>
            {isRefreshingRec ? (
              <View style={styles.refreshPill}>
                <ActivityIndicator size="small" color="#0ea5e9" />
                <Text style={styles.refreshPillText}>Updating recommendations…</Text>
              </View>
            ) : null}
            {carparkFeedStatus ? <Text style={[styles.feedStatusText, styles.feedStatusError]}>{carparkFeedStatus}</Text> : null}
            {recentFailureCount > 0 ? (
              <View style={styles.feedWarningBanner}>
                <Text style={styles.feedWarningIcon}>⚠</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.feedWarningTitle}>Feed unstable</Text>
                  <Text style={styles.feedWarningBody}>
                    {recentFailureCount} recent failure{recentFailureCount === 1 ? '' : 's'}. Data may be stale.
                  </Text>
                </View>
                <Pressable
                  onPress={() => setRecentFailureCount(0)}
                  hitSlop={8}
                  style={styles.feedWarningDismiss}>
                  <Text style={styles.feedWarningDismissText}>✕</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.listWrapper}>
              <FlatList
                data={filteredCarparks}
                keyExtractor={(item) => item.carpark_id}
                initialNumToRender={10}
                windowSize={5}
                removeClippedSubviews={true}
                style={{ flex: 1 }}
                contentContainerStyle={styles.listContent}
                ListHeaderComponent={
                  <View style={styles.listHeader}>
                    {lastUpdatedLabel ? (
                      <Text style={styles.lastUpdatedLabel}>Last collected: {lastUpdatedLabel}</Text>
                    ) : null}

                    {locationDeniedRec && !bestMatchCarpark ? (
                      <Pressable onPress={requestLocation} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
                        <View style={[styles.carparkCard, styles.bestMatchCard]}>
                          <Text style={styles.bestMatchBadge}>📍 BEST MATCH</Text>
                          <Text style={styles.bestMatchTitle}>Allow location access</Text>
                          <Text style={styles.metaText}>Enable location for a personalised recommendation</Text>
                        </View>
                      </Pressable>
                    ) : null}

                    {bestMatchCarpark && renderCarparkCard(bestMatchCarpark, true)}

                    {/* Hide amenities during sync lock to prevent seeing stale data (e.g. AMK while in Jurong) */}
                    {(selectedCarpark || bestMatchCarpark) && !isRefreshingRec && !isListStale && !isLocatingUser && (
                      <NearbyAmenities
                        carparkId={selectedCarpark?.carpark_id || bestMatchCarpark?.carpark_id || ""}
                        onAmenityClick={(lat, lng) => {
                          setTemporaryLocation({ latitude: lat, longitude: lng });
                          setHasUserFocused(true);
                        }}
                      />
                    )}
                  </View>
                }
                renderItem={({ item }) => {
                  if (item.carpark_id === bestMatchCarpark?.carpark_id) return null;
                  return renderCarparkCard(item);
                }}
                ListEmptyComponent={
                  <View style={styles.emptyStateContainer}>
                    <Text style={styles.emptyStateText}>
                      {isRefreshingRec ? 'Tuning recommendations...' : 'No carparks match your search criteria.'}
                    </Text>
                  </View>
                }
              />

              {/* Sync Lock: Overlay stays up if fetching, locating user, or if data is stale */}
              {(isLoadingCarparks || isRefreshingRec || (isSearching && isListStale) || isLocatingUser) && (
                <View style={styles.listLoadingOverlay}>
                  <ActivityIndicator size="large" color="#0ea5e9" />
                  <Text style={styles.loadingOverlayText}>Finding the best parking nearby...</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>
      <CarparkDetailSheet
        item={selectedCarpark}
        visible={showDetailSheet}
        onClose={() => setShowDetailSheet(false)}
        onAmenityClick={(lat, lng) => {
          setTemporaryLocation({ latitude: lat, longitude: lng });
          setHasUserFocused(true);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#ffffff' },
  container: { flex: 1 },
  mapSurface: { position: 'absolute', top: 0, right: 0, bottom: 0, left: SIDEBAR_WIDTH },
  mapTopOverlay: { position: 'absolute', top: 20, right: 20, width: 280, zIndex: 10 },
  mapInfoCard: {
    borderRadius: 16, padding: 16,
    backgroundColor: 'white',
    borderWidth: 1, borderColor: '#e2e8f0',
  },
  mapInfoTitle: { fontSize: 12, fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', letterSpacing: 0.6 },
  mapInfoSubtitle: { marginTop: 4, fontSize: 13, color: '#334155' },
  locationControls: { marginTop: 10, gap: 8 },
  postalInput: {
    borderRadius: 10, borderWidth: 1, borderColor: '#bfdbfe',
    backgroundColor: '#ffffff', paddingHorizontal: 12, paddingVertical: 10,
    color: '#0f172a', fontSize: 14,
  },
  postalButton: { borderRadius: 10, paddingVertical: 10, alignItems: 'center', backgroundColor: '#059669' },
  locationButton: { borderRadius: 10, paddingVertical: 10, alignItems: 'center', backgroundColor: '#0ea5e9' },
  locationButtonDisabled: { backgroundColor: '#7dd3fc' },
  locationButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  locationStatusText: { marginTop: 8, fontSize: 12, color: '#334155' },
  sidebarShell: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SIDEBAR_WIDTH, zIndex: 4 },
  sidebarPanel: {
    flex: 1, width: SIDEBAR_WIDTH,
    backgroundColor: 'rgba(248, 250, 252, 0.96)',
    borderRightWidth: 1, borderRightColor: '#bfdbfe',
    paddingHorizontal: 12, paddingTop: 20,
  },
  sidebarHeaderGroup: { paddingHorizontal: 20, marginBottom: 16 },
  sidebarTitle: { fontSize: 24, fontWeight: '800', color: '#0f172a', letterSpacing: -0.5 },

  searchContainer: { paddingHorizontal: 16, marginBottom: 12 },
  searchInput: {
    borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0',
    backgroundColor: '#ffffff', padding: 12, fontSize: 15, color: '#0f172a',
  },
  filterContainer: { marginBottom: 8, marginHorizontal: -4 },

  listWrapper: { flex: 1, position: 'relative' },
  listLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    backdropFilter: 'blur(4px)', // Web specific blur
  },
  loadingOverlayText: {
    marginTop: 12,
    fontSize: 12,
    fontWeight: '600',
    color: '#0ea5e9',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },

  listContent: { padding: 16 },
  listHeader: { marginBottom: 12 },
  lastUpdatedLabel: { fontSize: 11, color: '#94a3b8', marginBottom: 12, fontWeight: '400' },

  carparkCard: {
    borderRadius: 12, backgroundColor: '#ffffff',
    borderWidth: 1, borderColor: '#e2e8f0',
    padding: 16, marginBottom: 16,
  },
  carparkCardSelected: {
    borderColor: '#0ea5e9',
    backgroundColor: '#f0f9ff',
  },
  bestMatchCard: {
    backgroundColor: '#f0f9ff',
    borderWidth: 1.5, borderColor: '#38bdf8',
    marginBottom: 20,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  cardTitleGroup: { flex: 1 },
  bestMatchBadge: { fontSize: 10, fontWeight: '700', color: '#0ea5e9', letterSpacing: 0.5, marginBottom: 4 },
  bestMatchTitle: { fontSize: 15, fontWeight: '700' },
  addressText: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  cardHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailChevron: { fontSize: 18, fontWeight: '300', color: '#0ea5e9' },

  selectedHintRow: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e0f2fe' },
  selectedHintText: { fontSize: 11, fontWeight: '500', color: '#0ea5e9', textTransform: 'uppercase', letterSpacing: 0.5 },
  statusBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },

  cardMetadataRow: { marginTop: 4 },
  metaText: { fontSize: 12, color: '#64748b', fontWeight: '400', lineHeight: 18 },

  costText: { fontSize: 12, color: '#64748b', marginTop: 8, fontWeight: '400' },

  emptyStateContainer: { marginTop: 60, alignItems: 'center', padding: 24 },
  emptyStateText: { textAlign: 'center', color: '#64748b', fontSize: 14, lineHeight: 22 },

  mapBottomOverlay: {
    position: 'absolute',
    bottom: 18,
    left: SIDEBAR_WIDTH + 18,
    zIndex: 3,
    alignItems: 'flex-start',
    gap: 8,
  },
  floatingLocateBtn: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#0ea5e9',
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  locationStatusPill: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    maxWidth: 340,
  },

  refreshPill: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#e0f2fe',
    gap: 6,
  },
  refreshPillText: { fontSize: 11, color: '#0369a1', fontWeight: '600' },
  feedStatusText: { marginTop: 8, fontSize: 12, color: '#0f766e' },
  feedStatusError: { color: '#b91c1c' },

  feedWarningBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#fcd34d',
  },
  feedWarningIcon: { fontSize: 14, color: '#b45309' },
  feedWarningTitle: { fontSize: 12, fontWeight: '800', color: '#92400e' },
  feedWarningBody: { fontSize: 11, color: '#92400e' },
  feedWarningDismiss: {
    width: 22, height: 22, alignItems: 'center', justifyContent: 'center',
    borderRadius: 999, backgroundColor: 'rgba(146,64,14,0.1)',
  },
  feedWarningDismissText: { fontSize: 11, color: '#92400e', fontWeight: '800' },
});
