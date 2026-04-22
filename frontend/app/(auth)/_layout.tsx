import React from "react";
import { Redirect, Stack } from "expo-router";
import { useAuthStore } from "../../src/store/useAuthStore";

export default function AuthLayout() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const canAccessApp = isAuthenticated || isGuest;

  if (canAccessApp) {
    return <Redirect href="/" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
    </Stack>
  );
}
