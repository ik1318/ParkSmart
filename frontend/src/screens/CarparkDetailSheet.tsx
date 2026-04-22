import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, View, StyleSheet, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Carpark } from "../api/types";
import { useParkingSessionStore } from "../store/useParkingSessionStore";
import {
  getRate,
  getNextRateChangeTime,
  calculateSessionCost,
  type RateResult,
} from "../services/pricingEngine";
import { fetchRate, type CarparkRate } from "../api/client";
import { CarparkTrendsChart } from "../components/CarparkTrendsChart";
import { NearbyAmenities } from "../components/NearbyAmenities";

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatCost(cost: number): string {
  return `$${cost.toFixed(2)}`;
}

function rateBasisLabel(basis: string): string {
  switch (basis) {
    case "standard": return "Standard rate";
    case "central_area_peak": return "Central area peak";
    case "peak_surcharge": return "Peak surcharge";
    case "motorcycle": return "Motorcycle (flat)";
    case "heavy_vehicle": return "Heavy vehicle";
    default: return basis;
  }
}

// ── Lot Type Picker ──────────────────────────────────────────────────────────

function LotTypePicker({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (t: string) => void;
}) {
  const options = [
    { value: "C", label: "Car" },
    { value: "Y", label: "Motorcycle" },
  ];
  return (
    <View style={styles.lotPickerRow}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onSelect(o.value)}
          style={[
            styles.lotPickerBtn,
            selected === o.value && styles.lotPickerBtnActive,
          ]}
        >
          <Text
            style={[
              styles.lotPickerText,
              selected === o.value && styles.lotPickerTextActive,
            ]}
          >
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// ── Session Summary Modal ────────────────────────────────────────────────────

function SessionSummary({
  session,
  onDismiss,
}: {
  session: { durationMinutes: number; totalCost: number; carparkId: string; carparkAddress: string };
  onDismiss: () => void;
}) {
  const durationLabel =
    session.durationMinutes < 60
      ? `${session.durationMinutes} min`
      : `${Math.floor(session.durationMinutes / 60)}h ${session.durationMinutes % 60}m`;

  return (
    <View style={styles.summaryContainer}>
      {/* Checkmark circle */}
      <View style={styles.summaryCheckCircle}>
        <Text style={styles.summaryCheckMark}>&#10003;</Text>
      </View>

      <Text style={styles.summaryTitle}>Session Complete</Text>
      <Text style={styles.summaryCarpark}>{session.carparkAddress}</Text>
      <Text style={styles.summaryCarparkId}>{session.carparkId}</Text>

      {/* Cost hero */}
      <View style={styles.summaryCostHero}>
        <Text style={styles.summaryCostLabel}>Total Charged</Text>
        <Text style={styles.summaryCostAmount}>{formatCost(session.totalCost)}</Text>
      </View>

      {/* Details card */}
      <View style={styles.summaryDetailsCard}>
        <View style={styles.summaryDetailItem}>
          <Text style={styles.summaryDetailLabel}>Duration</Text>
          <Text style={styles.summaryDetailValue}>{durationLabel}</Text>
        </View>
        <View style={styles.summaryDetailDivider} />
        <View style={styles.summaryDetailItem}>
          <Text style={styles.summaryDetailLabel}>Rate</Text>
          <Text style={styles.summaryDetailValue}>$0.60/30min</Text>
        </View>
        <View style={styles.summaryDetailDivider} />
        <View style={styles.summaryDetailItem}>
          <Text style={styles.summaryDetailLabel}>Date</Text>
          <Text style={styles.summaryDetailValue}>
            {new Date().toLocaleDateString("en-SG", { day: "numeric", month: "short" })}
          </Text>
        </View>
      </View>

      <Pressable onPress={onDismiss} style={styles.summaryDoneBtn}>
        <Text style={styles.summaryDoneBtnText}>Done</Text>
      </Pressable>
    </View>
  );
}

// ── What-If Calculator ───────────────────────────────────────────────────────

function WhatIfCalculator({ item }: { item: Carpark }) {
  const activeSession = useParkingSessionStore((s) => s.activeSession);
  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(null);
  const [projectedCost, setProjectedCost] = useState<number | null>(null);
  const [additionalCost, setAdditionalCost] = useState<number | null>(null);

  const presets = [
    { label: "30 min", minutes: 30 },
    { label: "1 hr", minutes: 60 },
    { label: "2 hr", minutes: 120 },
    { label: "3 hr", minutes: 180 },
  ];

  const calculate = useCallback(
    (minutes: number) => {
      if (!activeSession) return;
      setSelectedMinutes(minutes);
      const now = Date.now();
      const projectedEnd = new Date(now + minutes * 60 * 1000);

      const currentResult = calculateSessionCost(
        activeSession.carparkId,
        activeSession.lotType,
        activeSession.shortTermParking,
        activeSession.nightParking,
        new Date(activeSession.startTime),
        new Date(now),
      );

      const projectedResult = calculateSessionCost(
        activeSession.carparkId,
        activeSession.lotType,
        activeSession.shortTermParking,
        activeSession.nightParking,
        new Date(activeSession.startTime),
        projectedEnd,
      );

      setProjectedCost(projectedResult.totalCost);
      setAdditionalCost(
        Math.round((projectedResult.totalCost - currentResult.totalCost) * 100) / 100,
      );
    },
    [activeSession],
  );

  if (!activeSession) return null;

  return (
    <View style={styles.whatIfContainer}>
      <Text style={styles.whatIfTitle}>What if I stay longer?</Text>
      <View style={styles.whatIfPresets}>
        {presets.map((p) => (
          <Pressable
            key={p.minutes}
            onPress={() => calculate(p.minutes)}
            style={[
              styles.whatIfBtn,
              selectedMinutes === p.minutes && styles.whatIfBtnActive,
            ]}
          >
            <Text
              style={[
                styles.whatIfBtnText,
                selectedMinutes === p.minutes && styles.whatIfBtnTextActive,
              ]}
            >
              +{p.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {projectedCost !== null && additionalCost !== null && (
        <View style={styles.whatIfResult}>
          <View style={styles.whatIfResultRow}>
            <Text style={styles.whatIfResultLabel}>Additional cost</Text>
            <Text style={styles.whatIfResultValue}>+{formatCost(additionalCost)}</Text>
          </View>
          <View style={styles.whatIfResultRow}>
            <Text style={styles.whatIfResultLabel}>Projected total</Text>
            <Text style={[styles.whatIfResultValue, { fontWeight: "700" }]}>
              {formatCost(projectedCost)}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

export function CarparkDetailSheet({
  item,
  visible,
  onClose,
  onAmenityClick,
}: {
  item?: Carpark;
  visible: boolean;
  onClose: () => void;
  onAmenityClick?: (lat: number, lng: number) => void;
}) {
  const {
    activeSession,
    currentCost,
    currentRate,
    startSession,
    endSession,
    updateCost,
  } = useParkingSessionStore();

  const [lotType, setLotType] = useState("C");
  const [serverRate, setServerRate] = useState<CarparkRate | null>(null);
  const [completedSession, setCompletedSession] = useState<{
    durationMinutes: number;
    totalCost: number;
    carparkId: string;
    carparkAddress: string;
  } | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rateChangeRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isActiveHere = activeSession?.carparkId === item?.carpark_id;
  const hasActiveElsewhere = activeSession != null && !isActiveHere;

  // Fetch authoritative rate from backend when sheet opens or lot type changes.
  // Active sessions keep using the client engine (pricingEngine.ts) so the
  // ticking cost display doesn't depend on network. Backend rate only drives
  // the pre-session preview and the static rate display.
  useEffect(() => {
    if (!visible || !item || activeSession) {
      setServerRate(null);
      return;
    }
    let cancelled = false;
    void fetchRate(item.carpark_id, lotType).then((r) => {
      if (!cancelled) setServerRate(r);
    });
    return () => { cancelled = true; };
  }, [visible, item, lotType, activeSession]);

  // Live timer — update cost every second for display, recalculate every 30s
  useEffect(() => {
    if (!activeSession) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    updateCost();
    timerRef.current = setInterval(updateCost, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeSession, updateCost]);

  // Schedule rate-change refresh
  useEffect(() => {
    if (!activeSession) return;
    const next = getNextRateChangeTime(activeSession.carparkId, activeSession.lotType, new Date());
    if (!next) return;
    const delay = next.getTime() - Date.now();
    if (delay <= 0) return;
    rateChangeRef.current = setTimeout(() => updateCost(), delay + 100);
    return () => {
      if (rateChangeRef.current) clearTimeout(rateChangeRef.current);
    };
  }, [activeSession, currentRate?.rateBasis, updateCost]);

  const handleStart = useCallback(() => {
    if (!item) return;
    startSession({
      carparkId: item.carpark_id,
      carparkAddress: item.address,
      lotType,
      shortTermParking: item.short_term_parking,
      nightParking: item.night_parking,
    });
  }, [item, lotType, startSession]);

  const handleEnd = useCallback(() => {
    const result = endSession();
    if (result) {
      setCompletedSession({
        durationMinutes: result.durationMinutes,
        totalCost: result.totalCost,
        carparkId: result.carparkId,
        carparkAddress: result.carparkAddress,
      });
    }
  }, [endSession]);

  const dismissSummary = useCallback(() => {
    setCompletedSession(null);
    onClose();
  }, [onClose]);

  // Elapsed time for display
  const elapsed = activeSession ? Date.now() - activeSession.startTime : 0;

  const { width } = useWindowDimensions();
  const isWide = width > 600;

  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose}>
      <Pressable
        style={styles.overlay}
        onPress={onClose}
      >
        <Pressable
          onPress={() => undefined}
          style={[
            styles.sheet,
            isWide && {
              marginTop: "auto",
              marginBottom: "auto",
              alignSelf: "center",
              maxWidth: 480,
              width: "100%",
              borderRadius: 18,
              maxHeight: "90%",
            },
          ]}
        >
          {/* ── Top-right close cross ── */}
          <Pressable onPress={onClose} style={styles.topRightCloseBtn}>
            <Ionicons name="close" size={24} color="#64748b" />
          </Pressable>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
          {completedSession ? (
            <SessionSummary session={completedSession} onDismiss={dismissSummary} />
          ) : !item ? (
            <Text>No carpark selected.</Text>
          ) : (
            <View>
              {/* ── Carpark Info ── */}
              <Text style={styles.title}>{item.carpark_id}</Text>
              <Text style={styles.address}>{item.address}</Text>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Type</Text>
                <Text style={styles.infoValue}>{item.carpark_type}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Shaded</Text>
                <Text style={styles.infoValue}>{item.is_shaded ? "Yes" : "No"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Availability</Text>
                <Text style={styles.infoValue}>
                  {item.current_availability}/{item.total_lots} ({item.availability_status})
                </Text>
              </View>

              {/* ── Trends Chart (Past 24h / Forecast / Typical) ── */}
              <CarparkTrendsChart carparkId={item.carpark_id} />

              {/* ── Nearby Amenities ── */}
              <NearbyAmenities
                carparkId={item.carpark_id}
                onAmenityClick={onAmenityClick}
              />

              {/* ── Active Session Display ── */}
              {isActiveHere && (
                <View style={styles.activeContainer}>
                  <View style={styles.liveIndicator}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveText}>Session Active</Text>
                  </View>

                  <View style={styles.costDisplay}>
                    <Text style={styles.costAmount}>{formatCost(currentCost)}</Text>
                    <Text style={styles.costCaption}>current cost</Text>
                  </View>

                  <View style={styles.timerDisplay}>
                    <Text style={styles.timerValue}>{formatDuration(elapsed)}</Text>
                    <Text style={styles.costCaption}>elapsed</Text>
                  </View>

                  {currentRate && (
                    <Text style={styles.rateInfo}>
                      {formatCost(currentRate.ratePer30Min)}/30min — {rateBasisLabel(currentRate.rateBasis)}
                      {currentRate.dailyCap != null && ` (daily cap: ${formatCost(currentRate.dailyCap)})`}
                    </Text>
                  )}

                  {/* What-If Calculator */}
                  <WhatIfCalculator item={item} />

                  <Pressable onPress={handleEnd} style={styles.endBtn}>
                    <Text style={styles.endBtnText}>End Parking</Text>
                  </Pressable>
                </View>
              )}

              {/* ── Start Session Controls ── */}
              {!activeSession && item.short_term_parking?.toUpperCase() !== "NO" && (
                <View style={styles.startContainer}>
                  <Text style={styles.sectionTitle}>Start a parking session</Text>
                  <LotTypePicker selected={lotType} onSelect={setLotType} />

                  {/* Preview rate — prefer backend /rate endpoint,
                      fall back to client pricingEngine if unavailable */}
                  {(() => {
                    if (serverRate) {
                      return (
                        <Text style={styles.ratePreview}>
                          Current rate: {formatCost(serverRate.rate_per_30min)}/30min
                          {serverRate.daily_cap != null && ` (capped at ${formatCost(serverRate.daily_cap)}/day)`}
                        </Text>
                      );
                    }
                    const preview = getRate(
                      item.carpark_id,
                      lotType,
                      item.short_term_parking,
                      item.night_parking,
                      new Date(),
                    );
                    return (
                      <Text style={styles.ratePreview}>
                        Current rate: {formatCost(preview.ratePer30Min)}/30min
                        {preview.dailyCap != null && ` (capped at ${formatCost(preview.dailyCap)}/day)`}
                      </Text>
                    );
                  })()}

                  <Pressable onPress={handleStart} style={styles.primaryBtn}>
                    <Text style={styles.primaryBtnText}>Start Parking</Text>
                  </Pressable>
                </View>
              )}

              {hasActiveElsewhere && (
                <Text style={styles.elsewhereNotice}>
                  You have an active session at {activeSession!.carparkAddress}
                </Text>
              )}
            </View>
          )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    marginTop: "auto",
    backgroundColor: "white",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    minHeight: 300,
  },

  title: { fontSize: 18, fontWeight: "700", marginBottom: 2 },
  address: { fontSize: 14, color: "#64748b", marginBottom: 12 },

  infoRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  infoLabel: { color: "#64748b", fontSize: 13 },
  infoValue: { fontSize: 13, fontWeight: "500" },

  // Active session
  activeContainer: {
    marginTop: 16,
    backgroundColor: "#f0fdf4",
    borderRadius: 12,
    padding: 14,
  },
  liveIndicator: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  liveDot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: "#16a34a", marginRight: 6,
  },
  liveText: { fontSize: 13, fontWeight: "600", color: "#16a34a" },

  costDisplay: { alignItems: "center", marginBottom: 4 },
  costAmount: { fontSize: 32, fontWeight: "800", color: "#0f172a" },
  costCaption: { fontSize: 12, color: "#64748b" },

  timerDisplay: { alignItems: "center", marginBottom: 8 },
  timerValue: { fontSize: 18, fontWeight: "600", color: "#334155" },

  rateInfo: { fontSize: 12, color: "#64748b", textAlign: "center", marginBottom: 8 },

  endBtn: {
    backgroundColor: "#dc2626",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 8,
  },
  endBtnText: { color: "white", fontWeight: "700", fontSize: 15 },

  // Start session
  startContainer: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 14,
  },
  sectionTitle: { fontSize: 15, fontWeight: "600", marginBottom: 8 },

  lotPickerRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  lotPickerBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
  },
  lotPickerBtnActive: { borderColor: "#2563eb", backgroundColor: "#eff6ff" },
  lotPickerText: { fontSize: 14, color: "#64748b" },
  lotPickerTextActive: { color: "#2563eb", fontWeight: "600" },

  ratePreview: { fontSize: 12, color: "#64748b", marginBottom: 12 },

  primaryBtn: {
    backgroundColor: "#2563eb",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: { color: "white", fontWeight: "700", fontSize: 15 },

  elsewhereNotice: {
    marginTop: 12,
    fontSize: 13,
    color: "#9333ea",
    fontStyle: "italic",
    textAlign: "center",
  },

  topRightCloseBtn: {
    position: "absolute",
    top: 12,
    right: 12,
    zIndex: 10,
    backgroundColor: "rgba(255, 255, 255, 0.8)",
    borderRadius: 16,
    padding: 4,
  },

  // Session summary
  summaryContainer: {
    alignItems: "center",
    paddingVertical: 20,
    paddingHorizontal: 8,
  },
  summaryCheckCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#dcfce7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  summaryCheckMark: {
    fontSize: 28,
    color: "#16a34a",
    fontWeight: "700",
  },
  summaryTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  summaryCarpark: {
    fontSize: 14,
    color: "#475569",
    fontWeight: "500",
    textAlign: "center",
  },
  summaryCarparkId: {
    fontSize: 12,
    color: "#94a3b8",
    marginBottom: 16,
  },
  summaryCostHero: {
    alignItems: "center",
    backgroundColor: "#f0fdf4",
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 32,
    marginBottom: 16,
    width: "100%",
  },
  summaryCostLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  summaryCostAmount: {
    fontSize: 36,
    fontWeight: "900",
    color: "#16a34a",
  },
  summaryDetailsCard: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 10,
    width: "100%",
    marginBottom: 20,
  },
  summaryDetailItem: {
    flex: 1,
    alignItems: "center",
  },
  summaryDetailLabel: {
    fontSize: 11,
    color: "#94a3b8",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  summaryDetailValue: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  summaryDetailDivider: {
    width: 1,
    backgroundColor: "#e2e8f0",
    marginVertical: 2,
  },
  summaryDoneBtn: {
    backgroundColor: "#0f172a",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    width: "100%",
  },
  summaryDoneBtnText: {
    color: "white",
    fontWeight: "700",
    fontSize: 15,
  },

  // What-If
  whatIfContainer: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#d1fae5",
    paddingTop: 10,
  },
  whatIfTitle: { fontSize: 13, fontWeight: "600", color: "#334155", marginBottom: 8 },
  whatIfPresets: { flexDirection: "row", gap: 6, marginBottom: 8 },
  whatIfBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
  },
  whatIfBtnActive: { borderColor: "#f59e0b", backgroundColor: "#fffbeb" },
  whatIfBtnText: { fontSize: 12, color: "#64748b" },
  whatIfBtnTextActive: { color: "#d97706", fontWeight: "600" },
  whatIfResult: {
    backgroundColor: "#fffbeb",
    borderRadius: 8,
    padding: 10,
  },
  whatIfResultRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  whatIfResultLabel: { fontSize: 12, color: "#92400e" },
  whatIfResultValue: { fontSize: 13, color: "#92400e" },
});
