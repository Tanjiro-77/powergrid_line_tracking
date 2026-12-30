import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppPinLockOverlay } from '@/src/components/AppPinLockModal';
import { GridAlertHost } from '@/src/components/GridAlert';
import { GridToastHost } from '@/src/components/GridToast';
import { GridProvider, useGrid } from '@/src/context/GridContext';
import { SettingsProvider } from '@/src/context/SettingsContext';
import { ThemeProvider, useTheme } from '@/src/context/ThemeContext';
import { getSetting } from '@/src/db/database';

const GRIDTRACE_LOGO = require('../assets/icon.png');

function RootNavigator() {
  const { colors } = useTheme();
  const { ready } = useGrid();
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    if (!ready) return;
    getSetting('gridtrace_app_pin_v1')
      .then((val) => {
        if (val && val.trim().length > 0) setPinHash(val.trim());
        else setUnlocked(true);
      })
      .catch(() => setUnlocked(true));
  }, [ready]);

  if (!ready) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.bg }]}>
        <StatusBar style={colors.isDark ? 'light' : 'dark'} />
        <View
          style={[
            styles.logoCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
              borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
              shadowColor: colors.shadow,
            },
          ]}
        >
          <Image source={GRIDTRACE_LOGO} style={styles.logoImage} resizeMode="cover" />
        </View>
        <Text style={[styles.brandTitle, { color: colors.text }]}>GridTrace</Text>
        <Text style={[styles.brandSubtitle, { color: colors.textMuted }]}>
          POWERGRID Offline GIS
        </Text>
        <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={colors.isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
      {pinHash && !unlocked && (
        <AppPinLockOverlay
          expectedHash={pinHash}
          onUnlock={() => setUnlocked(true)}
        />
      )}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <SettingsProvider>
          <GridProvider>
            <RootNavigator />
            <GridAlertHost />
            <GridToastHost />
          </GridProvider>
        </SettingsProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  logoCard: {
    width: 96,
    height: 96,
    borderRadius: 24,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 10,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  brandSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.0,
    textTransform: 'uppercase',
    marginTop: 5,
  },
  spinner: {
    marginTop: 22,
  },
});
