import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import { LatLng } from '@/src/types/grid';
import { bearingDegrees, bearingToCompass, formatDistance, haversineMeters } from '@/src/utils/geo';

interface WalkToTowerHudProps {
  userLocation: LatLng | null;
  accuracyM?: number | null;
  target: LatLng;
  targetLabel: string;
  onClose: () => void;
}

export function WalkToTowerHud({
  userLocation,
  accuracyM,
  target,
  targetLabel,
  onClose,
}: WalkToTowerHudProps) {
  const { colors } = useTheme();
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let active = true;
    Location.watchHeadingAsync((h) => {
      if (!active) return;
      const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
      if (Number.isFinite(deg)) setHeadingDeg(deg);
    })
      .then((s) => {
        if (active) sub = s;
        else s.remove();
      })
      .catch(() => {
        // Device may lack magnetometer; fall back to static bearing arrow
      });
    return () => {
      active = false;
      sub?.remove();
    };
  }, []);

  if (!userLocation) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.isDark ? 'rgba(28,28,30,0.88)' : 'rgba(255,255,255,0.92)',
            borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
          },
        ]}
      >
        <Ionicons name="navigate-circle-outline" size={22} color="#FF9500" />
        <Text style={[styles.waitText, { color: colors.text }]} numberOfLines={1}>
          Waiting for GPS fix to guide to {targetLabel}…
        </Text>
        <TouchableOpacity onPress={onClose} hitSlop={8}>
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    );
  }

  const distM = haversineMeters(userLocation, target);
  const brng = bearingDegrees(userLocation, target);
  const compass = bearingToCompass(brng);
  const arrowAngle = headingDeg !== null ? (brng - headingDeg + 360) % 360 : brng;
  const isClose = distM <= 40;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.isDark ? 'rgba(28,28,30,0.90)' : 'rgba(255,255,255,0.94)',
          borderColor: isClose ? '#34C759' : colors.isDark ? colors.glassRim : colors.glassOuter,
        },
      ]}
    >
      <View
        style={[
          styles.compassCircle,
          {
            backgroundColor: isClose ? 'rgba(52,199,89,0.2)' : 'rgba(10,132,255,0.18)',
            borderColor: isClose ? '#34C759' : '#0A84FF',
          },
        ]}
      >
        <Ionicons
          name="arrow-up"
          size={22}
          color={isClose ? '#34C759' : '#0A84FF'}
          style={{ transform: [{ rotate: `${arrowAngle.toFixed(0)}deg` }] }}
        />
      </View>

      <View style={styles.meta}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {formatDistance(distM)} · {Math.round(brng)}° {compass}
        </Text>
        <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={1}>
          {targetLabel}
          {accuracyM ? ` · GPS ±${Math.round(accuracyM)}m` : ''}
          {headingDeg === null ? ' · N-up' : ' · Live compass'}
        </Text>
      </View>

      <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={8}>
        <Ionicons name="close" size={18} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderCurve: 'continuous',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  compassCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  waitText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
