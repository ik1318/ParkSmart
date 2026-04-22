import React from "react";
import { ActivityIndicator, Text, View, Pressable, StyleSheet } from "react-native";
import type { Carpark } from "../api/types";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

type Props = {
  best?: Carpark;
  onPress?: () => void;
  isLocating?: boolean;
  locationDenied?: boolean;
  onRetryLocation?: () => void;
};

export function BestMatchBanner({ best, onPress, isLocating, locationDenied, onRetryLocation }: Props) {
  const colorScheme = useColorScheme() ?? "light";
  const themeColors = Colors[colorScheme];

  const cardBase = {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 18,
    borderRadius: 20,
    backgroundColor: colorScheme === "dark" ? "rgba(56, 189, 248, 0.15)" : "#f0f9ff",
    borderWidth: 1.5,
    borderColor: "#0ea5e9",
    shadowColor: "#0ea5e9",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  };

  // ── Loading: requesting permission + calling recommendation API ────────────
  if (isLocating) {
    return (
      <View style={cardBase}>
        <View style={styles.headerRow}>
          <Text style={styles.badge}>✨ BEST MATCH</Text>
          <ActivityIndicator size="small" color="#0ea5e9" />
        </View>
        <Text style={[styles.title, { color: colorScheme === "dark" ? "#7dd3fc" : "#0369a1" }]}>
          Finding your best match…
        </Text>
        <Text style={[styles.subtitle, { color: colorScheme === "dark" ? "#94a3b8" : "#64748b" }]}>
          Scoring nearby carparks based on price and proximity
        </Text>
      </View>
    );
  }

  // ── Denied: location permission rejected — tappable to retry ───────────────
  if (locationDenied) {
    return (
      <Pressable
        onPress={onRetryLocation}
        style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
        accessibilityRole="button"
        accessibilityLabel="Allow location access for best match recommendation"
      >
        <View
          style={[
            cardBase,
            {
              borderColor: colorScheme === "dark" ? "#475569" : "#cbd5e1",
              borderStyle: "dashed",
              backgroundColor: colorScheme === "dark" ? "rgba(71,85,105,0.15)" : "#f8fafc",
              shadowColor: "transparent",
              elevation: 0,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.badge, { color: colorScheme === "dark" ? "#64748b" : "#94a3b8" }]}>
              📍 BEST MATCH
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colorScheme === "dark" ? "#64748b" : "#94a3b8"} />
          </View>
          <Text style={[styles.title, { color: themeColors.text }]}>
            Allow location access
          </Text>
          <Text style={[styles.subtitle, { color: colorScheme === "dark" ? "#94a3b8" : "#64748b" }]}>
            Tap here to enable location and get a personalised best match recommendation
          </Text>
        </View>
      </Pressable>
    );
  }

  // ── No result yet ─────────────────────────────────────────────────────────
  if (!best) return null;

  // ── Best match found ──────────────────────────────────────────────────────
  const availableGreen = "#16a34a";
  const statusColor = best.availability_status === "Available" ? availableGreen : "#f59e0b";
  const mutedColor = colorScheme === "dark" ? "#94a3b8" : "#64748b";
  const priceBg = colorScheme === "dark" ? "rgba(14,165,233,0.22)" : "#e0f2fe";
  const priceFg = colorScheme === "dark" ? "#7dd3fc" : "#0369a1";

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { opacity: pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }
      ]}
    >
      <View style={cardBase}>
        <View style={styles.headerRow}>
          <Text style={styles.badge}>✦ BEST MATCH</Text>
          {best.estimated_total_cost != null ? (
            <View style={{ backgroundColor: priceBg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: priceFg, fontSize: 12, fontWeight: "800" }}>
                ${(best.estimated_total_cost / 2).toFixed(2)}/hr
              </Text>
            </View>
          ) : (
            <Ionicons name="sparkles" size={16} color="#0ea5e9" />
          )}
        </View>
        <Text style={[styles.title, { color: themeColors.text, fontSize: 20 }]} numberOfLines={1}>
          {best.carpark_id}
        </Text>
        <Text
          style={[styles.subtitle, { color: mutedColor }]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {best.address}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: statusColor }} />
          <Text style={{ color: statusColor, fontSize: 13, fontWeight: "700" }}>
            {best.availability_status}
          </Text>
          <Text style={{ color: mutedColor, fontSize: 13 }}>
            · {best.current_availability}/{best.total_lots} lots
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  badge: {
    fontSize: 12,
    fontWeight: "900",
    color: "#0ea5e9",
    letterSpacing: 1.2,
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: "500",
  },
});
