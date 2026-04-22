import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, StyleSheet, useWindowDimensions } from "react-native";
import { useParkingSessionStore } from "../store/useParkingSessionStore";

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function ActiveSessionBar({ onPress }: { onPress: () => void }) {
  const activeSession = useParkingSessionStore((s) => s.activeSession);
  const currentCost = useParkingSessionStore((s) => s.currentCost);
  const updateCost = useParkingSessionStore((s) => s.updateCost);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!activeSession) return;
    const tick = () => {
      setElapsed(Date.now() - activeSession.startTime);
      updateCost();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeSession, updateCost]);

  const { width } = useWindowDimensions();
  const isWide = width > 600;

  if (!activeSession) return null;

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.bar,
        isWide && { maxWidth: 480, alignSelf: "center", borderRadius: 14, bottom: 8 },
      ]}
    >
      <View style={styles.left}>
        <View style={styles.dot} />
        <View>
          <Text style={styles.address} numberOfLines={1}>
            {activeSession.carparkAddress}
          </Text>
          <Text style={styles.timer}>{formatElapsed(elapsed)}</Text>
        </View>
      </View>
      <Text style={styles.cost}>${currentCost.toFixed(2)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0f172a",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 12,
  },
  left: { flexDirection: "row", alignItems: "center", flex: 1 },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#4ade80",
    marginRight: 10,
  },
  address: { color: "#e2e8f0", fontSize: 13, fontWeight: "500", maxWidth: 200 },
  timer: { color: "#94a3b8", fontSize: 12, marginTop: 2 },
  cost: { color: "#4ade80", fontSize: 22, fontWeight: "800" },
});
