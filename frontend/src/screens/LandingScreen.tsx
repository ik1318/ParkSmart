import React from "react";
import { Dimensions, StyleSheet, Text, View, Pressable, Image } from "react-native";
import { useRouter } from "expo-router";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";

import { useAuthStore } from "../store/useAuthStore";

const { width } = Dimensions.get("window");

export function LandingScreen() {
  const router = useRouter();
  const continueAsGuest = useAuthStore((state) => state.continueAsGuest);

  return (
    <View style={styles.container}>
      {/* Background Gradient */}
      <LinearGradient
        colors={["#0f172a", "#1e293b", "#0f172a"]}
        style={StyleSheet.absoluteFill}
      />
      
      <View style={styles.content}>
        <Animated.View 
          entering={FadeInUp.delay(200).duration(800)}
          style={styles.header}
        >
          <Text style={styles.title}>ParkSmart</Text>
          <Text style={styles.tagline}>Find your perfect spot, instantly.</Text>
        </Animated.View>

        <Animated.View 
          entering={FadeInDown.delay(400).duration(800)}
          style={styles.illustrationContainer}
        >
          {/* ParkSmart Logo */}
          <Image 
            source={require("../../assets/images/parksmart-logo.png")} 
            style={styles.logo}
            resizeMode="contain"
          />
        </Animated.View>

        <Animated.View 
          entering={FadeInDown.delay(600).duration(800)}
          style={styles.footer}
        >
          <Pressable 
            style={({ pressed }) => [styles.button, styles.primaryButton, pressed && styles.buttonPressed]}
            onPress={() => router.push("/register")}
          >
            <Text style={styles.buttonText}>Get Started</Text>
          </Pressable>

          <Pressable 
            style={({ pressed }) => [styles.button, styles.secondaryButton, pressed && styles.buttonPressed]}
            onPress={() => router.push("/login")}
          >
            <Text style={[styles.buttonText, styles.secondaryButtonText]}>Log In</Text>
          </Pressable>

          <Pressable 
            onPress={() => {
              continueAsGuest();
              router.replace("/");
            }}
            style={styles.guestLink}
          >
            <Text style={styles.guestText}>Continue as Guest</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 24,
    justifyContent: "space-between",
    alignItems: "center",
  },
  header: {
    marginTop: 80,
    alignItems: "center",
  },
  title: {
    fontSize: 48,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: -1,
  },
  tagline: {
    fontSize: 18,
    color: "#94a3b8",
    marginTop: 8,
    textAlign: "center",
  },
  illustrationContainer: {
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    width: 320,
    height: 320,
    shadowColor: "#38bdf8",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.5,
    shadowRadius: 32,
  },
  footer: {
    width: "100%",
    marginBottom: 40,
  },
  button: {
    width: "100%",
    height: 56,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },
  buttonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  primaryButton: {
    backgroundColor: "#38bdf8",
  },
  secondaryButton: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "#38bdf8",
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
  },
  secondaryButtonText: {
    color: "#38bdf8",
  },
  guestLink: {
    marginTop: 8,
    alignItems: "center",
  },
  guestText: {
    color: "#94a3b8",
    fontSize: 14,
    fontWeight: "500",
  },
});
