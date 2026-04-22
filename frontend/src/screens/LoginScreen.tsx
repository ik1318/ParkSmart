import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Link, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { loginWithEmail, getApiError } from "../api/auth";
import { useAuthStore } from "../store/useAuthStore";

function isValidEmail(email: string) {
  return /\S+@\S+\.\S+/.test(email);
}

export function LoginScreen() {
  const router = useRouter();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const setToken = useAuthStore((state) => state.setToken);
  const continueAsGuest = useAuthStore((state) => state.continueAsGuest);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canSubmit = useMemo(() => {
    return isValidEmail(email.trim()) && password.length >= 8;
  }, [email, password]);

  async function onSubmit() {
    if (!canSubmit || submitting) return;

    setFormError(null);
    setSubmitting(true);
    try {
      const result = await loginWithEmail(email.trim().toLowerCase(), password);
      if (result.access_token) {
        setToken(result.access_token);
      } else {
        setAuthenticated(true);
      }
      // Removed Alert for a smoother transition to the app
      router.replace("/");
    } catch (error) {
      setFormError(getApiError(error, "Login failed. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  function onGuestEntry() {
    continueAsGuest();
    router.replace("/");
  }

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={["#0f172a", "#1e293b"]}
        style={StyleSheet.absoluteFill}
      />
      
      <KeyboardAvoidingView 
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <Animated.View 
            entering={FadeInUp.delay(200).duration(800)}
            style={styles.header}
          >
            <Text style={styles.title}>Welcome Back</Text>
            <Text style={styles.subtitle}>Sign in to access your dashboard.</Text>
          </Animated.View>

          <Animated.View 
            entering={FadeInDown.delay(400).duration(800)}
            style={styles.form}
          >
            <View style={styles.inputContainer}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                value={email}
                onChangeText={(v) => { setEmail(v); setFormError(null); }}
                placeholder="yours@example.com"
                placeholderTextColor="#64748b"
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={(v) => { setPassword(v); setFormError(null); }}
                placeholder="••••••••"
                placeholderTextColor="#64748b"
                secureTextEntry
                style={styles.input}
              />
            </View>

            <Pressable
              onPress={onSubmit}
              disabled={!canSubmit || submitting}
              style={({ pressed }) => [
                styles.button, 
                styles.primaryButton, 
                (!canSubmit || submitting) && styles.buttonDisabled,
                pressed && styles.buttonPressed
              ]}
            >
              <Text style={styles.buttonText}>{submitting ? "Signing in..." : "Sign In"}</Text>
            </Pressable>

            {formError && (
              <View style={styles.bannerError}>
                <Text style={styles.bannerErrorText}>⚠ {formError}</Text>
              </View>
            )}

            <View style={styles.dividerContainer}>
              <View style={styles.divider} />
              <Text style={styles.dividerText}>OR</Text>
              <View style={styles.divider} />
            </View>

            <Pressable 
              onPress={onGuestEntry} 
              style={({ pressed }) => [styles.button, styles.guestButton, pressed && styles.buttonPressed]}
            >
              <Text style={styles.guestButtonText}>Continue as Guest</Text>
            </Pressable>

            <View style={styles.footer}>
              <Text style={styles.footerText}>Don't have an account? </Text>
              <Link href="/register" asChild>
                <Pressable>
                  <Text style={styles.linkText}>Create Account</Text>
                </Pressable>
              </Link>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f172a",
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    justifyContent: "center",
  },
  header: {
    marginBottom: 40,
    alignItems: "center",
  },
  title: {
    fontSize: 32,
    fontWeight: "800",
    color: "#ffffff",
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 16,
    color: "#94a3b8",
    textAlign: "center",
  },
  form: {
    width: "100%",
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#cbd5e1",
    marginBottom: 8,
    marginLeft: 4,
  },
  input: {
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: "#ffffff",
    fontSize: 16,
  },
  button: {
    height: 56,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 10,
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  primaryButton: {
    backgroundColor: "#38bdf8",
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "700",
  },
  dividerContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 24,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  dividerText: {
    color: "#64748b",
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: "600",
  },
  guestButton: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  guestButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 32,
  },
  footerText: {
    color: "#94a3b8",
    fontSize: 14,
  },
  linkText: {
    color: "#38bdf8",
    fontSize: 14,
    fontWeight: "700",
  },
  bannerError: {
    marginTop: 14,
    backgroundColor: "rgba(248, 113, 113, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.35)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerErrorText: {
    color: "#f87171",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
});
