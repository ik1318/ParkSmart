import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  PanResponder,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fetchCarparks, fetchCarparksMock, fetchStatus, getCachedCarparks } from '@/src/api/client';
import type { Carpark, AvailabilityStatus } from '@/src/api/types';
import { FilterChips } from '@/src/components/FilterChips';
import { useCarparksStore } from '@/src/store/useCarparksStore';
import { useRecommendation } from '@/src/hooks/useRecommendation';
import { CarparkDetailSheet } from './CarparkDetailSheet';

type Region = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};

type MapRef = {
  animateToRegion: (region: Region, duration?: number) => void;
};

type Coordinate = {
  latitude: number;
  longitude: number;
};

const singaporeRegion: Region = {
  latitude: 1.3521,
  longitude: 103.8198,
  latitudeDelta: 0.24,
  longitudeDelta: 0.18,
};

const sheetCollapsedHeight = 86;
const sheetExpandedHeight = 292;
const sheetCollapsedOffset = sheetExpandedHeight - sheetCollapsedHeight;

function getMarkerColor(status: AvailabilityStatus) {
  if (status === 'Available') {
    return '#16a34a';
  }

  if (status === 'Limited') {
    return '#f59e0b';
  }

  return '#dc2626';
}

export default function ExploreScreen() {
  const nativeMaps =
    Platform.OS === 'web'
      ? null
      : (require('react-native-maps') as {
          default: React.ComponentType<any>;
          Marker: React.ComponentType<any>;
        });
  const MapViewComponent = nativeMaps?.default;
  const MarkerComponent = nativeMaps?.Marker;

  const mapRef = useRef<MapRef | null>(null);
  const sheetOffset = useRef(new Animated.Value(sheetCollapsedOffset)).current;
  const sheetOffsetRef = useRef(sheetCollapsedOffset);
  const sheetDragStartRef = useRef(sheetCollapsedOffset);
  const {
    filters,
    carparks,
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
    recommendedOrder,
  } = useCarparksStore();
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [selectedCarparkId, setSelectedCarparkId] = useState('');
  const [isLoadingCarparks, setIsLoadingCarparks] = useState(() => carparks.length === 0);
  const [carparkFeedStatus, setCarparkFeedStatus] = useState('');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('');
  const [recentFailureCount, setRecentFailureCount] = useState(0);
  const [userLocation, setUserLocation] = useState<Coordinate | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const [showDetailSheet, setShowDetailSheet] = useState(false);

  // Recommendation states (separate from map location button)
  const [isLocatingRec, setIsLocatingRec] = useState(false);
  const [locationDeniedRec, setLocationDeniedRec] = useState(false);
  const { requestLocation, isRefreshingRec } = useRecommendation(isLocatingRec, setIsLocatingRec, setLocationDeniedRec);

  const maxPerHour: number | undefined =
    filters.priceMode === "under1" ? 1
    : filters.priceMode === "under2" ? 2
    : filters.priceMode === "under5" ? 5
    : undefined;

  const baseFilteredCarparks = carparks
    .filter((carpark) => {
      const normalizedQuery = filters.query.trim().toLowerCase();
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
      // estimated_total_cost is $/2h → convert to $/hr
      return c.estimated_total_cost / 2 <= maxPerHour;
    });

  const filteredCarparks = useMemo(() => {
    let list = [...baseFilteredCarparks];

    if (filters.priceMode === "cheapest") {
      list.sort((a, b) => {
        const ca = a.estimated_total_cost ?? Number.POSITIVE_INFINITY;
        const cb = b.estimated_total_cost ?? Number.POSITIVE_INFINITY;
        return ca - cb;
      });
    } else {
      list.sort((a, b) => {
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
    }
    return list;
  }, [baseFilteredCarparks, filters.priceMode, recommendedOrder, bestMatchId]);
  // `freeParkingOnly` and `lotType` are enforced server-side (see useRecommendation).

  const selectedCarpark =
    filteredCarparks.find((carpark) => carpark.carpark_id === selectedCarparkId) ??
    filteredCarparks[0] ??
    null;

  // When the user is actively searching, derive best match from the
  // filtered results (highest recommendation_score) rather than the
  // GPS-based global bestMatchId, which may not be in the filtered list.
  const isSearching = filters.query.trim().length > 0;
  // Banner selection logic:
  // 1. If searching -> pick top of filtered (it's already sorted by rank/score)
  // 2. If not searching -> pick global bestMatchId if it exists in carparks
  // 3. Fallback -> top of filtered
  const bannerCarpark = isSearching
    ? filteredCarparks[0]
    : bestMatchId
      ? (carparks.find((c) => c.carpark_id === bestMatchId) ?? filteredCarparks[0])
      : filteredCarparks[0];

  const bestMatchCarpark = bannerCarpark;

  useEffect(() => {
    const useMockApi = process.env.EXPO_PUBLIC_USE_MOCK_API === '1';
    const fetchFn = useMockApi ? fetchCarparksMock : fetchCarparks;
    let isMounted = true;

    const syncCarparks = async (showLoading: boolean) => {
      if (showLoading && carparks.length === 0) setIsLoadingCarparks(true);
      const data = await fetchFn();
      if (!isMounted) return;
      if (data.length > 0) {
        setCarparks(data);
        setCarparkFeedStatus('');
      } else {
        setCarparkFeedStatus('Live carpark feed is unavailable. Retrying automatically...');
      }
      setIsLoadingCarparks(false);
    };

    // Stale-while-revalidate: paint cached data immediately.
    if (!useMockApi && carparks.length === 0) {
      getCachedCarparks().then((cached) => {
        if (isMounted && cached && cached.length > 0) {
          setCarparks(cached);
          setIsLoadingCarparks(false);
        }
      });
    }

    const syncStatus = async () => {
      if (useMockApi) return;
      const status = await fetchStatus();
      if (!isMounted || !status) return;
      const now = Date.now();
      const RECENT_WINDOW_MS = 30 * 60 * 1000;
      const HEALTHY_WINDOW_MS = 2 * 60 * 1000;
      const recentFailures = status.recent_failures.filter((f) => {
        const t = new Date(f.collection_time).getTime();
        return now - t <= RECENT_WINDOW_MS;
      });
      const lastAt = status.last_collection_time
        ? new Date(status.last_collection_time).getTime()
        : 0;
      const isCurrentlyHealthy = lastAt > 0 && now - lastAt <= HEALTHY_WINDOW_MS;
      setRecentFailureCount(isCurrentlyHealthy ? 0 : recentFailures.length);
      if (status.last_collection_time) {
        const t = new Date(status.last_collection_time);
        setLastUpdatedLabel(t.toLocaleTimeString());
      }
    };

    void syncCarparks(true);
    void syncStatus();
    const refreshId = setInterval(() => {
      void syncCarparks(false);
      void syncStatus();
    }, 60_000);
    return () => { isMounted = false; clearInterval(refreshId); };
  }, [setCarparks]);

  useEffect(() => {
    if (!selectedCarpark) {
      if (selectedCarparkId !== '') {
        setSelectedCarparkId('');
      }

      return;
    }

    if (selectedCarpark.carpark_id !== selectedCarparkId) {
      setSelectedCarparkId(selectedCarpark.carpark_id);
    }
  }, [selectedCarpark, selectedCarparkId]);

  // Focus map on best match when it arrives — select + recenter map,
  // but do NOT auto-open the detail sheet. The sheet only opens when
  // the user explicitly taps a carpark card.
  useEffect(() => {
    if (bestMatchCarpark && !selectedCarparkId) {
      setSelectedCarparkId(bestMatchCarpark.carpark_id);
      mapRef.current?.animateToRegion(
        {
          latitude: bestMatchCarpark.latitude,
          longitude: bestMatchCarpark.longitude,
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        },
        300
      );
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bestMatchId]);

  useEffect(() => {
    const listenerId = sheetOffset.addListener(({ value }) => {
      sheetOffsetRef.current = value;
    });
    return () => { sheetOffset.removeListener(listenerId); };
  }, [sheetOffset]);

  const animateSheetTo = (expanded: boolean) => {
    setIsSheetExpanded(expanded);

    Animated.spring(sheetOffset, {
      toValue: expanded ? 0 : sheetCollapsedOffset,
      useNativeDriver: true,
      bounciness: 0,
      speed: 18,
    }).start();
  };

  const bottomSheetPanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dy) > Math.abs(gestureState.dx) && Math.abs(gestureState.dy) > 6,
      onPanResponderGrant: () => {
        sheetOffset.stopAnimation((value) => {
          sheetDragStartRef.current = value;
          sheetOffsetRef.current = value;
        });
      },
      onPanResponderMove: (_, gestureState) => {
        const nextOffset = Math.min(
          sheetCollapsedOffset,
          Math.max(0, sheetDragStartRef.current + gestureState.dy)
        );

        sheetOffset.setValue(nextOffset);
      },
      onPanResponderRelease: (_, gestureState) => {
        const shouldExpand =
          gestureState.dy < -40 ||
          gestureState.vy < -0.35 ||
          (gestureState.dy < 40 && sheetOffsetRef.current < sheetCollapsedOffset / 2);

        const shouldCollapse =
          gestureState.dy > 40 ||
          gestureState.vy > 0.35 ||
          (gestureState.dy > -40 && sheetOffsetRef.current >= sheetCollapsedOffset / 2);

        if (shouldExpand && !shouldCollapse) {
          animateSheetTo(true);
          return;
        }

        animateSheetTo(false);
      },
    })
  ).current;

  const focusCarpark = (carpark: Carpark) => {
    setSelectedCarparkId(carpark.carpark_id);

    mapRef.current?.animateToRegion(
      {
        latitude: carpark.latitude,
        longitude: carpark.longitude,
        latitudeDelta: 0.04,
        longitudeDelta: 0.04,
      },
      300
    );

    animateSheetTo(true);
    setShowDetailSheet(true);
  };

  const focusUserLocation = async () => {
    setIsLocating(true);
    setLocationStatus('');

    try {
      const Location = await import('expo-location');
      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== 'granted') {
        setLocationStatus('Location permission denied. Enable it in settings and try again.');
        setIsLocating(false);
        return;
      }

      const currentPosition = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const nextLocation = {
        latitude: currentPosition.coords.latitude,
        longitude: currentPosition.coords.longitude,
      };

      setUserLocation(nextLocation);
      setLocationStatus('Your current location is shown on the map.');
      mapRef.current?.animateToRegion(
        {
          latitude: nextLocation.latitude,
          longitude: nextLocation.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        },
        350
      );
    } catch {
      setLocationStatus('Unable to retrieve your location right now.');
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {MapViewComponent && MarkerComponent ? (
          <MapViewComponent
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={singaporeRegion}
            showsUserLocation={Boolean(userLocation)}
            showsCompass
            showsScale
            toolbarEnabled={false}
            mapPadding={{ top: 104, right: 0, bottom: sheetExpandedHeight, left: 0 }}>
            {userLocation ? (
              <MarkerComponent
                key="current-user-location"
                coordinate={userLocation}
                title="You are here"
                description="Current location"
                pinColor="#2563eb"
              />
            ) : null}
            {filteredCarparks.map((carpark) => {
              const isSelected = carpark.carpark_id === selectedCarparkId;

              return (
                <MarkerComponent
                  key={carpark.carpark_id}
                  coordinate={{
                    latitude: carpark.latitude,
                    longitude: carpark.longitude,
                  }}
                  pinColor={getMarkerColor(carpark.availability_status)}
                  onPress={() => focusCarpark(carpark)}>
                  <View style={[styles.markerBubble, isSelected && styles.markerBubbleSelected]}>
                    <Text style={styles.markerBubbleText}>{carpark.current_availability}</Text>
                  </View>
                </MarkerComponent>
              );
            })}
          </MapViewComponent>
        ) : (
          <View style={styles.webFallback}>
            <Text style={styles.webFallbackTitle}>Map preview needs a native simulator or device</Text>
            <Text style={styles.webFallbackText}>
              The mock dataset and search overlay are still ready to swap for backend data later.
            </Text>
          </View>
        )}

        <View style={styles.topOverlay}>
          <View style={styles.searchCard}>
            <TextInput
              value={filters.query}
              onChangeText={setQuery}
              placeholder="Search by area or landmark"
              placeholderTextColor="#64748b"
              style={styles.searchInput}
            />
            <View style={{ marginTop: 10, marginHorizontal: -16 }}>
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
            {isLoadingCarparks ? <Text style={styles.feedStatusText}>Loading live carparks...</Text> : null}
            {carparkFeedStatus ? <Text style={[styles.feedStatusText, styles.feedStatusError]}>{carparkFeedStatus}</Text> : null}
            {lastUpdatedLabel ? <Text style={styles.feedStatusMeta}>Last collected: {lastUpdatedLabel}</Text> : null}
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

            {/* ── Best Match inline card ── */}
            {isLocatingRec ? (
              <View style={styles.bestMatchCard}>
                <View style={styles.bestMatchRow}>
                  <Text style={styles.bestMatchBadge}>✨ BEST MATCH</Text>
                  <ActivityIndicator size="small" color="#0ea5e9" />
                </View>
                <Text style={styles.bestMatchTitle}>Finding your best match…</Text>
              </View>
            ) : locationDeniedRec && !bestMatchCarpark ? (
              <Pressable onPress={requestLocation} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
                <View style={[styles.bestMatchCard, styles.bestMatchCardDenied]}>
                  <View style={styles.bestMatchRow}>
                    <Text style={[styles.bestMatchBadge, { color: '#94a3b8' }]}>📍 BEST MATCH</Text>
                    <Text style={styles.bestMatchDeniedHint}>Tap to allow →</Text>
                  </View>
                  <Text style={[styles.bestMatchTitle, { color: '#334155' }]}>Allow location access</Text>
                </View>
              </Pressable>
            ) : bestMatchCarpark ? (
              <Pressable onPress={() => focusCarpark(bestMatchCarpark)} style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>
                <View style={styles.bestMatchCard}>
                  <View style={styles.bestMatchRow}>
                    <Text style={styles.bestMatchBadge}>✦ BEST MATCH</Text>
                    {bestMatchCarpark.estimated_total_cost != null ? (
                      <View style={styles.pricePill}>
                        <Text style={styles.pricePillText}>
                          ${(bestMatchCarpark.estimated_total_cost / 2).toFixed(2)}/hr
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.carparkIdText} numberOfLines={1}>
                    {bestMatchCarpark.carpark_id}
                  </Text>
                  <Text style={styles.bestMatchTitle} numberOfLines={1} ellipsizeMode="tail">
                    {bestMatchCarpark.address}
                  </Text>
                  <View style={styles.inlineStatusRow}>
                    <View style={[styles.statusDot, { backgroundColor: getMarkerColor(bestMatchCarpark.availability_status) }]} />
                    <Text style={[styles.statusText, { color: getMarkerColor(bestMatchCarpark.availability_status) }]}>
                      {bestMatchCarpark.availability_status}
                    </Text>
                    <Text style={styles.bestMatchMeta}>
                      · {bestMatchCarpark.current_availability}/{bestMatchCarpark.total_lots} lots
                    </Text>
                  </View>
                </View>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* ── Floating Use My Location (bottom-right, anchored for thumb reach) ── */}
        <View style={styles.floatingLocationContainer} pointerEvents="box-none">
          {locationStatus ? (
            <View style={styles.locationStatusPill}>
              <Text style={styles.locationStatusText} numberOfLines={2}>{locationStatus}</Text>
            </View>
          ) : null}
          <Pressable
            onPress={focusUserLocation}
            disabled={isLocating}
            style={[styles.floatingLocateBtn, isLocating && styles.locationButtonDisabled]}>
            {isLocating ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.locationButtonText}>📍 Use My Location</Text>
            )}
          </Pressable>
        </View>

        <Animated.View
          style={[
            styles.bottomSheet,
            {
              height: sheetExpandedHeight,
              transform: [{ translateY: sheetOffset }],
            },
          ]}
          {...bottomSheetPanResponder.panHandlers}>
          <Pressable
            onPress={() => animateSheetTo(!isSheetExpanded)}
            style={styles.sheetHandleArea}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {selectedCarpark?.address ?? 'No carpark found'}
            </Text>
            <Text style={styles.sheetHint}>
              {selectedCarpark
                ? isSheetExpanded
                  ? 'Swipe down to collapse'
                  : 'Swipe up for details'
                : 'Adjust your search to see carparks again'}
            </Text>
          </Pressable>

          {selectedCarpark ? (
            <View style={styles.sheetContent}>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: `${getMarkerColor(selectedCarpark.availability_status)}18` },
                  ]}>
                  <Text
                    style={[
                      styles.statusBadgeText,
                      { color: getMarkerColor(selectedCarpark.availability_status) },
                    ]}>
                    {selectedCarpark.availability_status}
                  </Text>
                </View>
                <Text style={styles.lotsText}>
                  {selectedCarpark.current_availability}/{selectedCarpark.total_lots} lots available
                </Text>
              </View>

              <View style={styles.detailsGrid}>
                <View style={styles.detailCard}>
                  <Text style={styles.detailLabel}>Type</Text>
                  <Text style={styles.detailValue}>{selectedCarpark.carpark_type}</Text>
                </View>
                <View style={styles.detailCard}>
                  <Text style={styles.detailLabel}>Shelter</Text>
                  <Text style={styles.detailValue}>
                    {selectedCarpark.is_shaded ? 'Covered' : 'Open-air'}
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailLabel}>Est. cost/hr</Text>
                  <Text style={styles.detailValue}>
                    ${selectedCarpark.estimated_total_cost?.toFixed(1) ?? 'N/A'}
                  </Text>
                </View>
              </View>

              <View style={styles.scoreCard}>
                <Text style={styles.scoreLabel}>Recommendation score</Text>
                <Text style={styles.scoreValue}>{selectedCarpark.recommendation_score ?? '--'}/100</Text>
              </View>
            </View>
          ) : (
            <View style={styles.emptySheetState}>
              <Text style={styles.emptySheetText}>
                No carparks match this search right now. Try a different location or keyword.
              </Text>
            </View>
          )}
        </Animated.View>
      </View>

      <CarparkDetailSheet
        item={selectedCarpark}
        visible={showDetailSheet}
        onClose={() => {
          setShowDetailSheet(false);
          animateSheetTo(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#dceefe',
  },
  container: {
    flex: 1,
    backgroundColor: '#dceefe',
  },
  webFallback: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    backgroundColor: '#bfdcf8',
  },
  webFallbackTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0f172a',
  },
  webFallbackText: {
    marginTop: 12,
    fontSize: 15,
    lineHeight: 22,
    color: '#334155',
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  searchCard: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  searchInput: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#eef6ff',
    fontSize: 14,
    color: '#0f172a',
  },
  feedStatusText: {
    marginTop: 8,
    fontSize: 12,
    color: '#0f766e',
  },
  feedStatusError: {
    color: '#b91c1c',
  },
  feedStatusMeta: {
    marginTop: 4,
    fontSize: 11,
    color: '#64748b',
  },
  feedStatusWarning: {
    color: '#b45309',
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
  refreshPillText: {
    fontSize: 11,
    color: '#0369a1',
    fontWeight: '600',
  },
  locationButton: {
    marginTop: 10,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0ea5e9',
  },
  locationButtonDisabled: {
    backgroundColor: '#7dd3fc',
  },
  locationButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  locationStatusText: {
    marginTop: 8,
    fontSize: 12,
    color: '#334155',
  },
  markerBubble: {
    minWidth: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#0f172a',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  markerBubbleSelected: {
    backgroundColor: '#0f766e',
    transform: [{ scale: 1.04 }],
  },
  markerBubbleText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ffffff',
  },
  bottomSheet: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 0,
    overflow: 'hidden',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: 'rgba(248, 250, 252, 0.98)',
    shadowColor: '#0f172a',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 14,
  },
  sheetHandleArea: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#cbd5e1',
  },
  sheetTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '800',
    color: '#0f172a',
  },
  sheetHint: {
    marginTop: 4,
    fontSize: 12,
    color: '#64748b',
  },
  sheetContent: {
    flex: 1,
    padding: 18,
    gap: 14,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  lotsText: {
    flex: 1,
    fontSize: 13,
    textAlign: 'right',
    color: '#334155',
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailCard: {
    width: '48%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: '#ffffff',
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#64748b',
  },
  detailValue: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a',
  },
  scoreCard: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 18,
    backgroundColor: '#e0f2fe',
  },
  scoreLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: '#0c4a6e',
  },
  scoreValue: {
    marginTop: 8,
    fontSize: 22,
    fontWeight: '900',
    color: '#0f172a',
  },
  emptySheetState: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 22,
  },
  emptySheetText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: '#475569',
  },
  bestMatchCard: {
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: '#f0f9ff',
    borderWidth: 1.5,
    borderColor: '#0ea5e9',
    padding: 10,
    gap: 3,
  },
  bestMatchCardDenied: {
    backgroundColor: '#f8fafc',
    borderColor: '#cbd5e1',
    borderStyle: 'dashed',
  },
  bestMatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  bestMatchBadge: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0ea5e9',
    letterSpacing: 1.1,
  },
  bestMatchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
  },
  bestMatchMeta: {
    fontSize: 11,
    color: '#64748b',
  },
  bestMatchDeniedHint: {
    fontSize: 11,
    color: '#94a3b8',
  },
  carparkIdText: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  inlineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  statusDot: {
    width: 7, height: 7, borderRadius: 999,
  },
  statusText: {
    fontSize: 12, fontWeight: '700',
  },
  pricePill: {
    backgroundColor: '#e0f2fe',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pricePillText: {
    color: '#0369a1',
    fontSize: 11,
    fontWeight: '800',
  },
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
  floatingLocationContainer: {
    position: 'absolute',
    right: 14,
    bottom: sheetCollapsedHeight + 14,
    alignItems: 'flex-end',
    gap: 8,
    zIndex: 5,
  },
  floatingLocateBtn: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#0ea5e9',
    shadowColor: '#0f172a',
    shadowOpacity: 0.2,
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
    maxWidth: 260,
  },
});
