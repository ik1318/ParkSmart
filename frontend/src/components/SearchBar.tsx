import React from "react";
import { View, TextInput, StyleSheet, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

export function SearchBar({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (t: string) => void;
  onSubmit?: () => void;
}) {
  const colorScheme = useColorScheme() ?? "light";
  const themeColors = Colors[colorScheme];

  return (
    <View style={styles.container}>
      <View style={[
        styles.searchWrapper,
        { 
          backgroundColor: colorScheme === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f8fafc",
          borderColor: colorScheme === "dark" ? "#334155" : "#e2e8f0",
        }
      ]}>
        <Ionicons 
          name="search-outline" 
          size={20} 
          color={colorScheme === "dark" ? "#94a3b8" : "#64748b"} 
          style={styles.searchIcon}
        />
        
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="Search areas, carparks..."
          placeholderTextColor={colorScheme === "dark" ? "#64748b" : "#94a3b8"}
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          style={[styles.input, { color: themeColors.text }]}
        />

        {value.length > 0 && (
          <Pressable onPress={() => onChange("")} style={styles.clearButton}>
            <Ionicons 
              name="close-circle" 
              size={18} 
              color={colorScheme === "dark" ? "#475569" : "#cbd5e1"} 
            />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  searchWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 12,
    height: 52,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  searchIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    height: "100%",
  },
  clearButton: {
    padding: 4,
  },
});