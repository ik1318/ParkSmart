import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet, ScrollView, Dimensions, Modal, TouchableWithoutFeedback } from "react-native";
import Slider from "@react-native-community/slider";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInUp, FadeOutUp, SlideInDown, SlideOutDown } from "react-native-reanimated";
import type { AvailabilityStatus, Carpark, LotType } from "../api/types";
import type { PriceMode } from "../store/useCarparksStore";
import { Colors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

type Props = {
  availability?: AvailabilityStatus;
  shadedOnly: boolean;
  carparkType?: Carpark["carpark_type"];
  lotType?: LotType;
  nightParkingOnly: boolean;
  freeParkingOnly: boolean;
  radiusKm: number;
  onChangeAvailability: (next?: AvailabilityStatus) => void;
  onToggleShadedOnly: () => void;
  onChangeType: (next?: Carpark["carpark_type"]) => void;
  onChangeLotType: (next?: LotType) => void;
  onToggleNightParking: () => void;
  onToggleFreeParking: () => void;
  onChangeRadius: (next: number) => void;
  priceMode: PriceMode;
  onChangePriceMode: (next: PriceMode) => void;
  priceWeight: number;
  proximityWeight: number;
  typeWeight: number;
  onChangePriceWeight: (next: number) => void;
  onChangeProximityWeight: (next: number) => void;
  onChangeTypeWeight: (next: number) => void;
  themeVariant?: "light" | "dark";
};

const RADIUS_OPTIONS = [0.5, 1, 2, 5] as const;
const DEFAULT_RADIUS_KM = 2;

const PRICE_OPTIONS: Array<{ value: PriceMode; label: string; icon?: keyof typeof Ionicons.glyphMap }> = [
  { value: "any", label: "Any price" },
  { value: "cheapest", label: "Cheapest first", icon: "trending-down" },
  { value: "under1", label: "Under $1/hr" },
  { value: "under2", label: "Under $2/hr" },
  { value: "under5", label: "Under $5/hr" },
];

export function FilterChips({
  availability,
  shadedOnly,
  carparkType,
  lotType,
  nightParkingOnly,
  freeParkingOnly,
  radiusKm,
  onChangeAvailability,
  onToggleShadedOnly,
  onChangeType,
  onChangeLotType,
  onToggleNightParking,
  onToggleFreeParking,
  onChangeRadius,
  priceMode,
  onChangePriceMode,
  priceWeight,
  proximityWeight,
  typeWeight,
  onChangePriceWeight,
  onChangeProximityWeight,
  onChangeTypeWeight,
  themeVariant,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const systemColorScheme = useColorScheme() ?? "light";
  const colorScheme = themeVariant ?? systemColorScheme;
  const themeColors = Colors[colorScheme];

  const activeCount = [
    availability !== undefined,
    shadedOnly,
    carparkType !== undefined,
    lotType !== undefined,
    nightParkingOnly,
    freeParkingOnly,
    radiusKm !== DEFAULT_RADIUS_KM,
    priceMode !== "any",
    priceWeight !== 0.33,
    proximityWeight !== 0.33,
    typeWeight !== 0.34,
  ].filter(Boolean).length;

  return (
    <View style={styles.container}>
      {/* Filter Toggle Button */}
      <Pressable 
        onPress={() => setIsOpen(!isOpen)}
        style={({ pressed }) => [
          styles.filterButton,
          { 
            backgroundColor: colorScheme === "dark" ? "rgba(255, 255, 255, 0.05)" : "#fff",
            borderColor: isOpen ? "#38bdf8" : (colorScheme === "dark" ? "#334155" : "#e2e8f0"),
          },
          pressed && styles.buttonPressed
        ]}
      >
        <View style={styles.buttonContent}>
          <Ionicons 
            name={isOpen ? "options" : "options-outline"} 
            size={20} 
            color={isOpen ? "#38bdf8" : (colorScheme === "dark" ? "#94a3b8" : "#64748b")} 
          />
          <Text style={[
            styles.buttonText, 
            { color: isOpen ? "#38bdf8" : themeColors.text }
          ]}>
            Filters {activeCount > 0 ? `(${activeCount})` : ""}
          </Text>
        </View>
        <Ionicons 
          name={isOpen ? "chevron-up" : "chevron-down"} 
          size={18} 
          color={colorScheme === "dark" ? "#475569" : "#cbd5e1"} 
        />
      </Pressable>

      {/* Floating Dropdown Modal */}
      <Modal
        visible={isOpen}
        transparent={true}
        animationType="none"
        onRequestClose={() => setIsOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsOpen(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <Animated.View 
                entering={SlideInDown.duration(400)}
                exiting={SlideOutDown.duration(300)}
                style={[
                  styles.bottomSheet,
                  { 
                    backgroundColor: colorScheme === "dark" ? "#1e293b" : "#fff",
                  }
                ]}
              >
                <View style={[styles.handle, { backgroundColor: colorScheme === "dark" ? "#334155" : "#e2e8f0" }]} />
                
                <View style={styles.sheetHeader}>
                  <Text style={[styles.sheetTitle, { color: themeColors.text }]}>Filters</Text>
                  <Pressable onPress={() => setIsOpen(false)} style={styles.closeButton}>
                    <Ionicons name="close" size={24} color={themeColors.text} />
                  </Pressable>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
                  {/* Category: Availability */}
                  <FilterSection title="Availability" themeVariant={colorScheme}>
                    <Checkbox label="All" checked={!availability} onPress={() => onChangeAvailability(undefined)} themeVariant={colorScheme} />
                    <Checkbox label="Available" checked={availability === "Available"} onPress={() => onChangeAvailability("Available")} themeVariant={colorScheme} />
                    <Checkbox label="Limited" checked={availability === "Limited"} onPress={() => onChangeAvailability("Limited")} themeVariant={colorScheme} />
                    <Checkbox label="Full" checked={availability === "Full"} onPress={() => onChangeAvailability("Full")} themeVariant={colorScheme} />
                  </FilterSection>

                  <View style={styles.separator} />

                  {/* Category: Carpark Type */}
                  <FilterSection title="Carpark Type" themeVariant={colorScheme}>
                    <Checkbox label="All" checked={!carparkType} onPress={() => onChangeType(undefined)} themeVariant={colorScheme} />
                    <Checkbox label="Multi-storey" checked={carparkType === "Multi-storey"} onPress={() => onChangeType("Multi-storey")} themeVariant={colorScheme} />
                    <Checkbox label="Surface" checked={carparkType === "Surface"} onPress={() => onChangeType("Surface")} themeVariant={colorScheme} />
                    <Checkbox label="Basement" checked={carparkType === "Basement"} onPress={() => onChangeType("Basement")} themeVariant={colorScheme} />
                  </FilterSection>

                  <View style={styles.separator} />

                  {/* Category: Price (horizontal scroll) */}
                  <View style={styles.section}>
                    <Text style={[styles.sectionTitle, { color: colorScheme === "dark" ? "#94a3b8" : "#64748b" }]}>
                      Price
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.priceScrollContent}
                    >
                      {PRICE_OPTIONS.map((opt) => {
                        const active = priceMode === opt.value;
                        return (
                          <Pressable
                            key={opt.value}
                            onPress={() => onChangePriceMode(opt.value)}
                            style={[
                              styles.priceChip,
                              {
                                backgroundColor: active
                                  ? "#38bdf8"
                                  : colorScheme === "dark"
                                  ? "#0f172a"
                                  : "#f1f5f9",
                                borderColor: active
                                  ? "#38bdf8"
                                  : colorScheme === "dark"
                                  ? "#334155"
                                  : "#e2e8f0",
                              },
                            ]}
                          >
                            {opt.icon ? (
                              <Ionicons
                                name={opt.icon}
                                size={14}
                                color={active ? "#0f172a" : colorScheme === "dark" ? "#94a3b8" : "#64748b"}
                              />
                            ) : null}
                            <Text
                              style={[
                                styles.priceChipText,
                                {
                                  color: active
                                    ? "#0f172a"
                                    : colorScheme === "dark"
                                    ? "#e2e8f0"
                                    : "#334155",
                                },
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </View>

                  <View style={styles.separator} />

                  {/* Category: Lot Type */}
                  <FilterSection title="Lot Type" themeVariant={colorScheme}>
                    <Checkbox label="All" checked={!lotType} onPress={() => onChangeLotType(undefined)} themeVariant={colorScheme} />
                    <Checkbox label="Car (C)" checked={lotType === "C"} onPress={() => onChangeLotType("C")} themeVariant={colorScheme} />
                    <Checkbox label="Heavy (H)" checked={lotType === "H"} onPress={() => onChangeLotType("H")} themeVariant={colorScheme} />
                    <Checkbox label="Motorcycle (Y)" checked={lotType === "Y"} onPress={() => onChangeLotType("Y")} themeVariant={colorScheme} />
                  </FilterSection>

                  <View style={styles.separator} />

                  {/* Category: Radius */}
                  <FilterSection title="Search Radius" themeVariant={colorScheme}>
                    {RADIUS_OPTIONS.map((km) => (
                      <Checkbox
                        key={km}
                        label={`${km} km`}
                        checked={radiusKm === km}
                        onPress={() => onChangeRadius(km)}
                        themeVariant={colorScheme}
                      />
                    ))}
                  </FilterSection>

                  <View style={styles.separator} />

                  {/* Category: Ranking weights */}
                  <FilterSection title="Ranking weights" themeVariant={colorScheme}>
                    <WeightSlider
                      label="Price"
                      value={priceWeight}
                      onValueChange={onChangePriceWeight}
                      themeVariant={colorScheme}
                    />
                    <WeightSlider
                      label="Proximity"
                      value={proximityWeight}
                      onValueChange={onChangeProximityWeight}
                      themeVariant={colorScheme}
                    />
                    <WeightSlider
                      label="Type"
                      value={typeWeight}
                      onValueChange={onChangeTypeWeight}
                      themeVariant={colorScheme}
                    />
                    <Text style={[styles.weightCaption, { color: colorScheme === "dark" ? "#94a3b8" : "#64748b" }]}>Values are normalized during scoring.</Text>
                  </FilterSection>

                  <View style={styles.separator} />

                  {/* Category: Features */}
                  <FilterSection title="Features" themeVariant={colorScheme}>
                    <Checkbox label="Shaded Only" checked={shadedOnly} onPress={onToggleShadedOnly} themeVariant={colorScheme} />
                    <Checkbox label="Night parking" checked={nightParkingOnly} onPress={onToggleNightParking} themeVariant={colorScheme} />
                    <Checkbox label="Free parking" checked={freeParkingOnly} onPress={onToggleFreeParking} themeVariant={colorScheme} />
                  </FilterSection>

                  {/* Footer Actions */}
                  <View style={styles.footer}>
                    <Pressable
                      onPress={() => {
                        onChangeAvailability(undefined);
                        onChangeType(undefined);
                        onChangeLotType(undefined);
                        onChangeRadius(DEFAULT_RADIUS_KM);
                        onChangePriceMode("any");
                        onChangePriceWeight(0.33);
                        onChangeProximityWeight(0.33);
                        onChangeTypeWeight(0.34);
                        if (shadedOnly) onToggleShadedOnly();
                        if (nightParkingOnly) onToggleNightParking();
                        if (freeParkingOnly) onToggleFreeParking();
                      }}
                      style={styles.resetBtn}
                    >
                      <Text style={styles.resetBtnText}>Reset All</Text>
                    </Pressable>
                    
                    <Pressable 
                      onPress={() => setIsOpen(false)}
                      style={styles.applyBtn}
                    >
                      <Text style={styles.applyBtnText}>Apply Filters</Text>
                    </Pressable>
                  </View>
                </ScrollView>
              </Animated.View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

function FilterSection({ title, children, themeVariant }: { title: string; children: React.ReactNode; themeVariant?: "light" | "dark" }) {
  const systemColorScheme = useColorScheme() ?? "light";
  const colorScheme = themeVariant ?? systemColorScheme;
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colorScheme === "dark" ? "#94a3b8" : "#64748b" }]}>
        {title}
      </Text>
      <View style={styles.checkboxGrid}>
        {children}
      </View>
    </View>
  );
}

function Checkbox({ label, checked, onPress, themeVariant }: { label: string; checked: boolean; onPress: () => void; themeVariant?: "light" | "dark" }) {
  const systemColorScheme = useColorScheme() ?? "light";
  const colorScheme = themeVariant ?? systemColorScheme;
  const themeColors = Colors[colorScheme];

  return (
    <Pressable onPress={onPress} style={styles.checkboxContainer}>
      <View style={[
        styles.checkbox,
        { 
          borderColor: checked ? "#38bdf8" : (colorScheme === "dark" ? "#475569" : "#cbd5e1"),
          backgroundColor: checked ? "#38bdf8" : "transparent"
        }
      ]}>
        {checked && <Ionicons name="checkmark" size={14} color="#0f172a" />}
      </View>
      <Text style={[
        styles.checkboxLabel, 
        { color: checked ? themeColors.text : (colorScheme === "dark" ? "#94a3b8" : "#64748b") }
      ]}>
        {label}
      </Text>
    </Pressable>
  );
}

function WeightSlider({
  label,
  value,
  onValueChange,
  themeVariant,
}: {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
  themeVariant?: "light" | "dark";
}) {
  const systemColorScheme = useColorScheme() ?? "light";
  const colorScheme = themeVariant ?? systemColorScheme;
  const themeColors = Colors[colorScheme];

  return (
    <View style={styles.sliderRow}>
      <View style={styles.sliderLabelRow}>
        <Text style={[styles.sliderLabel, { color: themeColors.text }]}>{label}</Text>
        <Text style={[styles.sliderValue, { color: themeColors.text }]}>{value.toFixed(2)}</Text>
      </View>
      <Slider
        style={styles.slider}
        minimumValue={0}
        maximumValue={1}
        step={0.01}
        value={value}
        minimumTrackTintColor="#38bdf8"
        maximumTrackTintColor={colorScheme === "dark" ? "#475569" : "#e2e8f0"}
        thumbTintColor="#0f172a"
        onValueChange={onValueChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  filterButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 16,
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "700",
    marginLeft: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "flex-end",
  },
  bottomSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: 30,
    maxHeight: "80%",
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginTop: 12,
    marginBottom: 20,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: "800",
  },
  closeButton: {
    padding: 4,
  },
  scrollContent: {
    paddingBottom: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 16,
  },
  checkboxGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  checkboxContainer: {
    flexDirection: "row",
    alignItems: "center",
    width: "47%",
    marginBottom: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  checkboxLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  priceScrollContent: {
    flexDirection: "row",
    gap: 8,
    paddingRight: 8,
  },
  priceChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  sliderRow: {
    width: "100%",
    gap: 10,
    marginBottom: 16,
  },
  sliderLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sliderLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  sliderValue: {
    fontSize: 13,
    fontWeight: "600",
  },
  slider: {
    width: "100%",
    height: 40,
  },
  weightCaption: {
    fontSize: 12,
    marginTop: 4,
  },
  priceChipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  separator: {
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    width: "100%",
    marginBottom: 24,
  },
  footer: {
    flexDirection: "row",
    gap: 12,
    marginTop: 10,
  },
  resetBtn: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#f43f5e",
  },
  resetBtnText: {
    color: "#f43f5e",
    fontWeight: "700",
    fontSize: 16,
  },
  applyBtn: {
    flex: 2,
    height: 52,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#38bdf8",
  },
  applyBtnText: {
    color: "#0f172a",
    fontWeight: "700",
    fontSize: 16,
  },
});
