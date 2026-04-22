import React, { useMemo } from "react";
import { FlatList, Pressable, Text, View, StyleSheet, useWindowDimensions } from "react-native";
import { useParkingSessionStore, type ParkingSession } from "../store/useParkingSessionStore";

function formatDate(epoch: number): string {
  const d = new Date(epoch);
  return d.toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
}

function formatTime(epoch: number): string {
  return new Date(epoch).toLocaleTimeString("en-SG", { hour: "2-digit", minute: "2-digit" });
}

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function SessionItem({ session }: { session: ParkingSession }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.carparkId}>{session.carparkId}</Text>
        <Text style={styles.cost}>${session.totalCost.toFixed(2)}</Text>
      </View>
      <Text style={styles.address} numberOfLines={1}>{session.carparkAddress}</Text>
      <View style={styles.detailRow}>
        <Text style={styles.detail}>{formatDate(session.startTime)}</Text>
        <Text style={styles.detail}>
          {formatTime(session.startTime)} – {formatTime(session.endTime)}
        </Text>
        <Text style={styles.detail}>{formatDuration(session.durationMinutes)}</Text>
      </View>
    </View>
  );
}

export function SessionHistoryScreen({ onClose }: { onClose: () => void }) {
  const sessionHistory = useParkingSessionStore((s) => s.sessionHistory);
  const clearHistory = useParkingSessionStore((s) => s.clearHistory);

  const monthlySpend = useMemo(() => {
    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();
    return sessionHistory
      .filter((s) => {
        const d = new Date(s.startTime);
        return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
      })
      .reduce((sum, s) => sum + s.totalCost, 0);
  }, [sessionHistory]);

  const { width } = useWindowDimensions();
  const isWide = width > 600;

  return (
    <View style={[styles.container, isWide && { paddingHorizontal: (width - 480) / 2 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Parking History</Text>
        <Pressable onPress={onClose}>
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      </View>

      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>This month's spend</Text>
        <Text style={styles.summaryValue}>${monthlySpend.toFixed(2)}</Text>
        <Text style={styles.summaryCount}>
          {sessionHistory.length} session{sessionHistory.length !== 1 ? "s" : ""} total
        </Text>
      </View>

      <FlatList<ParkingSession>
        data={sessionHistory}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <SessionItem session={item} />}
        ListEmptyComponent={
          <Text style={styles.empty}>No parking sessions yet.</Text>
        }
        contentContainerStyle={{ paddingBottom: 20 }}
      />

      {sessionHistory.length > 0 && (
        <Pressable onPress={clearHistory} style={styles.clearBtn}>
          <Text style={styles.clearText}>Clear History</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc", padding: 16 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    paddingTop: 8,
  },
  title: { fontSize: 20, fontWeight: "700", color: "#0f172a" },
  closeText: { fontSize: 14, color: "#2563eb", fontWeight: "600" },

  summaryCard: {
    backgroundColor: "#eff6ff",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
    marginBottom: 16,
  },
  summaryLabel: { fontSize: 13, color: "#64748b" },
  summaryValue: { fontSize: 28, fontWeight: "800", color: "#1e40af", marginTop: 4 },
  summaryCount: { fontSize: 12, color: "#64748b", marginTop: 4 },

  card: {
    backgroundColor: "white",
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
  carparkId: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
  cost: { fontSize: 16, fontWeight: "700", color: "#16a34a" },
  address: { fontSize: 12, color: "#64748b", marginBottom: 6 },
  detailRow: { flexDirection: "row", justifyContent: "space-between" },
  detail: { fontSize: 12, color: "#94a3b8" },

  empty: { textAlign: "center", color: "#94a3b8", marginTop: 40, fontSize: 14 },

  clearBtn: {
    alignSelf: "center",
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  clearText: { color: "#dc2626", fontSize: 13, fontWeight: "600" },
});
