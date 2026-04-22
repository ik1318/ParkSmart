import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fetchNearbyAmenities, type Amenity } from '@/src/api/client';

// ── Category helpers ──────────────────────────────────────────────────────────

const CATEGORY_EMOJI: Record<string, string> = {
  hawker:      '🍜',
  park:        '🌳',
  mall:        '🛍️',
  mrt:         '🚇',
  supermarket: '🛒',
};

const CATEGORY_COLOR: Record<string, { bg: string; text: string }> = {
  hawker:      { bg: '#fff7ed', text: '#c2410c' },
  park:        { bg: '#f0fdf4', text: '#15803d' },
  mall:        { bg: '#fdf4ff', text: '#9333ea' },
  mrt:         { bg: '#eff6ff', text: '#1d4ed8' },
  supermarket: { bg: '#fefce8', text: '#a16207' },
};

function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

// ── Category tab order ────────────────────────────────────────────────────────
const TAB_ORDER = ['hawker', 'mrt', 'mall', 'park', 'supermarket'] as const;
type Category = typeof TAB_ORDER[number] | 'all';

// ── Component ─────────────────────────────────────────────────────────────────

function formatName(name: string): string {
  // Fix common Singaporean acronyms that .title() messes up
  return name
    .replace(/\bMrt\b/g, 'MRT')
    .replace(/\bLrt\b/g, 'LRT')
    .replace(/\bNtuc\b/g, 'NTUC');
}

interface Props {
  carparkId: string;
  onAmenityClick?: (lat: number, lng: number) => void;
}

export function NearbyAmenities({ carparkId, onAmenityClick }: Props) {
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<Category>('all');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!carparkId) return;
    setIsLoading(true);
    setAmenities([]); // Clear stale results immediately
    fetchNearbyAmenities(carparkId, 800)
      .then((data) => {
        setAmenities(data);
      })
      .catch((err) => {
        console.error("NearbyAmenities fetch failed:", err);
        setAmenities([]);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [carparkId]);

  // Which categories actually exist in results
  const presentCategories = TAB_ORDER.filter((cat) =>
    amenities.some((a) => a.category === cat)
  );

  const filtered =
    activeTab === 'all'
      ? amenities
      : amenities.filter((a) => a.category === activeTab);

  const isEmpty = !isLoading && amenities.length === 0;

  return (
    <View style={styles.card}>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <Pressable
        style={styles.cardHeader}
        onPress={() => setExpanded((e) => !e)}
      >
        <View style={styles.headerLeft}>
          <Text style={styles.cardTitle}>What's Nearby</Text>
          {!isLoading && amenities.length > 0 && (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{amenities.length}</Text>
            </View>
          )}
        </View>
        <Text style={styles.chevron}>{expanded ? '▲' : '▼'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.expandedContent}>
          {/* ── Loading ──────────────────────────────────────────────────── */}
          {isLoading && (
            <View style={styles.centerRow}>
              <ActivityIndicator size="small" color="#0ea5e9" />
              <Text style={styles.loadingText}>Curating local experiences…</Text>
            </View>
          )}

          {/* ── Empty state (Salesy) ──────────────────────────────────────── */}
          {isEmpty && (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>Unlock Local Insights</Text>
              <Text style={styles.emptyText}>
                Discover the best of Singapore right at your doorstep. From iconic hawker stalls to lush green escapes, we'll show you what's worth visiting.
              </Text>
            </View>
          )}

          {/* ── Category tabs ─────────────────────────────────────────────── */}
          {!isLoading && amenities.length > 0 && (
            <>
              <View style={styles.tabs}>
                <Pressable
                  onPress={() => setActiveTab('all')}
                  style={[styles.tab, activeTab === 'all' && styles.tabActive]}
                >
                  <Text style={[styles.tabText, activeTab === 'all' && styles.tabTextActive]}>
                    All
                  </Text>
                </Pressable>
                {presentCategories.map((cat) => (
                  <Pressable
                    key={cat}
                    onPress={() => setActiveTab(cat)}
                    style={[styles.tab, activeTab === cat && styles.tabActive]}
                  >
                    <Text style={[styles.tabText, activeTab === cat && styles.tabTextActive]}>
                      {CATEGORY_EMOJI[cat]}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* ── Amenity cards ───────────────────────────────────────── */}
              <View style={styles.chipList}>
                {filtered.slice(0, 8).map((amenity) => {
                  const colours = CATEGORY_COLOR[amenity.category] ?? { bg: '#f1f5f9', text: '#334155' };
                  return (
                    <Pressable
                      key={amenity.id}
                      onPress={() => onAmenityClick?.(amenity.latitude, amenity.longitude)}
                      style={({ pressed }) => [
                        styles.chip,
                        { 
                          backgroundColor: colours.bg,
                          borderColor: `${colours.text}20`,
                          opacity: pressed ? 0.7 : 1,
                          transform: [{ scale: pressed ? 0.98 : 1 }]
                        }
                      ]}
                    >
                      <Text style={styles.chipEmoji}>
                        {CATEGORY_EMOJI[amenity.category] ?? '📍'}
                      </Text>
                      <View style={styles.chipTextGroup}>
                        <Text
                          style={[styles.chipName, { color: colours.text }]}
                          numberOfLines={1}
                        >
                          {formatName(amenity.name)}
                        </Text>
                        <Text style={styles.chipDist}>{formatDistance(amenity.distance_m ?? 0)} away</Text>
                      </View>
                      <Text style={[styles.arrowHint, { color: colours.text }]}>→</Text>
                    </Pressable>
                  );
                })}

                {filtered.length > 8 && (
                  <Text style={styles.moreText}>+{filtered.length - 8} more discovered</Text>
                )}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
// Deliberately mirrors ExploreScreen.web.tsx palette:
//   bg tones: #f8fafc / #ffffff   border: #e2e8f0 / #bfdbfe
//   accent: #0ea5e9               text: #0f172a / #334155 / #64748b

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 12,
    gap: 0,
  },

  // Header
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 0,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  countBadge: {
    backgroundColor: '#0ea5e9',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  chevron: {
    fontSize: 11,
    color: '#94a3b8',
  },

  expandedContent: {
    marginTop: 12,
  },

  // Loading / empty
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  loadingText: {
    fontSize: 12,
    color: '#64748b',
  },
  
  emptyContainer: {
    padding: 12,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  emptyTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 12,
    color: '#64748b',
    lineHeight: 18,
  },

  // Tabs
  tabs: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  tab: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  tabActive: {
    backgroundColor: '#0ea5e9',
    borderColor: '#0ea5e9',
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748b',
  },
  tabTextActive: {
    color: '#ffffff',
  },

  // Cards (Chips)
  chipList: {
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    // Add a very subtle shadow for depth
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
  },
  chipEmoji: {
    fontSize: 20,
  },
  chipTextGroup: {
    flex: 1,
  },
  chipName: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 1,
  },
  chipDist: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '600',
  },
  arrowHint: {
    fontSize: 14,
    fontWeight: '800',
    opacity: 0.4,
  },

  moreText: {
    fontSize: 11,
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 4,
    fontWeight: '500',
  },
});
