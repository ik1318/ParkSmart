import { Redirect, Tabs } from 'expo-router';
import React from 'react';

import { HapticTab } from '@/components/haptic-tab';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAuthStore } from '@/src/store/useAuthStore';
import { View } from 'react-native';

function TabIcon({
  name,
  color,
  focused,
  activeColor,
}: {
  name: React.ComponentProps<typeof IconSymbol>['name'];
  color: string;
  focused: boolean;
  activeColor: string;
}) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <IconSymbol size={24} name={name} color={color} />
      <View
        style={{
          marginTop: 3,
          width: 5,
          height: 5,
          borderRadius: 999,
          backgroundColor: focused ? activeColor : 'transparent',
        }}
      />
    </View>
  );
}

export default function TabLayout() {
  const colorScheme = useColorScheme() ?? 'light';
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const canAccessApp = isAuthenticated || isGuest;

  if (!canAccessApp) {
    return <Redirect href="/landing" />;
  }

  const isDark = colorScheme === 'dark';
  const activeTint = Colors[colorScheme].tint;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: activeTint,
        tabBarInactiveTintColor: isDark ? '#94a3b8' : '#64748b',
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarStyle: {
          // Taller bar with clear background so tabs feel distinct
          height: 64,
          paddingBottom: 8,
          paddingTop: 8,
          backgroundColor: isDark ? '#0f172a' : '#ffffff',
          borderTopWidth: 1,
          borderTopColor: isDark ? '#1e293b' : '#e2e8f0',
          // Strong shadow to lift the bar off the map
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: isDark ? 0.4 : 0.08,
          shadowRadius: 8,
          elevation: 12,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.3,
        },
        // Draw vertical separators between the three tabs (Home | Explore | Profile)
        tabBarBackground: () => (
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              backgroundColor: isDark ? '#0f172a' : '#ffffff',
            }}>
            <View style={{ flex: 1 }} />
            {/* Divider between Home and Explore */}
            <View
              style={{
                width: 1,
                marginVertical: 12,
                backgroundColor: isDark ? '#1e293b' : '#e2e8f0',
              }}
            />
            <View style={{ flex: 1 }} />
            {/* Divider between Explore and Profile */}
            <View
              style={{
                width: 1,
                marginVertical: 12,
                backgroundColor: isDark ? '#1e293b' : '#e2e8f0',
              }}
            />
            <View style={{ flex: 1 }} />
          </View>
        ),
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="house.fill" color={color} focused={focused} activeColor={activeTint} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="paperplane.fill" color={color} focused={focused} activeColor={activeTint} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="person.fill" color={color} focused={focused} activeColor={activeTint} />
          ),
        }}
      />
    </Tabs>
  );
}
