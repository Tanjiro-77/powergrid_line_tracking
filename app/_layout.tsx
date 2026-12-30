import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { GridAlertHost } from '@/src/components/GridAlert';
import { GridToastHost } from '@/src/components/GridToast';
import { GridProvider, useGrid } from '@/src/context/GridContext';
import { SettingsProvider } from '@/src/context/SettingsContext';
import { ThemeProvider, useTheme } from '@/src/context/ThemeContext';

const GRIDTRACE_LOGO = require('../assets/icon.png');

function RootNavigator() {
  const { colors } = useTheme();
  const { ready } = useGrid();

  if (!ready) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.bg }]}>
        <StatusBar style={colors.isDark ? 'light' : 'dark'} />
        <View
          style={[
            styles.logoCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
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
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 8,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  brandSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  spinner: {
    marginTop: 22,
  },
});
