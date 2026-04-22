import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Carpark } from "../api/types";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

const SUCCESS_GREEN = "#16a34a";
const WARNING_AMBER = "#f59e0b";

export function CarparkCard({
  item,
  isBest,
  onPress,
}: {
  item: Carpark;
  isBest?: boolean;
  onPress?: () => void;
}) {
  const colorScheme = useColorScheme() ?? "light";
  const themeColors = Colors[colorScheme];
  const isDark = colorScheme === "dark";

  const statusColor =
    item.availability_status === "Available" ? SUCCESS_GREEN : WARNING_AMBER;
  const mutedText = isDark ? "#94a3b8" : "#64748b";
  const borderColor = isBest
    ? (isDark ? "#38bdf8" : "#0ea5e9")
    : (isDark ? "rgba(255,255,255,0.08)" : "#e2e8f0");

  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
      <View
        style={{
          borderWidth: 1,
          borderColor,
          borderRadius: 16,
          paddingHorizontal: 16,
          paddingVertical: 14,
          backgroundColor: isDark ? "rgba(255,255,255,0.04)" : "#fff",
          shadowColor: "#0f172a",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.25 : 0.06,
          shadowRadius: 6,
          elevation: 2,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={{
                fontWeight: "800",
                color: themeColors.text,
                fontSize: 18,
                letterSpacing: 0.3,
                marginBottom: 2,
              }}
              numberOfLines={1}
            >
              {item.carpark_id}
              {isBest ? " ✦" : ""}
            </Text>
            <Text
              style={{ color: mutedText, fontSize: 13, lineHeight: 18 }}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {item.address}
            </Text>
          </View>
          {typeof item.estimated_total_cost === "number" && (
            <View
              style={{
                backgroundColor: isDark ? "rgba(14,165,233,0.18)" : "#e0f2fe",
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={{ color: isDark ? "#7dd3fc" : "#0369a1", fontWeight: "800", fontSize: 12 }}>
                ${(item.estimated_total_cost / 2).toFixed(2)}/hr
              </Text>
            </View>
          )}
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            marginTop: 10,
          }}
        >
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              backgroundColor: statusColor,
            }}
          />
          <Text style={{ color: statusColor, fontWeight: "700", fontSize: 13 }}>
            {item.availability_status}
          </Text>
          <Text style={{ color: mutedText, fontSize: 13 }}>
            · {item.current_availability}/{item.total_lots} lots
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
