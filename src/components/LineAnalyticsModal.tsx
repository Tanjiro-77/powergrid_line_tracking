import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showGridToast } from '@/src/components/GridToast';
import { PATROL_STATUS_LIST, PATROL_STATUS_META } from '@/src/constants/theme';
import { useTheme } from '@/src/context/ThemeContext';
import { getPatrolLogs, getTowersForLine } from '@/src/db/database';
import { PatrolLog, PatrolStatus, Tower, TransmissionLine } from '@/src/types/grid';
import { haversineMeters } from '@/src/utils/geo';

export interface LineAnalyticsModalProps {
  visible: boolean;
  line: TransmissionLine | null;
  onClose: () => void;
  onLocateTower?: (tower: Tower) => void;
}

type QualityFilter = 'all' | 'type' | 'foundation' | 'elevation';

interface SpanStat {
  meters: number;
  label: string;
}

interface CountPill {
  label: string;
  count: number;
}

interface QualityFlag {
  tower: Tower;
  missingType: boolean;
  missingFoundation: boolean;
  missingElevation: boolean;
}

interface LineAnalyticsSummary {
  totalLengthKm: number;
  totalFeatures: number;
  towerCount: number;
  angleCount: number;
  substationCount: number;
  crossingCount: number;
  spanCount: number;
  avgSpanM: number | null;
  maxSpan: SpanStat | null;
  minSpan: SpanStat | null;
  minElevationM: number | null;
  maxElevationM: number | null;
  elevationCount: number;
  towerTypes: CountPill[];
  hiddenTowerTypeCount: number;
  extensions: CountPill[];
  hiddenExtensionCount: number;
  totalLogs: number;
  okLogs: number;
  issueLogs: number;
  okPercent: number;
  issuePercent: number;
  statusCounts: Record<PatrolStatus, number>;
  checkedTowerCount: number;
  missingTypeCount: number;
  missingFoundationCount: number;
  missingElevationCount: number;
  flaggedTowers: QualityFlag[];
}

const PATROL_SHORT_LABELS: Record<PatrolStatus, string> = {
  OK: 'OK',
  'Tripping/Flashover': 'Tripping',
  'RoW/Tree': 'RoW/Tree',
  Foundation: 'Foundation',
  'Insulator/Hardware': 'Insulator',
  'Crossing Check': 'Crossing Check',
};

const MAX_PILLS = 10;
const MAX_FLAGGED_ROWS = 30;

function formatExtensionLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number.parseFloat(trimmed);
    if (Number.isFinite(num)) {
      const sign = num < 0 ? '' : '+';
      const valStr = Number.isInteger(num) ? String(num) : num.toFixed(1);
      return `${sign}${valStr} m`;
    }
  }
  return trimmed;
}

function formatTowerLabel(tower: Tower): string {
  const loc = tower.locNo.trim();
  if (loc) return loc;
  return tower.name.trim() || `#${tower.seqIndex + 1}`;
}

function computeAnalytics(
  line: TransmissionLine,
  towers: Tower[],
  logs: PatrolLog[]
): LineAnalyticsSummary {
  let towerCount = 0;
  let angleCount = 0;
  let substationCount = 0;
  let crossingCount = 0;

  const typeMap = new Map<string, number>();
  const extMap = new Map<string, number>();
  const elevations: number[] = [];

  for (const t of towers) {
    if (t.category === 'angle_point') angleCount++;
    else if (t.category === 'substation') substationCount++;
    else if (t.category === 'crossing') crossingCount++;
    else towerCount++;

    const rawType = t.towerType.trim();
    if (rawType) {
      const normType = rawType.toUpperCase();
      typeMap.set(normType, (typeMap.get(normType) ?? 0) + 1);
    }

    const formattedExt = formatExtensionLabel(t.extension);
    if (formattedExt) {
      extMap.set(formattedExt, (extMap.get(formattedExt) ?? 0) + 1);
    }

    if (t.elevationM !== null && Number.isFinite(t.elevationM)) {
      elevations.push(t.elevationM);
    }
  }

  // Span calculations: prefer stored spanPrevM; fallback to Haversine along non-crossing sequence
  const mainTowers = towers
    .filter((t) => t.category !== 'crossing')
    .sort((a, b) => a.seqIndex - b.seqIndex);

  const spanStats: SpanStat[] = [];
  for (let i = 0; i < mainTowers.length; i++) {
    const cur = mainTowers[i];
    if (cur.spanPrevM !== null && Number.isFinite(cur.spanPrevM) && cur.spanPrevM > 0) {
      const prev = i > 0 ? mainTowers[i - 1] : null;
      spanStats.push({
        meters: cur.spanPrevM,
        label: prev ? `${formatTowerLabel(prev)}→${formatTowerLabel(cur)}` : formatTowerLabel(cur),
      });
    } else if (i > 0) {
      const prev = mainTowers[i - 1];
      const computedM = Math.round(
        haversineMeters(
          { latitude: prev.latitude, longitude: prev.longitude },
          { latitude: cur.latitude, longitude: cur.longitude }
        )
      );
      if (computedM > 0) {
        spanStats.push({
          meters: computedM,
          label: `${formatTowerLabel(prev)}→${formatTowerLabel(cur)}`,
        });
      }
    }
  }

  let avgSpanM: number | null = null;
  let maxSpan: SpanStat | null = null;
  let minSpan: SpanStat | null = null;
  let fallbackLenKm = 0;

  if (spanStats.length > 0) {
    let totalM = 0;
    maxSpan = spanStats[0];
    minSpan = spanStats[0];
    for (const s of spanStats) {
      totalM += s.meters;
      if (s.meters > maxSpan.meters) maxSpan = s;
      if (s.meters < minSpan.meters) minSpan = s;
    }
    avgSpanM = Math.round(totalM / spanStats.length);
    fallbackLenKm = totalM / 1000;
  }

  const totalLengthKm =
    line.totalLengthKm > 0 ? line.totalLengthKm : Number(fallbackLenKm.toFixed(2));

  const minElevationM = elevations.length > 0 ? Math.min(...elevations) : null;
  const maxElevationM = elevations.length > 0 ? Math.max(...elevations) : null;

  const sortedTypes = Array.from(typeMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const sortedExts = Array.from(extMap.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const statusCounts: Record<PatrolStatus, number> = {
    OK: 0,
    'Tripping/Flashover': 0,
    'RoW/Tree': 0,
    Foundation: 0,
    'Insulator/Hardware': 0,
    'Crossing Check': 0,
  };
  for (const log of logs) {
    if (log.status in statusCounts) {
      statusCounts[log.status]++;
    }
  }
  const totalLogs = logs.length;
  const okLogs = statusCounts.OK;
  const issueLogs = totalLogs - okLogs;
  const okPercent = totalLogs > 0 ? Math.round((okLogs / totalLogs) * 100) : 0;
  const issuePercent = totalLogs > 0 ? 100 - okPercent : 0;

  // Data quality check targets tower/angle_point pins; if none exist, inspect all records
  const structuralTowers = towers.filter(
    (t) => t.category === 'tower' || t.category === 'angle_point'
  );
  const checkPool = structuralTowers.length > 0 ? structuralTowers : towers;

  let missingTypeCount = 0;
  let missingFoundationCount = 0;
  let missingElevationCount = 0;
  const flaggedTowers: QualityFlag[] = [];

  for (const t of checkPool) {
    const missingType = !t.towerType.trim();
    const missingFoundation = !t.foundationType.trim();
    const missingElevation = t.elevationM === null || !Number.isFinite(t.elevationM);

    if (missingType) missingTypeCount++;
    if (missingFoundation) missingFoundationCount++;
    if (missingElevation) missingElevationCount++;

    if (missingType || missingFoundation || missingElevation) {
      flaggedTowers.push({ tower: t, missingType, missingFoundation, missingElevation });
    }
  }

  return {
    totalLengthKm,
    totalFeatures: towers.length,
    towerCount,
    angleCount,
    substationCount,
    crossingCount,
    spanCount: spanStats.length,
    avgSpanM,
    maxSpan,
    minSpan,
    minElevationM,
    maxElevationM,
    elevationCount: elevations.length,
    towerTypes: sortedTypes.slice(0, MAX_PILLS),
    hiddenTowerTypeCount: Math.max(0, sortedTypes.length - MAX_PILLS),
    extensions: sortedExts.slice(0, MAX_PILLS),
    hiddenExtensionCount: Math.max(0, sortedExts.length - MAX_PILLS),
    totalLogs,
    okLogs,
    issueLogs,
    okPercent,
    issuePercent,
    statusCounts,
    checkedTowerCount: checkPool.length,
    missingTypeCount,
    missingFoundationCount,
    missingElevationCount,
    flaggedTowers,
  };
}

function buildShareReport(line: TransmissionLine, stats: LineAnalyticsSummary): string {
  const lines: string[] = [
    `*POWERGRID Line Engineering Summary*`,
    `*${line.name}*`,
    `Voltage: ${line.voltageLabel} | Circuit: ${line.circuitType}`,
    `Route: ${line.endAName} → ${line.endBName}`,
    ``,
    `*Key Metrics*`,
    `• Length: ${stats.totalLengthKm.toFixed(2)} km`,
    `• Total Locations: ${stats.totalFeatures} (Towers: ${stats.towerCount}, Angle Pts: ${stats.angleCount}, S/S: ${stats.substationCount}, Crossings: ${stats.crossingCount})`,
    `• Avg Span: ${stats.avgSpanM !== null ? `${stats.avgSpanM} m` : '—'}`,
    `• Max Span: ${stats.maxSpan ? `${Math.round(stats.maxSpan.meters)} m (${stats.maxSpan.label})` : '—'}`,
    `• Min Span: ${stats.minSpan ? `${Math.round(stats.minSpan.meters)} m (${stats.minSpan.label})` : '—'}`,
    `• Elevation (RL): ${
      stats.minElevationM !== null && stats.maxElevationM !== null
        ? `${Math.round(stats.minElevationM)}–${Math.round(stats.maxElevationM)} m`
        : '—'
    }`,
  ];

  if (stats.towerTypes.length > 0) {
    lines.push(
      ``,
      `*Tower Types*`,
      stats.towerTypes.map((p) => `${p.label}: ${p.count}`).join(' • ')
    );
  }

  if (stats.extensions.length > 0) {
    lines.push(
      ``,
      `*Body Extensions*`,
      stats.extensions.map((p) => `${p.label}: ${p.count}`).join(' • ')
    );
  }

  lines.push(``, `*Patrol Health*`);
  if (stats.totalLogs === 0) {
    lines.push(`• No patrol logs recorded yet.`);
  } else {
    lines.push(
      `• Logs: ${stats.totalLogs} | OK: ${stats.okLogs} (${stats.okPercent}%) | Issues: ${stats.issueLogs} (${stats.issuePercent}%)`
    );
    const activeStatuses = PATROL_STATUS_LIST.filter(
      (s) => s !== 'OK' && stats.statusCounts[s] > 0
    );
    if (activeStatuses.length > 0) {
      lines.push(
        `• Breakdown: ${activeStatuses
          .map((s) => `${PATROL_SHORT_LABELS[s]}: ${stats.statusCounts[s]}`)
          .join(', ')}`
      );
    }
  }

  lines.push(``, `*Data Quality (${stats.checkedTowerCount} towers checked)*`);
  if (stats.flaggedTowers.length === 0) {
    lines.push(`• Complete — no missing Type, Foundation, or RL fields.`);
  } else {
    lines.push(
      `• Missing Type: ${stats.missingTypeCount} | Missing Foundation: ${stats.missingFoundationCount} | Missing RL: ${stats.missingElevationCount}`
    );
  }

  lines.push(``, `_Shared via GridTrace_`);
  return lines.join('\n');
}

export const LineAnalyticsModal: React.FC<LineAnalyticsModalProps> = ({
  visible,
  line,
  onClose,
  onLocateTower,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [towers, setTowers] = useState<Tower[]>([]);
  const [patrolLogs, setPatrolLogs] = useState<PatrolLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');

  useEffect(() => {
    if (!visible || !line) {
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setQualityFilter('all');

    Promise.all([
      getTowersForLine(line.id),
      getPatrolLogs({ lineId: line.id, limit: 500 }),
    ])
      .then(([loadedTowers, loadedLogs]) => {
        if (cancelled) return;
        setTowers(loadedTowers);
        setPatrolLogs(loadedLogs);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMsg('Unable to load line analytics from local database.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, line?.id, reloadTick]);

  const stats = useMemo(() => {
    if (!line) return null;
    return computeAnalytics(line, towers, patrolLogs);
  }, [line, towers, patrolLogs]);

  const filteredFlags = useMemo(() => {
    if (!stats) return [];
    if (qualityFilter === 'type') {
      return stats.flaggedTowers.filter((f) => f.missingType);
    }
    if (qualityFilter === 'foundation') {
      return stats.flaggedTowers.filter((f) => f.missingFoundation);
    }
    if (qualityFilter === 'elevation') {
      return stats.flaggedTowers.filter((f) => f.missingElevation);
    }
    return stats.flaggedTowers;
  }, [stats, qualityFilter]);

  const handleShare = async () => {
    if (!line || !stats) return;
    try {
      const report = buildShareReport(line, stats);
      await Share.share({
        title: `${line.name} — Engineering Report`,
        message: report,
      });
    } catch {
      showGridToast('Unable to share report right now.', 'danger');
    }
  };

  const handleLocate = (tower: Tower) => {
    if (!onLocateTower) return;
    onClose();
    requestAnimationFrame(() => {
      onLocateTower(tower);
    });
  };

  if (!visible || !line) return null;

  const isDark = colors.isDark;
  const cardBg = isDark ? '#152238' : '#F8FAFC';
  const cardBorder = isDark ? 'rgba(148, 163, 184, 0.16)' : '#E2E8F0';
  const trackBg = isDark ? '#2C2C2E' : '#E2E8F0';
  const sheetBg = colors.surface;
  const subtleText = colors.textMuted;

  const symbolRows: {
    key: string;
    label: string;
    count: number;
    color: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
  }[] = stats
    ? [
        {
          key: 'tower',
          label: 'Tower Pins',
          count: stats.towerCount,
          color: isDark ? '#0A84FF' : '#007AFF',
          icon: 'git-commit',
        },
        {
          key: 'angle_point',
          label: 'Angle Points',
          count: stats.angleCount,
          color: '#F59E0B',
          icon: 'navigate',
        },
        {
          key: 'substation',
          label: 'Substations',
          count: stats.substationCount,
          color: '#8B5CF6',
          icon: 'flash',
        },
        {
          key: 'crossing',
          label: 'Crossings',
          count: stats.crossingCount,
          color: '#10B981',
          icon: 'swap-horizontal',
        },
      ]
    : [];

  const maxSymbolCount = Math.max(1, ...symbolRows.map((r) => r.count));
  const elevText =
    stats && stats.minElevationM !== null && stats.maxElevationM !== null
      ? `${Math.round(stats.minElevationM)}–${Math.round(stats.maxElevationM)} m`
      : '—';
  const elevDelta =
    stats && stats.minElevationM !== null && stats.maxElevationM !== null
      ? `Δ ${Math.round(stats.maxElevationM - stats.minElevationM)} m (${stats.elevationCount} pts)`
      : 'No RL recorded';

  const visibleFlags = filteredFlags.slice(0, MAX_FLAGGED_ROWS);
  const hiddenFlagCount = Math.max(0, filteredFlags.length - MAX_FLAGGED_ROWS);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          {
            backgroundColor: colors.overlay,
            paddingTop: Math.max(insets.top, 16) + 12,
          },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              borderColor: colors.border,
              shadowColor: colors.shadow,
            },
          ]}
        >
          {/* Accent Bar & Drag Handle */}
          <View style={[styles.topAccent, { backgroundColor: line.color }]} />
          <View style={styles.handleWrap}>
            <View
              style={[
                styles.handle,
                { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.18)' : '#CBD5E1' },
              ]}
            />
          </View>

          {/* Header */}
          <View style={[styles.header, { borderBottomColor: cardBorder }]}>
            <View style={styles.headerTextCol}>
              <View style={styles.badgeRow}>
                <View style={[styles.voltagePill, { backgroundColor: line.color }]}>
                  <Text style={styles.voltagePillText}>{line.voltageLabel}</Text>
                </View>
                <View style={[styles.metaPill, { backgroundColor: colors.badgeBg }]}>
                  <Text style={[styles.metaPillText, { color: colors.textSecondary }]}>
                    {line.circuitType}
                  </Text>
                </View>
                {line.isSample && (
                  <View style={[styles.metaPill, { backgroundColor: colors.warningSoft }]}>
                    <Text style={[styles.metaPillText, { color: colors.warning }]}>SAMPLE</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {line.name}
              </Text>
              <Text style={[styles.subtitle, { color: subtleText }]} numberOfLines={1}>
                {line.endAName} → {line.endBName}
              </Text>
            </View>

            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              accessibilityLabel="Close analytics"
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceAlt, borderColor: cardBorder },
              ]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Body */}
          {loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.stateText, { color: subtleText }]}>
                Analyzing line towers & patrol logs…
              </Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.stateBox}>
              <Ionicons name="warning-outline" size={34} color={colors.danger} />
              <Text style={[styles.stateText, { color: colors.text }]}>{errorMsg}</Text>
              <TouchableOpacity
                activeOpacity={0.82}
                onPress={() => setReloadTick((t) => t + 1)}
                style={[styles.retryBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.retryBtnText, { color: colors.primaryText }]}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : stats ? (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* KPI Grid */}
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                Engineering KPIs
              </Text>
              <View style={styles.kpiGrid}>
                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text style={[styles.kpiLabel, { color: subtleText }]}>Total Length</Text>
                  <Text style={[styles.kpiValue, { color: colors.text }]}>
                    {stats.totalLengthKm.toFixed(2)}
                    <Text style={[styles.kpiUnit, { color: subtleText }]}> km</Text>
                  </Text>
                  <Text style={[styles.kpiSub, { color: subtleText }]} numberOfLines={1}>
                    {stats.spanCount} spans measured
                  </Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text style={[styles.kpiLabel, { color: subtleText }]}>Total Towers</Text>
                  <Text style={[styles.kpiValue, { color: colors.text }]}>
                    {stats.totalFeatures}
                  </Text>
                  <Text style={[styles.kpiSub, { color: subtleText }]} numberOfLines={1}>
                    {stats.towerCount + stats.angleCount} pins · {stats.substationCount} S/S
                  </Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text style={[styles.kpiLabel, { color: subtleText }]}>Avg Span</Text>
                  <Text style={[styles.kpiValue, { color: colors.text }]}>
                    {stats.avgSpanM !== null ? `${stats.avgSpanM}` : '—'}
                    {stats.avgSpanM !== null && (
                      <Text style={[styles.kpiUnit, { color: subtleText }]}> m</Text>
                    )}
                  </Text>
                  <Text style={[styles.kpiSub, { color: subtleText }]} numberOfLines={1}>
                    Ruling span avg
                  </Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text style={[styles.kpiLabel, { color: subtleText }]}>Max Span</Text>
                  <Text style={[styles.kpiValue, { color: colors.text }]}>
                    {stats.maxSpan ? `${Math.round(stats.maxSpan.meters)}` : '—'}
                    {stats.maxSpan && (
                      <Text style={[styles.kpiUnit, { color: subtleText }]}> m</Text>
                    )}
                  </Text>
                  <Text style={[styles.kpiSub, { color: subtleText }]} numberOfLines={1}>
                    {stats.maxSpan ? stats.maxSpan.label : 'No span data'}
                  </Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text style={[styles.kpiLabel, { color: subtleText }]}>Min Span</Text>
                  <Text style={[styles.kpiValue, { color: colors.text }]}>
                    {stats.minSpan ? `${Math.round(stats.minSpan.meters)}` : '—'}
                    {stats.minSpan && (
                      <Text style={[styles.kpiUnit, { color: subtleText }]}> m</Text>
                    )}
                  </Text>
                  <Text style={[styles.kpiSub, { color: subtleText }]} numberOfLines={1}>
                    {stats.minSpan ? stats.minSpan.label : 'No span data'}
                  </Text>
                </View>

                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text style={[styles.kpiLabel, { color: subtleText }]}>Elevation (RL)</Text>
                  <Text
                    style={[styles.kpiValueSmall, { color: colors.text }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {elevText}
                  </Text>
                  <Text style={[styles.kpiSub, { color: subtleText }]} numberOfLines={1}>
                    {elevDelta}
                  </Text>
                </View>
              </View>

              {/* Symbol Breakdown Bars */}
              <View style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons name="layers-outline" size={16} color={colors.primary} />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Symbol Breakdown</Text>
                  <Text style={[styles.cardMeta, { color: subtleText }]}>
                    {stats.totalFeatures} total
                  </Text>
                </View>

                <View style={styles.barsWrap}>
                  {symbolRows.map((row) => {
                    const widthPct = Math.round((row.count / maxSymbolCount) * 100);
                    const sharePct =
                      stats.totalFeatures > 0
                        ? Math.round((row.count / stats.totalFeatures) * 100)
                        : 0;
                    return (
                      <View key={row.key} style={styles.barRow}>
                        <View style={styles.barLabelRow}>
                          <View style={styles.barNameGroup}>
                            <View style={[styles.barDot, { backgroundColor: row.color }]}>
                              <Ionicons name={row.icon} size={11} color="#FFFFFF" />
                            </View>
                            <Text style={[styles.barLabel, { color: colors.text }]}>
                              {row.label}
                            </Text>
                          </View>
                          <Text style={[styles.barCount, { color: colors.textSecondary }]}>
                            {row.count}{' '}
                            <Text style={[styles.barPct, { color: subtleText }]}>
                              ({sharePct}%)
                            </Text>
                          </Text>
                        </View>
                        <View style={[styles.barTrack, { backgroundColor: trackBg }]}>
                          <View
                            style={[
                              styles.barFill,
                              {
                                width: row.count > 0 ? `${Math.max(4, widthPct)}%` : '0%',
                                backgroundColor: row.color,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Tower Types & Body Extensions */}
              <View style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons name="pricetags-outline" size={16} color={colors.primary} />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Tower Types & Body Extensions
                  </Text>
                </View>

                <Text style={[styles.subGroupLabel, { color: subtleText }]}>TOWER TYPES</Text>
                {stats.towerTypes.length === 0 ? (
                  <Text style={[styles.emptyInline, { color: subtleText }]}>
                    No tower type metadata found.
                  </Text>
                ) : (
                  <View style={styles.pillWrap}>
                    {stats.towerTypes.map((item) => (
                      <View
                        key={item.label}
                        style={[
                          styles.specPill,
                          {
                            backgroundColor: isDark ? 'rgba(56,189,248,0.14)' : '#E0F2FE',
                            borderColor: isDark ? 'rgba(56,189,248,0.32)' : '#BAE6FD',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.specPillKey,
                            { color: isDark ? '#7DD3FC' : '#0369A1' },
                          ]}
                        >
                          {item.label}:
                        </Text>
                        <Text style={[styles.specPillVal, { color: colors.text }]}>
                          {item.count}
                        </Text>
                      </View>
                    ))}
                    {stats.hiddenTowerTypeCount > 0 && (
                      <View style={[styles.specPill, { backgroundColor: colors.badgeBg, borderColor: cardBorder }]}>
                        <Text style={[styles.specPillVal, { color: subtleText }]}>
                          +{stats.hiddenTowerTypeCount} more
                        </Text>
                      </View>
                    )}
                  </View>
                )}

                <Text style={[styles.subGroupLabel, styles.subGroupSpacer, { color: subtleText }]}>
                  BODY EXTENSIONS
                </Text>
                {stats.extensions.length === 0 ? (
                  <Text style={[styles.emptyInline, { color: subtleText }]}>
                    No extension metadata found.
                  </Text>
                ) : (
                  <View style={styles.pillWrap}>
                    {stats.extensions.map((item) => (
                      <View
                        key={item.label}
                        style={[
                          styles.specPill,
                          {
                            backgroundColor: isDark ? 'rgba(139,92,246,0.16)' : '#F5F3FF',
                            borderColor: isDark ? 'rgba(167,139,250,0.34)' : '#DDD6FE',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.specPillKey,
                            { color: isDark ? '#C4B5FD' : '#6D28D9' },
                          ]}
                        >
                          {item.label}:
                        </Text>
                        <Text style={[styles.specPillVal, { color: colors.text }]}>
                          {item.count}
                        </Text>
                      </View>
                    ))}
                    {stats.hiddenExtensionCount > 0 && (
                      <View style={[styles.specPill, { backgroundColor: colors.badgeBg, borderColor: cardBorder }]}>
                        <Text style={[styles.specPillVal, { color: subtleText }]}>
                          +{stats.hiddenExtensionCount} more
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </View>

              {/* Patrol Health Summary */}
              <View style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons name="shield-checkmark-outline" size={16} color={colors.success} />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Patrol Health</Text>
                  <Text style={[styles.cardMeta, { color: subtleText }]}>
                    {stats.totalLogs} {stats.totalLogs === 1 ? 'log' : 'logs'}
                  </Text>
                </View>

                {stats.totalLogs === 0 ? (
                  <View style={[styles.emptyBox, { backgroundColor: colors.surface, borderColor: cardBorder }]}>
                    <Ionicons name="document-text-outline" size={20} color={subtleText} />
                    <Text style={[styles.emptyBoxText, { color: subtleText }]}>
                      No patrol logs recorded for this line yet.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.healthSummaryRow}>
                      <View style={styles.healthStat}>
                        <View style={[styles.healthDot, { backgroundColor: '#059669' }]} />
                        <Text style={[styles.healthPct, { color: '#059669' }]}>
                          {stats.okPercent}% OK
                        </Text>
                        <Text style={[styles.healthCount, { color: subtleText }]}>
                          ({stats.okLogs})
                        </Text>
                      </View>
                      <View style={styles.healthStat}>
                        <View style={[styles.healthDot, { backgroundColor: '#EF4444' }]} />
                        <Text style={[styles.healthPct, { color: isDark ? '#F87171' : '#DC2626' }]}>
                          {stats.issuePercent}% Issues
                        </Text>
                        <Text style={[styles.healthCount, { color: subtleText }]}>
                          ({stats.issueLogs})
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.stackedTrack, { backgroundColor: trackBg }]}>
                      {stats.okLogs > 0 && (
                        <View
                          style={[
                            styles.stackedSeg,
                            { flex: stats.okLogs, backgroundColor: '#059669' },
                          ]}
                        />
                      )}
                      {stats.issueLogs > 0 && (
                        <View
                          style={[
                            styles.stackedSeg,
                            { flex: stats.issueLogs, backgroundColor: '#EF4444' },
                          ]}
                        />
                      )}
                    </View>

                    <View style={styles.pillWrap}>
                      {PATROL_STATUS_LIST.map((status) => {
                        const meta = PATROL_STATUS_META[status];
                        const count = stats.statusCounts[status];
                        const pillBg = isDark ? meta.bgDark : meta.bgLight;
                        return (
                          <View
                            key={status}
                            style={[
                              styles.statusPill,
                              {
                                backgroundColor: count > 0 ? pillBg : colors.surface,
                                borderColor: count > 0 ? meta.color : cardBorder,
                                opacity: count > 0 ? 1 : 0.65,
                              },
                            ]}
                          >
                            <Ionicons
                              name={meta.icon as React.ComponentProps<typeof Ionicons>['name']}
                              size={12}
                              color={count > 0 ? meta.color : subtleText}
                            />
                            <Text
                              style={[
                                styles.statusPillLabel,
                                { color: count > 0 ? meta.color : subtleText },
                              ]}
                            >
                              {PATROL_SHORT_LABELS[status]}
                            </Text>
                            <Text style={[styles.statusPillCount, { color: colors.text }]}>
                              {count}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </>
                )}
              </View>

              {/* Data Quality Check */}
              <View style={[styles.sectionCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.sectionHeaderRow}>
                  <Ionicons
                    name={
                      stats.flaggedTowers.length === 0
                        ? 'checkmark-done-circle'
                        : 'alert-circle-outline'
                    }
                    size={17}
                    color={stats.flaggedTowers.length === 0 ? colors.success : colors.warning}
                  />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Data Quality Check</Text>
                  <Text style={[styles.cardMeta, { color: subtleText }]}>
                    {stats.checkedTowerCount} checked
                  </Text>
                </View>

                {stats.flaggedTowers.length === 0 ? (
                  <View
                    style={[
                      styles.emptyBox,
                      {
                        backgroundColor: colors.successSoft,
                        borderColor: isDark ? 'rgba(52,211,153,0.35)' : '#A7F3D0',
                      },
                    ]}
                  >
                    <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                    <Text style={[styles.emptyBoxText, { color: colors.success, fontWeight: '700' }]}>
                      All checked towers have Type, Foundation & RL data.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.filterRow}>
                      {(
                        [
                          { key: 'all', label: `All (${stats.flaggedTowers.length})` },
                          { key: 'type', label: `Type (${stats.missingTypeCount})` },
                          { key: 'foundation', label: `Found. (${stats.missingFoundationCount})` },
                          { key: 'elevation', label: `RL (${stats.missingElevationCount})` },
                        ] as { key: QualityFilter; label: string }[]
                      ).map((chip) => {
                        const active = qualityFilter === chip.key;
                        return (
                          <TouchableOpacity
                            key={chip.key}
                            activeOpacity={0.78}
                            onPress={() => setQualityFilter(chip.key)}
                            style={[
                              styles.filterChip,
                              {
                                backgroundColor: active ? colors.primary : colors.surface,
                                borderColor: active ? colors.primary : cardBorder,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.filterChipText,
                                { color: active ? colors.primaryText : colors.textSecondary },
                              ]}
                            >
                              {chip.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {visibleFlags.length === 0 ? (
                      <Text style={[styles.emptyInline, { color: subtleText }]}>
                        No towers missing this field.
                      </Text>
                    ) : (
                      <View style={styles.flaggedList}>
                        {visibleFlags.map((flag) => {
                          const canLocate = Boolean(onLocateTower);
                          return (
                            <TouchableOpacity
                              key={flag.tower.id}
                              activeOpacity={canLocate ? 0.72 : 1}
                              disabled={!canLocate}
                              onPress={() => handleLocate(flag.tower)}
                              style={[
                                styles.flaggedRow,
                                { backgroundColor: colors.surface, borderColor: cardBorder },
                              ]}
                            >
                              <View style={styles.flaggedLeft}>
                                <Text
                                  style={[styles.flaggedLoc, { color: colors.text }]}
                                  numberOfLines={1}
                                >
                                  Loc {formatTowerLabel(flag.tower)}
                                </Text>
                                <View style={styles.missingChipsRow}>
                                  {flag.missingType && (
                                    <View
                                      style={[
                                        styles.missChip,
                                        { backgroundColor: colors.warningSoft },
                                      ]}
                                    >
                                      <Text style={[styles.missChipText, { color: colors.warning }]}>
                                        Type
                                      </Text>
                                    </View>
                                  )}
                                  {flag.missingFoundation && (
                                    <View
                                      style={[
                                        styles.missChip,
                                        { backgroundColor: colors.dangerSoft },
                                      ]}
                                    >
                                      <Text style={[styles.missChipText, { color: colors.danger }]}>
                                        Found.
                                      </Text>
                                    </View>
                                  )}
                                  {flag.missingElevation && (
                                    <View
                                      style={[
                                        styles.missChip,
                                        { backgroundColor: colors.infoSoft },
                                      ]}
                                    >
                                      <Text style={[styles.missChipText, { color: colors.info }]}>
                                        RL
                                      </Text>
                                    </View>
                                  )}
                                </View>
                              </View>

                              {canLocate && (
                                <View style={styles.locateCue}>
                                  <Ionicons name="locate" size={15} color={colors.primary} />
                                  <Ionicons
                                    name="chevron-forward"
                                    size={14}
                                    color={subtleText}
                                  />
                                </View>
                              )}
                            </TouchableOpacity>
                          );
                        })}

                        {hiddenFlagCount > 0 && (
                          <Text style={[styles.moreNote, { color: subtleText }]}>
                            Showing first {MAX_FLAGGED_ROWS} flagged towers · +{hiddenFlagCount}{' '}
                            more
                          </Text>
                        )}
                      </View>
                    )}
                  </>
                )}
              </View>
            </ScrollView>
          ) : null}

          {/* Sticky Footer */}
          <View
            style={[
              styles.footer,
              {
                borderTopColor: cardBorder,
                backgroundColor: sheetBg,
                paddingBottom: Math.max(insets.bottom, 12) + 4,
              },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onClose}
              style={[
                styles.secondaryBtn,
                { backgroundColor: colors.surfaceAlt, borderColor: cardBorder },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>Close</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.84}
              disabled={!stats || loading}
              onPress={handleShare}
              style={[
                styles.shareBtn,
                {
                  backgroundColor: !stats || loading ? colors.surfaceAlt : colors.primary,
                  shadowColor: colors.primary,
                },
              ]}
            >
              <Ionicons
                name="share-social"
                size={17}
                color={!stats || loading ? subtleText : colors.primaryText}
              />
              <Text
                style={[
                  styles.shareBtnText,
                  { color: !stats || loading ? subtleText : colors.primaryText },
                ]}
              >
                Share Report
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default LineAnalyticsModal;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.22,
    shadowRadius: 22,
    elevation: 20,
  },
  topAccent: {
    height: 4,
    width: '100%',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 999,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerTextCol: {
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  voltagePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  voltagePillText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  metaPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  metaPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.25,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateBox: {
    paddingVertical: 56,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  stateText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    marginTop: 4,
  },
  retryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    paddingHorizontal: 2,
    marginBottom: -4,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiCard: {
    width: '48.6%',
    flexGrow: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  kpiValueSmall: {
    fontSize: 16.5,
    fontWeight: '900',
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  kpiUnit: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  kpiSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  sectionCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 12,
  },
  cardTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: -0.15,
  },
  cardMeta: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  barsWrap: {
    gap: 10,
  },
  barRow: {
    gap: 5,
  },
  barLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barNameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  barDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  barCount: {
    fontSize: 13,
    fontWeight: '800',
  },
  barPct: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  barTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  subGroupLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 7,
  },
  subGroupSpacer: {
    marginTop: 12,
  },
  emptyInline: {
    fontSize: 12.5,
    fontWeight: '500',
    fontStyle: 'italic',
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  specPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  specPillKey: {
    fontSize: 12,
    fontWeight: '800',
  },
  specPillVal: {
    fontSize: 12,
    fontWeight: '800',
  },
  healthSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  healthStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  healthDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  healthPct: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  healthCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  stackedTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    gap: 2,
    marginBottom: 12,
  },
  stackedSeg: {
    height: '100%',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  statusPillCount: {
    fontSize: 11.5,
    fontWeight: '900',
    marginLeft: 1,
  },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1,
  },
  emptyBoxText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  flaggedList: {
    gap: 6,
  },
  flaggedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
  },
  flaggedLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flaggedLoc: {
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
  missingChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  missChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  missChipText: {
    fontSize: 10,
    fontWeight: '800',
  },
  locateCue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  moreNote: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  secondaryBtn: {
    height: 48,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  shareBtn: {
    flex: 1,
    height: 48,
    borderRadius: 999,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.24,
    shadowRadius: 10,
    elevation: 5,
  },
  shareBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
});
