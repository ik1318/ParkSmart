import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Link, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { registerWithEmail, getApiError } from "../api/auth";

export function RegisterScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [emailBlurred, setEmailBlurred] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const passwordRules = useMemo(() => [
    { label: "At least 8 characters",     met: password.length >= 8 },
    { label: "One uppercase letter",       met: /[A-Z]/.test(password) },
    { label: "One lowercase letter",       met: /[a-z]/.test(password) },
    { label: "One number",                 met: /[0-9]/.test(password) },
    { label: "One special character",      met: /[^A-Za-z0-9]/.test(password) },
  ], [password]);

  const passwordValid = passwordRules.every((r) => r.met);

  const canSubmit = useMemo(() => {
    return name.trim().length > 0 && emailValid && passwordValid;
  }, [name, emailValid, passwordValid]);

  async function onSubmit() {
    if (!canSubmit || submitting) return;

    setFormError(null);
    setFormSuccess(null);
    setSubmitting(true);
    try {
      await registerWithEmail(name.trim(), email.trim().toLowerCase(), password);
      setFormSuccess("Account created successfully! Redirecting you to sign in...");
      setTimeout(() => router.replace("/login"), 1500);
    } catch (error) {
      setFormError(getApiError(error, "Registration failed. Please try again."));
    } finally {
      setSubmitting(false);
    }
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
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>Join us and find the best parking spots.</Text>
          </Animated.View>

          <Animated.View 
            entering={FadeInDown.delay(400).duration(800)}
            style={styles.form}
          >
            <View style={styles.inputContainer}>
              <Text style={styles.label}>Full Name</Text>
              <TextInput
                value={name}
                onChangeText={(v) => { setName(v); setFormError(null); }}
                placeholder="John Doe"
                placeholderTextColor="#64748b"
                style={styles.input}
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                value={email}
                onChangeText={(v) => { setEmail(v); setFormError(null); }}
                onBlur={() => setEmailBlurred(true)}
                placeholder="yours@example.com"
                placeholderTextColor="#64748b"
                autoCapitalize="none"
                keyboardType="email-address"
                style={[
                  styles.input,
                  emailBlurred && email.length > 0 && !emailValid && styles.inputError,
                ]}
              />
              {emailBlurred && email.length > 0 && !emailValid && (
                <Text style={styles.emailError}>Please enter a valid email address</Text>
              )}
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                onFocus={() => setPasswordTouched(true)}
                placeholder="Min 8 chars, uppercase, number, symbol"
                placeholderTextColor="#64748b"
                secureTextEntry
                style={[
                  styles.input,
                  passwordTouched && password.length > 0 && !passwordValid && styles.inputError,
                ]}
              />
              {passwordTouched && password.length > 0 && (
                <View style={styles.rulesContainer}>
                  {passwordRules.map((rule) => (
                    <View key={rule.label} style={styles.ruleRow}>
                      <Text style={rule.met ? styles.ruleIconMet : styles.ruleIconUnmet}>
                        {rule.met ? "✓" : "✗"}
                      </Text>
                      <Text style={rule.met ? styles.ruleLabelMet : styles.ruleLabelUnmet}>
                        {rule.label}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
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
              <Text style={styles.buttonText}>{submitting ? "Creating Account..." : "Create Account"}</Text>
            </Pressable>

            {formError && (
              <View style={styles.bannerError}>
                <Text style={styles.bannerErrorText}>⚠ {formError}</Text>
              </View>
            )}

            {formSuccess && (
              <View style={styles.bannerSuccess}>
                <Text style={styles.bannerSuccessText}>✓ {formSuccess}</Text>
              </View>
            )}

            <View style={styles.footer}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <Link href="/login" asChild>
                <Pressable>
                  <Text style={styles.linkText}>Sign In</Text>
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
  inputError: {
    borderColor: "#f87171",
  },
  emailError: {
    marginTop: 6,
    marginLeft: 4,
    fontSize: 12,
    color: "#f87171",
    fontWeight: "500",
  },
  rulesContainer: {
    marginTop: 10,
    paddingHorizontal: 4,
    gap: 5,
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  ruleIconMet: {
    fontSize: 13,
    color: "#4ade80",
    fontWeight: "700",
    width: 14,
  },
  ruleIconUnmet: {
    fontSize: 13,
    color: "#f87171",
    fontWeight: "700",
    width: 14,
  },
  ruleLabelMet: {
    fontSize: 13,
    color: "#4ade80",
  },
  ruleLabelUnmet: {
    fontSize: 13,
    color: "#94a3b8",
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
  bannerSuccess: {
    marginTop: 14,
    backgroundColor: "rgba(74, 222, 128, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(74, 222, 128, 0.35)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerSuccessText: {
    color: "#4ade80",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
});
