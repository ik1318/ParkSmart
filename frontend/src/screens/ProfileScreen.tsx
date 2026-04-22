import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  fetchProfile,
  updatePreferences,
  type LotTypePref,
  type UserProfile,
} from "../api/users";
import { useUserStore } from "../store/useUserStore";
import { useAuthStore } from "../store/useAuthStore";

const WEIGHT_STEP = 0.05;
const RADIUS_OPTIONS = [0.5, 1, 2, 5, 10] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Normalize three weights so they sum to 1.0.
 * When the user changes one slider by delta, the other two absorb -delta
 * proportional to their current values.
 */
function rebalanceWeights(
  changed: "price" | "proximity" | "type",
  next: number,
  current: { price: number; proximity: number; type: number }
): { price: number; proximity: number; type: number } {
  const clamped = Math.max(0, Math.min(1, next));
  const others: Array<"price" | "proximity" | "type"> = (["price", "proximity", "type"] as const).filter(
    (k) => k !== changed
  );
  const othersSum = current[others[0]] + current[others[1]];
  const remaining = 1 - clamped;
  let a: number;
  let b: number;
  if (othersSum <= 1e-6) {
    a = remaining / 2;
    b = remaining / 2;
  } else {
    a = (current[others[0]] / othersSum) * remaining;
    b = (current[others[1]] / othersSum) * remaining;
  }
  const result = { ...current };
  result[changed] = clamped;
  result[others[0]] = a;
  result[others[1]] = b;
  // Round to 2dp and fix any tiny drift on `changed`.
  result.price = round2(result.price);
  result.proximity = round2(result.proximity);
  result.type = round2(result.type);
  const drift = round2(result.price + result.proximity + result.type - 1);
  if (drift !== 0) result[changed] = round2(result[changed] - drift);
  return result;
}

export function ProfileScreen() {
  const router = useRouter();
  const profile = useUserStore((s) => s.profile);
  const setProfile = useUserStore((s) => s.setProfile);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  const [weights, setWeights] = useState({ price: 0.34, proximity: 0.33, type: 0.33 });
  const [radiusKm, setRadiusKm] = useState<number>(2);
  const [lotType, setLotType] = useState<LotTypePref | null>(null);
  const [nightOnly, setNightOnly] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoading(true);
    void fetchProfile().then((p) => {
      if (p) {
        setProfile(p);
        applyProfile(p);
      }
      setLoading(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  function applyProfile(p: UserProfile) {
    setWeights({
      price: round2(p.price_weight),
      proximity: round2(p.proximity_weight),
      type: round2(p.type_weight),
    });
    const sp = p.preferred_search_params ?? {};
    setRadiusKm(sp.radius_km ?? 2);
    setLotType((sp.lot_type as LotTypePref | null) ?? null);
    setNightOnly(sp.night_parking_only ?? false);
    setFreeOnly(sp.free_parking_only ?? false);
  }

  const weightSum = useMemo(
    () => round2(weights.price + weights.proximity + weights.type),
    [weights]
  );

  function bumpWeight(which: "price" | "proximity" | "type", delta: number) {
    setWeights((prev) => rebalanceWeights(which, prev[which] + delta, prev));
  }

  async function handleSave() {
    setSaving(true);
    setStatus("");
    const body = {
      price_weight: weights.price,
      proximity_weight: weights.proximity,
      type_weight: weights.type,
      preferred_search_params: {
        radius_km: radiusKm,
        lot_type: lotType,
        free_parking_only: freeOnly,
        night_parking_only: nightOnly,
      },
    };
    const updated = await updatePreferences(body);
    setSaving(false);
    if (updated) {
      setProfile(updated);
      setStatus("Preferences saved.");
    } else {
      setStatus("Failed to save. Please try again.");
    }
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerFill}>
          <View style={styles.authCard}>
            <Ionicons name="person-circle-outline" size={64} color="#0ea5e9" style={styles.authIcon} />
            <Text style={styles.authHeading}>Sign in</Text>
            <Text style={styles.authMuted}>
              Guest users use the default recommendation weights. Create an account to tune ranking
              and save your search defaults.
            </Text>
            <View style={styles.authBtnRow}>
              <Pressable
                onPress={() => {
                  logout();
                  router.replace("/(auth)/login");
                }}
                style={styles.primaryAuthBtn}
              >
                <Text style={styles.primaryAuthBtnText}>Log In</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  logout();
                  router.replace("/(auth)/register");
                }}
                style={styles.secondaryAuthBtn}
              >
                <Text style={styles.secondaryAuthBtnText}>Create Account</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.heading}>Profile</Text>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color="#0ea5e9" />
            <Text style={styles.muted}>Loading profile…</Text>
          </View>
        ) : null}

        {profile ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Account</Text>
            <View style={styles.row}><Text style={styles.label}>Email</Text><Text style={styles.value}>{profile.email}</Text></View>
            <View style={styles.row}><Text style={styles.label}>Name</Text><Text style={styles.value}>{profile.display_name ?? "—"}</Text></View>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Ranking weights</Text>
          <Text style={styles.cardCaption}>
            Controls how carparks are ranked. The three weights must sum to 1.00.
          </Text>

          {(["price", "proximity", "type"] as const).map((key) => (
            <View key={key} style={styles.weightRow}>
              <Text style={styles.label}>{labelFor(key)}</Text>
              <View style={styles.weightControls}>
                <Pressable onPress={() => bumpWeight(key, -WEIGHT_STEP)} style={styles.weightBtn}>
                  <Text style={styles.weightBtnText}>−</Text>
                </Pressable>
                <Text style={styles.weightValue}>{weights[key].toFixed(2)}</Text>
                <Pressable onPress={() => bumpWeight(key, WEIGHT_STEP)} style={styles.weightBtn}>
                  <Text style={styles.weightBtnText}>+</Text>
                </Pressable>
              </View>
            </View>
          ))}
          <Text style={[styles.muted, { textAlign: "right" }]}>Sum: {weightSum.toFixed(2)}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Search defaults</Text>

          <Text style={styles.subLabel}>Radius</Text>
          <View style={styles.chipRow}>
            {RADIUS_OPTIONS.map((km) => (
              <Pressable
                key={km}
                onPress={() => setRadiusKm(km)}
                style={[styles.chip, radiusKm === km && styles.chipActive]}
              >
                <Text style={[styles.chipText, radiusKm === km && styles.chipTextActive]}>{km} km</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.subLabel}>Lot type</Text>
          <View style={styles.chipRow}>
            {([
              { value: null, label: "Any" },
              { value: "C", label: "Car" },
              { value: "H", label: "Heavy" },
              { value: "Y", label: "Motorcycle" },
            ] as const).map((opt) => (
              <Pressable
                key={opt.label}
                onPress={() => setLotType(opt.value as LotTypePref | null)}
                style={[styles.chip, lotType === opt.value && styles.chipActive]}
              >
                <Text style={[styles.chipText, lotType === opt.value && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.toggleRow}>
            <Text style={styles.label}>Night parking only</Text>
            <Toggle value={nightOnly} onChange={setNightOnly} />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.label}>Free parking only</Text>
            <Toggle value={freeOnly} onChange={setFreeOnly} />
          </View>
        </View>

        <Pressable
          onPress={handleSave}
          disabled={saving || Math.abs(weightSum - 1) > 1e-6}
          style={[styles.saveBtn, (saving || Math.abs(weightSum - 1) > 1e-6) && { opacity: 0.5 }]}
        >
          <Text style={styles.saveBtnText}>{saving ? "Saving…" : "Save preferences"}</Text>
        </Pressable>

        {status ? <Text style={[styles.muted, { textAlign: "center" }]}>{status}</Text> : null}

        <Pressable onPress={logout} style={styles.logoutBtn}>
          <Text style={styles.logoutBtnText}>Log out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function labelFor(k: "price" | "proximity" | "type") {
  if (k === "price") return "Price";
  if (k === "proximity") return "Proximity";
  return "Type match";
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      style={[styles.toggleTrack, value && styles.toggleTrackActive]}
    >
      <View style={[styles.toggleKnob, value && styles.toggleKnobActive]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  scroll: { padding: 16, gap: 14, paddingBottom: 40, width: "100%", maxWidth: 640, alignSelf: "center" },
  centerFill: { flex: 1, padding: 24, justifyContent: "center", alignItems: "center" },
  heading: { fontSize: 22, fontWeight: "800", color: "#0f172a" },
  loading: { flexDirection: "row", alignItems: "center", gap: 8 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 16,
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: "#0f172a" },
  cardCaption: { fontSize: 12, color: "#64748b", marginBottom: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { fontSize: 14, color: "#0f172a", fontWeight: "600" },
  value: { fontSize: 14, color: "#334155" },
  muted: { fontSize: 12, color: "#64748b" },
  weightRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  weightControls: { flexDirection: "row", alignItems: "center", gap: 10 },
  weightBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#e0f2fe",
    justifyContent: "center",
    alignItems: "center",
  },
  weightBtnText: { fontSize: 18, fontWeight: "800", color: "#0369a1" },
  weightValue: { fontSize: 14, fontWeight: "700", color: "#0f172a", minWidth: 40, textAlign: "center" },
  subLabel: { fontSize: 12, fontWeight: "700", color: "#475569", marginTop: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
  },
  chipActive: { backgroundColor: "#0ea5e9", borderColor: "#0ea5e9" },
  chipText: { fontSize: 12, color: "#334155", fontWeight: "700" },
  chipTextActive: { color: "#ffffff" },
  toggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6 },
  toggleTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#cbd5e1",
    justifyContent: "center",
    padding: 2,
  },
  toggleTrackActive: { backgroundColor: "#0ea5e9" },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#ffffff",
  },
  toggleKnobActive: { alignSelf: "flex-end" },
  saveBtn: {
    backgroundColor: "#0ea5e9",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  saveBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  logoutBtn: {
    alignSelf: "center",
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  logoutBtnText: { color: "#b91c1c", fontSize: 14, fontWeight: "700" },
  authCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 32,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 4,
    width: "100%",
    maxWidth: 420,
  },
  authIcon: {
    alignSelf: "center",
    marginBottom: 12,
  },
  authHeading: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0f172a",
    textAlign: "center",
    marginBottom: 8,
  },
  authMuted: {
    fontSize: 14,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 22,
  },
  authBtnRow: {
    marginTop: 24,
    gap: 12,
  },
  primaryAuthBtn: {
    backgroundColor: "#0ea5e9",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryAuthBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
  },
  secondaryAuthBtn: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "#0ea5e9",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  secondaryAuthBtnText: {
    color: "#0ea5e9",
    fontSize: 15,
    fontWeight: "800",
  },
});

export default ProfileScreen;
