import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useTheme } from '@/src/context/ThemeContext';
import { EarthReading } from '@/src/db/database';

interface EarthTrendChartProps {
  readings: EarthReading[];
}

const THRESHOLDS = [1, 2, 5, 10];

export function EarthTrendChart({ readings }: EarthTrendChartProps) {
  const { colors } = useTheme();
  const [thresholdOhm, setThresholdOhm] = useState(2);

  const ordered = useMemo(
    () => [...readings].sort((a, b) => a.createdAt - b.createdAt).slice(-14),
    [readings]
  );

  const stats = useMemo(() => {
    const dry = readings.filter((r) => r.soilCondition.toLowerCase().includes('dry'));
    const wet = readings.filter((r) => r.soilCondition.toLowerCase().includes('wet'));
    const avg = (arr: EarthReading[]) =>
      arr.length > 0 ? arr.reduce((s, x) => s + x.resistanceOhm, 0) / arr.length : null;
    const highCount = readings.filter((r) => r.resistanceOhm > thresholdOhm).length;
    return { dryAvg: avg(dry), wetAvg: avg(wet), highCount };
  }, [readings, thresholdOhm]);

  if (ordered.length === 0) return null;

  const maxOhm = Math.max(thresholdOhm * 1.25, ...ordered.map((r) => r.resistanceOhm), 1);
  const chartHeight = 110;
  const thresholdBottom = Math.min(chartHeight - 2, (thresholdOhm / maxOhm) * chartHeight);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>Resistance Trend (Ω)</Text>
          <Text style={[styles.sub, { color: colors.textMuted }]}>
            {stats.dryAvg !== null ? `Dry avg ${stats.dryAvg.toFixed(1)}Ω` : 'Dry —'} ·{' '}
            {stats.wetAvg !== null ? `Wet avg ${stats.wetAvg.toFixed(1)}Ω` : 'Wet —'} ·{' '}
            <Text style={{ color: stats.highCount > 0 ? '#FF3B30' : '#34C759', fontWeight: '800' }}>
              {stats.highCount} over {thresholdOhm}Ω
            </Text>
          </Text>
        </View>
      </View>

      <View style={styles.threshRow}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted }}>Limit:</Text>
        {THRESHOLDS.map((th) => {
          const active = th === thresholdOhm;
          return (
            <TouchableOpacity
              key={th}
              onPress={() => setThresholdOhm(th)}
              style={[
                styles.thChip,
                {
                  backgroundColor: active ? colors.primary : colors.surfaceAlt,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: active ? '#FFF' : colors.textSecondary }}>
                {th} Ω
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ height: chartHeight + 28, justifyContent: 'flex-end', position: 'relative' }}>
        <View
          pointerEvents="none"
          style={[
            styles.thresholdLine,
            { bottom: 26 + thresholdBottom, borderColor: '#FF9500' },
          ]}
        >
          <Text style={styles.thresholdTag}>{thresholdOhm}Ω</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ alignItems: 'flex-end', gap: 8, paddingHorizontal: 4, paddingTop: 6 }}
        >
          {ordered.map((r) => {
            const h = Math.max(6, (r.resistanceOhm / maxOhm) * chartHeight);
            const over = r.resistanceOhm > thresholdOhm;
            const isWet = r.soilCondition.toLowerCase().includes('wet');
            const barColor = over ? '#FF3B30' : isWet ? '#0A84FF' : '#34C759';
            return (
              <View key={r.id} style={styles.barCol}>
                <Text style={[styles.barVal, { color: over ? '#FF3B30' : colors.textSecondary }]}>
                  {r.resistanceOhm.toFixed(1)}
                </Text>
                <View
                  style={[
                    styles.bar,
                    { height: h, backgroundColor: barColor },
                  ]}
                />
                <Text style={[styles.barLoc, { color: colors.textMuted }]} numberOfLines={1}>
                  {r.locNo || '—'}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.legend}>
        <View style={styles.legItem}>
          <View style={[styles.dot, { backgroundColor: '#34C759' }]} />
          <Text style={[styles.legTxt, { color: colors.textMuted }]}>Dry OK</Text>
        </View>
        <View style={styles.legItem}>
          <View style={[styles.dot, { backgroundColor: '#0A84FF' }]} />
          <Text style={[styles.legTxt, { color: colors.textMuted }]}>Wet OK</Text>
        </View>
        <View style={styles.legItem}>
          <View style={[styles.dot, { backgroundColor: '#FF3B30' }]} />
          <Text style={[styles.legTxt, { color: colors.textMuted }]}>Above limit</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    marginBottom: 10,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 13.5, fontWeight: '800' },
  sub: { fontSize: 11.5, fontWeight: '600', marginTop: 2 },
  threshRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  thChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  thresholdLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    zIndex: 2,
  },
  thresholdTag: {
    position: 'absolute',
    right: 2,
    top: -13,
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FF9500',
  },
  barCol: { width: 32, alignItems: 'center', gap: 3 },
  barVal: { fontSize: 9.5, fontWeight: '800' },
  bar: { width: 18, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  barLoc: { fontSize: 9.5, fontWeight: '700', width: 32, textAlign: 'center' },
  legend: { flexDirection: 'row', gap: 12, marginTop: 2 },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legTxt: { fontSize: 10.5, fontWeight: '600' },
});
