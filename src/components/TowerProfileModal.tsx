import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useTheme } from '@/src/context/ThemeContext';
import { getTowersForLine } from '@/src/db/database';
import { FeatureCategory, Tower, TransmissionLine } from '@/src/types/grid';
import { haversineMeters } from '@/src/utils/geo';

export interface TowerProfileModalProps {
  visible: boolean;
  line: TransmissionLine | null;
  onClose: () => void;
  onLocateTower?: (tower: Tower) => void;
}

interface SpanInfo {
  meters: number;
  isEstimated: boolean;
  isLongest: boolean;
  fromLabel: string;
  toLabel: string;
}

interface ProfileDatum {
  tower: Tower;
  index: number;
  locLabel: string;
  barHeight: number;
  hasElevation: boolean;
  spanToNext: SpanInfo | null;
  spanFromPrev: SpanInfo | null;
}

interface ProfileSummary {
  items: ProfileDatum[];
  totalTowers: number;
  longestSpan: (SpanInfo & { index: number }) | null;
  highestTower: { tower: Tower; locLabel: string; elevationM: number; index: number } | null;
  minElevationM: number | null;
  maxElevationM: number | null;
  midElevationM: number | null;
  elevationCount: number;
  categoryCounts: Record<FeatureCategory, number>;
}

const TOWER_COL_WIDTH = 58;
const SPAN_GAP_WIDTH = 66;
const SLOT_WIDTH = TOWER_COL_WIDTH + SPAN_GAP_WIDTH;
const BAR_WIDTH = 24;
const BAR_ZONE_HEIGHT = 160;
const MIN_BAR_HEIGHT = 28;
const MAX_BAR_HEIGHT = 114;
const MISSING_POLE_HEIGHT = 36;
const LABEL_ZONE_HEIGHT = 46;
const CHART_ROW_HEIGHT = BAR_ZONE_HEIGHT + 2 + LABEL_ZONE_HEIGHT;
const MONO_FONT = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const CATEGORY_META: Record<
  FeatureCategory,
  {
    label: string;
    shortTag: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
    colorDark: string;
    colorLight: string;
  }
> = {
  tower: {
    label: 'Tower',
    shortTag: 'TWR',
    icon: 'git-commit',
    colorDark: '#0A84FF',
    colorLight: '#007AFF',
  },
  angle_point: {
    label: 'Angle Point',
    shortTag: 'AP',
    icon: 'navigate',
    colorDark: '#FBBF24',
    colorLight: '#FF9500',
  },
  substation: {
    label: 'Substation',
    shortTag: 'S/S',
    icon: 'flash',
    colorDark: '#A78BFA',
    colorLight: '#AF52DE',
  },
  crossing: {
    label: 'Crossing',
    shortTag: 'CR',
    icon: 'swap-horizontal',
    colorDark: '#34D399',
    colorLight: '#34C759',
  },
};

const CATEGORY_ORDER: FeatureCategory[] = ['tower', 'angle_point', 'substation', 'crossing'];

function formatTowerLabel(tower: Tower): string {
  const loc = tower.locNo.trim();
  if (loc) return loc;
  const name = tower.name.trim();
  if (name) return name;
  return `#${tower.seqIndex + 1}`;
}

function formatExtension(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number.parseFloat(trimmed);
    if (Number.isFinite(num)) {
      const sign = num < 0 ? '' : '+';
      const val = Number.isInteger(num) ? String(num) : num.toFixed(1);
      return `${sign}${val}m`;
    }
  }
  return trimmed;
}

function formatMeters(meters: number | null | undefined, compact = false): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters) || meters <= 0) {
    return '—';
  }
  if (compact && meters >= 1000) {
    return `${(meters / 1000).toFixed(2)}km`;
  }
  return `${Math.round(meters)}m`;
}

function formatRl(rl: number | null | undefined): string {
  if (rl === null || rl === undefined || !Number.isFinite(rl)) return '—';
  return Number.isInteger(rl) ? `${rl} m` : `${rl.toFixed(1)} m`;
}

function computePositiveSpan(a: Tower, b: Tower): { meters: number; isEstimated: boolean } | null {
  if (b.spanPrevM !== null && Number.isFinite(b.spanPrevM) && b.spanPrevM > 0) {
    return { meters: b.spanPrevM, isEstimated: false };
  }
  if (a.spanNextM !== null && Number.isFinite(a.spanNextM) && a.spanNextM > 0) {
    return { meters: a.spanNextM, isEstimated: false };
  }
  if (
    Number.isFinite(a.latitude) &&
    Number.isFinite(a.longitude) &&
    Number.isFinite(b.latitude) &&
    Number.isFinite(b.longitude) &&
    !(a.latitude === 0 && a.longitude === 0) &&
    !(b.latitude === 0 && b.longitude === 0)
  ) {
    const d = haversineMeters(
      { latitude: a.latitude, longitude: a.longitude },
      { latitude: b.latitude, longitude: b.longitude }
    );
    if (Number.isFinite(d) && d > 0) {
      return { meters: d, isEstimated: true };
    }
  }
  return null;
}

function buildProfileSummary(rawTowers: Tower[]): ProfileSummary {
  const sorted = [...rawTowers].sort((a, b) => a.seqIndex - b.seqIndex);

  const categoryCounts: Record<FeatureCategory, number> = {
    tower: 0,
    angle_point: 0,
    substation: 0,
    crossing: 0,
  };

  let minElev: number | null = null;
  let maxElev: number | null = null;
  let elevCount = 0;
  let highestTower: ProfileSummary['highestTower'] = null;

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    categoryCounts[t.category] = (categoryCounts[t.category] ?? 0) + 1;
    if (t.elevationM !== null && Number.isFinite(t.elevationM)) {
      elevCount++;
      if (minElev === null || t.elevationM < minElev) minElev = t.elevationM;
      if (maxElev === null || t.elevationM > maxElev) {
        maxElev = t.elevationM;
        highestTower = {
          tower: t,
          locLabel: formatTowerLabel(t),
          elevationM: t.elevationM,
          index: i,
        };
      }
    }
  }

  const midElev =
    minElev !== null && maxElev !== null ? (minElev + maxElev) / 2 : null;

  // Compute adjacent spans & find the single longest span
  const rawSpans: (SpanInfo | null)[] = [];
  let longestIdx = -1;
  let longestMeters = -1;

  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];
    const span = computePositiveSpan(cur, next);
    if (span) {
      const info: SpanInfo = {
        meters: span.meters,
        isEstimated: span.isEstimated,
        isLongest: false,
        fromLabel: formatTowerLabel(cur),
        toLabel: formatTowerLabel(next),
      };
      rawSpans.push(info);
      if (span.meters > longestMeters) {
        longestMeters = span.meters;
        longestIdx = i;
      }
    } else {
      rawSpans.push(null);
    }
  }

  let longestSpan: ProfileSummary['longestSpan'] = null;
  if (longestIdx >= 0 && rawSpans[longestIdx]) {
    const winner = rawSpans[longestIdx]!;
    winner.isLongest = true;
    longestSpan = { ...winner, index: longestIdx };
  }

  const items: ProfileDatum[] = sorted.map((t, i) => {
    const hasElevation = t.elevationM !== null && Number.isFinite(t.elevationM);
    let barHeight = MISSING_POLE_HEIGHT;

    if (hasElevation && minElev !== null && maxElev !== null) {
      if (Math.abs(maxElev - minElev) < 0.01) {
        barHeight = Math.round((MIN_BAR_HEIGHT + MAX_BAR_HEIGHT) / 2);
      } else {
        const ratio = (t.elevationM! - minElev) / (maxElev - minElev);
        barHeight = Math.round(MIN_BAR_HEIGHT + ratio * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT));
      }
    }

    return {
      tower: t,
      index: i,
      locLabel: formatTowerLabel(t),
      barHeight,
      hasElevation,
      spanToNext: i < rawSpans.length ? rawSpans[i] : null,
      spanFromPrev: i > 0 ? rawSpans[i - 1] : null,
    };
  });

  return {
    items,
    totalTowers: sorted.length,
    longestSpan,
    highestTower,
    minElevationM: minElev,
    maxElevationM: maxElev,
    midElevationM: midElev,
    elevationCount: elevCount,
    categoryCounts,
  };
}

function getSlopeSegmentStyle(
  xStart: number,
  yStartBottom: number,
  xEnd: number,
  yEndBottom: number,
  thickness: number
) {
  const dx = xEnd - xStart;
  const dyBottom = yEndBottom - yStartBottom;
  const length = Math.hypot(dx, dyBottom);
  const angleDeg = (Math.atan2(-dyBottom, dx) * 180) / Math.PI;
  const midX = (xStart + xEnd) / 2;
  const midYBottom = (yStartBottom + yEndBottom) / 2;

  return {
    position: 'absolute' as const,
    width: length,
    height: thickness,
    left: midX - length / 2,
    bottom: midYBottom - thickness / 2,
    borderRadius: thickness / 2,
    transform: [{ rotate: `${angleDeg.toFixed(2)}deg` }],
  };
}

export const TowerProfileModal: React.FC<TowerProfileModalProps> = ({
  visible,
  line,
  onClose,
  onLocateTower,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isDark = colors.isDark;

  const listRef = useRef<FlatList<ProfileDatum>>(null);
  const [towers, setTowers] = useState<Tower[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!visible || !line) return;

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setTowers([]);
    setSelectedIndex(0);

    getTowersForLine(line.id)
      .then((loaded) => {
        if (cancelled) return;
        setTowers(loaded);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMsg('Could not load tower profile from local database.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, line?.id, reloadTick]);

  const summary = useMemo(() => buildProfileSummary(towers), [towers]);

  // Pre-select the start tower of the longest span (or first tower) once loaded
  useEffect(() => {
    if (summary.items.length === 0) return;
    if (summary.longestSpan) {
      setSelectedIndex(summary.longestSpan.index);
    } else {
      setSelectedIndex(0);
    }
  }, [summary.items.length, summary.longestSpan?.index]);

  const getCategoryColor = useCallback(
    (category: FeatureCategory) => {
      const meta = CATEGORY_META[category] ?? CATEGORY_META.tower;
      return isDark ? meta.colorDark : meta.colorLight;
    },
    [isDark]
  );

  const selectedDatum =
    summary.items[selectedIndex] ?? summary.items[0] ?? null;

  const cardBg = isDark ? '#152238' : '#F2F2F7';
  const cardBorder = isDark ? 'rgba(148, 163, 184, 0.16)' : '#E5E5EA';
  const gridLineColor = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.18)';
  const groundColor = isDark ? '#636366' : '#AEAEB2';
  const wireNormalColor = isDark ? 'rgba(148, 163, 184, 0.65)' : '#8E8E93';
  const maxSpanColor = isDark ? '#F87171' : '#FF3B30';
  const maxSpanAccent = isDark ? '#FBBF24' : '#FF9500';
  const maxSpanBg = isDark ? 'rgba(220, 38, 38, 0.24)' : '#FEE2E2';
  const maxSpanBorder = isDark ? 'rgba(248, 113, 113, 0.65)' : '#FF3B30';

  const scrollToProfileIndex = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= summary.items.length) return;
      setSelectedIndex(idx);
      listRef.current?.scrollToIndex({
        index: idx,
        animated: true,
        viewPosition: 0.35,
      });
    },
    [summary.items.length]
  );

  const handleLocate = useCallback(
    (tower: Tower) => {
      onClose();
      onLocateTower?.(tower);
    },
    [onClose, onLocateTower]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<ProfileDatum> | null | undefined, index: number) => {
      const isLast = index === summary.items.length - 1;
      return {
        length: isLast ? TOWER_COL_WIDTH : SLOT_WIDTH,
        offset: index * SLOT_WIDTH,
        index,
      };
    },
    [summary.items.length]
  );

  const renderProfileItem = useCallback(
    ({ item, index }: { item: ProfileDatum; index: number }) => {
      const { tower, barHeight, hasElevation, spanToNext, spanFromPrev, locLabel } = item;
      const isLast = index === summary.items.length - 1;
      const nextItem = !isLast ? summary.items[index + 1] : null;
      const isSelected = selectedDatum?.index === index;
      const catColor = getCategoryColor(tower.category);
      const catMeta = CATEGORY_META[tower.category] ?? CATEGORY_META.tower;

      const xCenter = TOWER_COL_WIDTH / 2;
      const yCurTop = hasElevation ? barHeight : MISSING_POLE_HEIGHT;

      // Incoming left wire stub from slot boundary x=0 -> xCenter
      let leftStub: React.ReactNode = null;
      if (index > 0 && spanFromPrev) {
        const prevItem = summary.items[index - 1];
        const yPrevTop = prevItem.hasElevation ? prevItem.barHeight : MISSING_POLE_HEIGHT;
        const dxTotal = SLOT_WIDTH;
        const dxRight = SLOT_WIDTH - xCenter;
        const yAtEdge = yPrevTop + (yCurTop - yPrevTop) * (dxRight / dxTotal);
        leftStub = (
          <View
            pointerEvents="none"
            style={[
              getSlopeSegmentStyle(0, yAtEdge, xCenter, yCurTop, spanFromPrev.isLongest ? 3 : 1.75),
              {
                backgroundColor: spanFromPrev.isLongest ? maxSpanColor : wireNormalColor,
                zIndex: 1,
              },
            ]}
          />
        );
      }

      // Outgoing right wire from xCenter -> slot right boundary x=SLOT_WIDTH
      let rightWire: React.ReactNode = null;
      let spanBadge: React.ReactNode = null;
      if (nextItem && spanToNext) {
        const yNextTop = nextItem.hasElevation ? nextItem.barHeight : MISSING_POLE_HEIGHT;
        const dxTotal = SLOT_WIDTH;
        const dxRight = SLOT_WIDTH - xCenter;
        const yAtEdge = yCurTop + (yNextTop - yCurTop) * (dxRight / dxTotal);

        const isMax = spanToNext.isLongest;
        const avgGapY = (yCurTop + yNextTop) / 2;
        const pillBottom = Math.max(
          8,
          Math.min(BAR_ZONE_HEIGHT - (isMax ? 46 : 28), avgGapY + 8)
        );

        rightWire = (
          <View
            pointerEvents="none"
            style={[
              getSlopeSegmentStyle(xCenter, yCurTop, SLOT_WIDTH, yAtEdge, isMax ? 3 : 1.75),
              {
                backgroundColor: isMax ? maxSpanColor : wireNormalColor,
                zIndex: 1,
              },
            ]}
          />
        );

        spanBadge = (
          <View
            pointerEvents="none"
            style={[
              styles.spanGapWrap,
              {
                left: TOWER_COL_WIDTH,
                width: SPAN_GAP_WIDTH,
                bottom: pillBottom,
                zIndex: isMax ? 5 : 4,
              },
            ]}
          >
            {isMax ? (
              <View style={[styles.maxTag, { backgroundColor: maxSpanColor }]}>
                <Text style={styles.maxTagText}>MAX</Text>
              </View>
            ) : null}
            <View
              style={[
                styles.spanPill,
                isMax
                  ? {
                      backgroundColor: maxSpanBg,
                      borderColor: maxSpanBorder,
                      borderWidth: 1.25,
                    }
                  : {
                      backgroundColor: isDark ? '#2C2C2E' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.18)' : '#D1D1D6',
                      borderWidth: 1,
                    },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.spanPillText,
                  {
                    color: isMax ? (isDark ? '#FCA5A5' : '#B91C1C') : colors.textSecondary,
                    fontWeight: isMax ? '800' : '700',
                  },
                ]}
              >
                {formatMeters(spanToNext.meters, true)}
              </Text>
            </View>
          </View>
        );
      }

      const showShortTag = tower.category !== 'tower';

      return (
        <View style={{ width: isLast ? TOWER_COL_WIDTH : SLOT_WIDTH, height: CHART_ROW_HEIGHT }}>
          {/* Bar zone */}
          <View style={styles.barZone}>
            {leftStub}
            {rightWire}
            {spanBadge}

            <TouchableOpacity
              activeOpacity={0.78}
              onPress={() => setSelectedIndex(index)}
              style={[styles.towerTouchCol, { width: TOWER_COL_WIDTH }]}
              accessibilityRole="button"
              accessibilityLabel={`Tower ${locLabel}, ${catMeta.label}, RL ${formatRl(tower.elevationM)}`}
            >
              {/* RL value above bar */}
              <Text
                numberOfLines={1}
                style={[
                  styles.rlLabel,
                  {
                    color: isSelected
                      ? catColor
                      : hasElevation
                        ? colors.textSecondary
                        : colors.textMuted,
                    fontWeight: isSelected ? '800' : '600',
                    marginBottom: 4,
                  },
                ]}
              >
                {hasElevation ? `${Math.round(tower.elevationM!)}m` : 'No RL'}
              </Text>

              {/* Column bar or flat pole marker when RL missing */}
              {hasElevation ? (
                <View
                  style={[
                    styles.barOuter,
                    {
                      height: barHeight,
                      width: BAR_WIDTH,
                      backgroundColor: catColor,
                      opacity: isSelected ? 1 : isDark ? 0.85 : 0.9,
                      borderColor: isSelected
                        ? isDark
                          ? '#FFFFFF'
                          : '#1C1C1E'
                        : 'transparent',
                      borderWidth: isSelected ? 2 : 0,
                    },
                  ]}
                >
                  {/* Subtle cross-arm cap highlight */}
                  <View
                    style={[
                      styles.barCap,
                      {
                        backgroundColor: 'rgba(255, 255, 255, 0.42)',
                      },
                    ]}
                  />
                  {isSelected ? (
                    <View style={styles.selectedDot} />
                  ) : null}
                </View>
              ) : (
                <View style={[styles.missingPoleWrap, { height: MISSING_POLE_HEIGHT }]}>
                  <View
                    style={[
                      styles.missingPoleCap,
                      {
                        borderColor: catColor,
                        backgroundColor: isSelected ? catColor : colors.surface,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.missingPoleStem,
                      {
                        borderColor: catColor,
                        opacity: isSelected ? 1 : 0.72,
                      },
                    ]}
                  />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Ground baseline */}
          <View style={[styles.groundLine, { backgroundColor: groundColor }]} />

          {/* Tower Loc No. under bar */}
          <TouchableOpacity
            activeOpacity={0.78}
            onPress={() => setSelectedIndex(index)}
            style={[styles.labelZone, { width: TOWER_COL_WIDTH }]}
          >
            <View
              style={[
                styles.locBadge,
                isSelected && {
                  backgroundColor: isDark ? 'rgba(56, 189, 248, 0.18)' : '#E0F2FE',
                  borderColor: catColor,
                  borderWidth: 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.locText,
                  {
                    color: isSelected ? colors.text : colors.textSecondary,
                    fontWeight: isSelected ? '800' : '700',
                  },
                ]}
              >
                {locLabel}
              </Text>
            </View>
            {showShortTag ? (
              <Text
                numberOfLines={1}
                style={[styles.catMicroTag, { color: catColor }]}
              >
                {catMeta.shortTag}
              </Text>
            ) : (
              <View style={styles.catMicroSpacer} />
            )}
          </TouchableOpacity>
        </View>
      );
    },
    [
      summary.items,
      selectedDatum?.index,
      getCategoryColor,
      maxSpanColor,
      wireNormalColor,
      maxSpanBg,
      maxSpanBorder,
      isDark,
      colors.text,
      colors.textSecondary,
      colors.textMuted,
      colors.surface,
      groundColor,
    ]
  );

  const selectedCatMeta = selectedDatum
    ? CATEGORY_META[selectedDatum.tower.category] ?? CATEGORY_META.tower
    : null;
  const selectedCatColor = selectedDatum
    ? getCategoryColor(selectedDatum.tower.category)
    : colors.primary;

  const selectedTypeExt = useMemo(() => {
    if (!selectedDatum) return '—';
    const type = selectedDatum.tower.towerType.trim();
    const ext = formatExtension(selectedDatum.tower.extension);
    if (type && ext) return `${type} · ${ext}`;
    return type || ext || '—';
  }, [selectedDatum]);

  const touchesMaxSpan = Boolean(
    selectedDatum &&
      (selectedDatum.spanFromPrev?.isLongest || selectedDatum.spanToNext?.isLongest)
  );

  const maxSpanLength = summary.longestSpan?.meters ?? null;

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
              backgroundColor: colors.surface,
              borderColor: cardBorder,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          {/* Sheet handle */}
          <GlassGrabber />

          {/* Header */}
          <View style={[styles.header, { borderBottomColor: cardBorder }]}>
            <BrandLogo size={32} />
            <View style={styles.headerTextWrap}>
              <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
                Span &amp; Elevation Profile
              </Text>
              <Text numberOfLines={1} style={[styles.headerSubtitle, { color: colors.textMuted }]}>
                {line
                  ? `${line.name} · ${line.voltageLabel}`
                  : 'Transmission line vertical profile'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.75}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: isDark ? 'rgba(148,163,184,0.12)' : '#F2F2F7',
                  borderColor: cardBorder,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Close profile"
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Body */}
          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.stateText, { color: colors.textMuted }]}>
                Loading span &amp; elevation profile…
              </Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.centerState}>
              <Ionicons name="alert-circle-outline" size={38} color={colors.danger} />
              <Text style={[styles.stateTitle, { color: colors.text }]}>Failed to Load</Text>
              <Text style={[styles.stateText, { color: colors.textMuted }]}>{errorMsg}</Text>
              <TouchableOpacity
                onPress={() => setReloadTick((t) => t + 1)}
                activeOpacity={0.8}
                style={[styles.retryBtn, { backgroundColor: colors.primary }]}
              >
                <Ionicons name="refresh" size={16} color={colors.primaryText} />
                <Text style={[styles.retryBtnText, { color: colors.primaryText }]}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : summary.items.length === 0 ? (
            <View style={styles.centerState}>
              <Ionicons name="stats-chart-outline" size={40} color={colors.textMuted} />
              <Text style={[styles.stateTitle, { color: colors.text }]}>No Towers Found</Text>
              <Text style={[styles.stateText, { color: colors.textMuted }]}>
                Import or add tower locations for this line to visualize its span &amp; elevation profile.
              </Text>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {/* Helper tip */}
              <View
                style={[
                  styles.tipBanner,
                  {
                    backgroundColor: colors.infoSoft,
                    borderColor: isDark ? 'rgba(96, 165, 250, 0.3)' : '#BFDBFE',
                  },
                ]}
              >
                <Ionicons name="information-circle" size={16} color={colors.info} />
                <Text style={[styles.tipText, { color: colors.textSecondary }]}>
                  Scroll left/right to inspect every span &amp; height. Tap any tower bar for details.
                </Text>
              </View>

              {/* 3 Summary KPI cards */}
              <View style={styles.kpiRow}>
                {/* Longest Span KPI */}
                <TouchableOpacity
                  activeOpacity={summary.longestSpan ? 0.78 : 1}
                  disabled={!summary.longestSpan}
                  onPress={() => {
                    if (summary.longestSpan) {
                      scrollToProfileIndex(summary.longestSpan.index);
                    }
                  }}
                  style={[
                    styles.kpiCard,
                    {
                      backgroundColor: summary.longestSpan ? maxSpanBg : cardBg,
                      borderColor: summary.longestSpan
                        ? maxSpanBorder
                        : cardBorder,
                    },
                  ]}
                >
                  <View style={styles.kpiTopRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.kpiLabel,
                        { color: summary.longestSpan ? maxSpanColor : colors.textMuted },
                      ]}
                    >
                      Longest Span
                    </Text>
                    {summary.longestSpan ? (
                      <View style={[styles.kpiMiniTag, { backgroundColor: maxSpanColor }]}>
                        <Text style={styles.kpiMiniTagText}>MAX</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.kpiValue,
                      { color: summary.longestSpan ? (isDark ? '#FECACA' : '#991B1B') : colors.text },
                    ]}
                  >
                    {summary.longestSpan
                      ? `${Math.round(summary.longestSpan.meters)} m`
                      : '—'}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.kpiSub,
                      { color: summary.longestSpan ? (isDark ? '#FCA5A5' : '#B91C1C') : colors.textMuted },
                    ]}
                  >
                    {summary.longestSpan
                      ? `${summary.longestSpan.fromLabel} → ${summary.longestSpan.toLabel}`
                      : 'Need 2+ towers'}
                  </Text>
                </TouchableOpacity>

                {/* Highest Tower KPI */}
                <TouchableOpacity
                  activeOpacity={summary.highestTower ? 0.78 : 1}
                  disabled={!summary.highestTower}
                  onPress={() => {
                    if (summary.highestTower) {
                      scrollToProfileIndex(summary.highestTower.index);
                    }
                  }}
                  style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}
                >
                  <Text numberOfLines={1} style={[styles.kpiLabel, { color: colors.textMuted }]}>
                    Highest (RL)
                  </Text>
                  <Text numberOfLines={1} style={[styles.kpiValue, { color: colors.text }]}>
                    {summary.highestTower
                      ? `${Math.round(summary.highestTower.elevationM)} m`
                      : '—'}
                  </Text>
                  <Text numberOfLines={1} style={[styles.kpiSub, { color: colors.textMuted }]}>
                    {summary.highestTower
                      ? `Loc ${summary.highestTower.locLabel}`
                      : 'No RL recorded'}
                  </Text>
                </TouchableOpacity>

                {/* Total Towers KPI */}
                <View style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                  <Text numberOfLines={1} style={[styles.kpiLabel, { color: colors.textMuted }]}>
                    Total Towers
                  </Text>
                  <Text numberOfLines={1} style={[styles.kpiValue, { color: colors.primary }]}>
                    {summary.totalTowers}
                  </Text>
                  <Text numberOfLines={1} style={[styles.kpiSub, { color: colors.textMuted }]}>
                    {line && line.totalLengthKm > 0
                      ? `${line.totalLengthKm.toFixed(1)} km line`
                      : `${summary.elevationCount} with RL`}
                  </Text>
                </View>
              </View>

              {/* Profile Chart Card */}
              <View style={[styles.chartCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.chartHeaderRow}>
                  <View style={styles.chartTitleWrap}>
                    <Ionicons name="analytics" size={16} color={colors.primary} />
                    <Text style={[styles.chartTitle, { color: colors.text }]}>
                      Elevation &amp; Span Profile
                    </Text>
                  </View>

                  {summary.longestSpan ? (
                    <TouchableOpacity
                      activeOpacity={0.78}
                      onPress={() => scrollToProfileIndex(summary.longestSpan!.index)}
                      style={[
                        styles.jumpMaxBtn,
                        {
                          backgroundColor: isDark ? 'rgba(217, 119, 6, 0.2)' : '#FEF3C7',
                          borderColor: maxSpanAccent,
                        },
                      ]}
                    >
                      <Ionicons name="warning" size={12} color={maxSpanAccent} />
                      <Text style={[styles.jumpMaxText, { color: maxSpanAccent }]}>
                        Jump MAX
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Category Legend */}
                <View style={styles.legendRow}>
                  {CATEGORY_ORDER.map((cat) => {
                    const count = summary.categoryCounts[cat];
                    if (count === 0 && cat !== 'tower') return null;
                    const meta = CATEGORY_META[cat];
                    const dotColor = getCategoryColor(cat);
                    return (
                      <View key={cat} style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: dotColor }]} />
                        <Text style={[styles.legendText, { color: colors.textMuted }]}>
                          {meta.label} ({count})
                        </Text>
                      </View>
                    );
                  })}
                  <View style={styles.legendItem}>
                    <View style={[styles.legendLine, { backgroundColor: maxSpanColor }]} />
                    <Text style={[styles.legendText, { color: maxSpanColor, fontWeight: '700' }]}>
                      Longest Span
                    </Text>
                  </View>
                </View>

                {/* Fixed RL Axis + Scrollable Profile Bars */}
                <View style={styles.chartStage}>
                  {/* Fixed Y Axis Labels */}
                  <View style={styles.yAxis}>
                    <View style={styles.yAxisBars}>
                      <Text style={[styles.yAxisLabel, { color: colors.textMuted }]}>
                        {summary.maxElevationM !== null ? `${Math.round(summary.maxElevationM)}m` : 'Max'}
                      </Text>
                      <Text style={[styles.yAxisLabel, { color: colors.textMuted }]}>
                        {summary.midElevationM !== null ? `${Math.round(summary.midElevationM)}m` : 'Mid'}
                      </Text>
                      <Text style={[styles.yAxisLabel, { color: colors.textMuted }]}>
                        {summary.minElevationM !== null ? `${Math.round(summary.minElevationM)}m` : 'RL'}
                      </Text>
                    </View>
                    <View style={styles.yAxisBottomSpacer}>
                      <Text style={[styles.yAxisFootText, { color: colors.textMuted }]}>Loc</Text>
                    </View>
                  </View>

                  {/* Scrollable area with background gridlines */}
                  <View style={styles.chartScrollWrap}>
                    {/* Horizontal guide lines */}
                    <View pointerEvents="none" style={styles.gridOverlay}>
                      <View
                        style={[
                          styles.gridLine,
                          {
                            top: BAR_ZONE_HEIGHT - MAX_BAR_HEIGHT,
                            borderTopColor: gridLineColor,
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.gridLine,
                          {
                            top: BAR_ZONE_HEIGHT - (MAX_BAR_HEIGHT + MIN_BAR_HEIGHT) / 2,
                            borderTopColor: gridLineColor,
                          },
                        ]}
                      />
                      <View
                        style={[
                          styles.gridLine,
                          {
                            top: BAR_ZONE_HEIGHT - MIN_BAR_HEIGHT,
                            borderTopColor: gridLineColor,
                          },
                        ]}
                      />
                    </View>

                    <FlatList
                      ref={listRef}
                      horizontal
                      data={summary.items}
                      keyExtractor={(item) => item.tower.id}
                      renderItem={renderProfileItem}
                      getItemLayout={getItemLayout}
                      showsHorizontalScrollIndicator
                      initialNumToRender={12}
                      maxToRenderPerBatch={14}
                      windowSize={7}
                      contentContainerStyle={styles.flatListContent}
                      onScrollToIndexFailed={(info) => {
                        listRef.current?.scrollToOffset({
                          offset: info.index * SLOT_WIDTH,
                          animated: true,
                        });
                      }}
                    />
                  </View>
                </View>

                {summary.elevationCount === 0 ? (
                  <Text style={[styles.missingRlNote, { color: colors.textMuted }]}>
                    No RL elevation values recorded in this line yet — showing uniform tower pole markers with span distances.
                  </Text>
                ) : null}
              </View>

              {/* Selected Tower Detail Card */}
              {selectedDatum && selectedCatMeta ? (
                <View
                  style={[
                    styles.detailCard,
                    {
                      backgroundColor: cardBg,
                      borderColor: touchesMaxSpan ? maxSpanBorder : cardBorder,
                    },
                  ]}
                >
                  {/* Detail Header */}
                  <View style={styles.detailHeader}>
                    <View style={styles.detailTitleBlock}>
                      <View style={styles.detailBadgeRow}>
                        <View
                          style={[
                            styles.catPill,
                            {
                              backgroundColor: isDark
                                ? 'rgba(15, 23, 42, 0.7)'
                                : '#FFFFFF',
                              borderColor: selectedCatColor,
                            },
                          ]}
                        >
                          <Ionicons
                            name={selectedCatMeta.icon}
                            size={12}
                            color={selectedCatColor}
                          />
                          <Text style={[styles.catPillText, { color: selectedCatColor }]}>
                            {selectedCatMeta.label}
                          </Text>
                        </View>
                        <Text style={[styles.indexCounter, { color: colors.textMuted }]}>
                          {selectedDatum.index + 1} / {summary.items.length}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[styles.detailLocTitle, { color: colors.text }]}
                      >
                        Loc {selectedDatum.locLabel}
                      </Text>
                      {selectedDatum.tower.name.trim() &&
                      selectedDatum.tower.name.trim() !== selectedDatum.locLabel ? (
                        <Text
                          numberOfLines={1}
                          style={[styles.detailSubName, { color: colors.textMuted }]}
                        >
                          {selectedDatum.tower.name}
                        </Text>
                      ) : null}
                    </View>

                    {onLocateTower ? (
                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={() => handleLocate(selectedDatum.tower)}
                        style={[styles.locateBtn, { backgroundColor: colors.primary }]}
                      >
                        <Ionicons name="locate" size={16} color={colors.primaryText} />
                        <Text style={[styles.locateBtnText, { color: colors.primaryText }]}>
                          Locate on Map
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {/* Risk callout if tower borders the longest span */}
                  {touchesMaxSpan && maxSpanLength !== null ? (
                    <View
                      style={[
                        styles.riskBanner,
                        {
                          backgroundColor: maxSpanBg,
                          borderColor: maxSpanBorder,
                        },
                      ]}
                    >
                      <Ionicons name="warning" size={14} color={maxSpanColor} />
                      <Text
                        style={[
                          styles.riskBannerText,
                          { color: isDark ? '#FECACA' : '#991B1B' },
                        ]}
                      >
                        Borders longest span ({Math.round(maxSpanLength)} m) — check sag &amp; ground clearance.
                      </Text>
                    </View>
                  ) : null}

                  {/* Metadata Grid */}
                  <View style={styles.metaGrid}>
                    <View
                      style={[
                        styles.metaCell,
                        { backgroundColor: colors.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Type / Ext</Text>
                      <Text numberOfLines={1} style={[styles.metaValue, { color: colors.text }]}>
                        {selectedTypeExt}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.metaCell,
                        { backgroundColor: colors.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Height RL</Text>
                      <Text numberOfLines={1} style={[styles.metaValue, { color: colors.text }]}>
                        {selectedDatum.hasElevation
                          ? formatRl(selectedDatum.tower.elevationM)
                          : 'Not recorded'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.metaCell,
                        { backgroundColor: colors.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Chainage</Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.metaValue, styles.monoText, { color: colors.text }]}
                      >
                        {Number.isFinite(selectedDatum.tower.cumulativeKm)
                          ? `${selectedDatum.tower.cumulativeKm.toFixed(2)} km`
                          : '—'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.metaCell,
                        {
                          backgroundColor: selectedDatum.spanFromPrev?.isLongest
                            ? maxSpanBg
                            : colors.surface,
                          borderColor: selectedDatum.spanFromPrev?.isLongest
                            ? maxSpanBorder
                            : cardBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaLabel,
                          {
                            color: selectedDatum.spanFromPrev?.isLongest
                              ? maxSpanColor
                              : colors.textMuted,
                          },
                        ]}
                      >
                        Prev Span{selectedDatum.spanFromPrev?.isLongest ? ' · MAX' : ''}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.metaValue,
                          {
                            color: selectedDatum.spanFromPrev?.isLongest
                              ? isDark
                                ? '#FECACA'
                                : '#991B1B'
                              : colors.text,
                          },
                        ]}
                      >
                        {selectedDatum.spanFromPrev
                          ? `${Math.round(selectedDatum.spanFromPrev.meters)} m${selectedDatum.spanFromPrev.isEstimated ? ' ~' : ''}`
                          : 'Start'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.metaCell,
                        {
                          backgroundColor: selectedDatum.spanToNext?.isLongest
                            ? maxSpanBg
                            : colors.surface,
                          borderColor: selectedDatum.spanToNext?.isLongest
                            ? maxSpanBorder
                            : cardBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaLabel,
                          {
                            color: selectedDatum.spanToNext?.isLongest
                              ? maxSpanColor
                              : colors.textMuted,
                          },
                        ]}
                      >
                        Next Span{selectedDatum.spanToNext?.isLongest ? ' · MAX' : ''}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.metaValue,
                          {
                            color: selectedDatum.spanToNext?.isLongest
                              ? isDark
                                ? '#FECACA'
                                : '#991B1B'
                              : colors.text,
                          },
                        ]}
                      >
                        {selectedDatum.spanToNext
                          ? `${Math.round(selectedDatum.spanToNext.meters)} m${selectedDatum.spanToNext.isEstimated ? ' ~' : ''}`
                          : 'End'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.metaCell,
                        { backgroundColor: colors.surface, borderColor: cardBorder },
                      ]}
                    >
                      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>Deviation</Text>
                      <Text numberOfLines={1} style={[styles.metaValue, { color: colors.text }]}>
                        {selectedDatum.tower.deviationAngle.trim() || '—'}
                      </Text>
                    </View>
                  </View>

                  {/* Crossings row */}
                  <View
                    style={[
                      styles.crossingsBox,
                      { backgroundColor: colors.surface, borderColor: cardBorder },
                    ]}
                  >
                    <View style={styles.crossingsLabelRow}>
                      <Ionicons
                        name="swap-horizontal"
                        size={14}
                        color={
                          selectedDatum.tower.crossings.trim()
                            ? getCategoryColor('crossing')
                            : colors.textMuted
                        }
                      />
                      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                        Crossings
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.crossingsValue,
                        {
                          color: selectedDatum.tower.crossings.trim()
                            ? colors.text
                            : colors.textMuted,
                        },
                      ]}
                    >
                      {selectedDatum.tower.crossings.trim() || 'None recorded'}
                    </Text>
                  </View>

                  {/* Prev / Next quick stepper */}
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      activeOpacity={0.75}
                      disabled={selectedDatum.index === 0}
                      onPress={() => scrollToProfileIndex(selectedDatum.index - 1)}
                      style={[
                        styles.stepperBtn,
                        {
                          backgroundColor: colors.surface,
                          borderColor: cardBorder,
                          opacity: selectedDatum.index === 0 ? 0.4 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="chevron-back" size={16} color={colors.text} />
                      <Text style={[styles.stepperText, { color: colors.text }]}>Prev Tower</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.75}
                      disabled={selectedDatum.index >= summary.items.length - 1}
                      onPress={() => scrollToProfileIndex(selectedDatum.index + 1)}
                      style={[
                        styles.stepperBtn,
                        {
                          backgroundColor: colors.surface,
                          borderColor: cardBorder,
                          opacity: selectedDatum.index >= summary.items.length - 1 ? 0.4 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.stepperText, { color: colors.text }]}>Next Tower</Text>
                      <Ionicons name="chevron-forward" size={16} color={colors.text} />
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 56,
    gap: 10,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  tipBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  tipText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 2,
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  kpiLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  kpiMiniTag: {
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  kpiMiniTagText: {
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  kpiValue: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  kpiSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  chartCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 12,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  chartTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chartTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  jumpMaxBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  jumpMaxText: {
    fontSize: 11,
    fontWeight: '800',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLine: {
    width: 12,
    height: 3,
    borderRadius: 2,
  },
  legendText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  chartStage: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  yAxis: {
    width: 42,
    paddingRight: 6,
  },
  yAxisBars: {
    height: BAR_ZONE_HEIGHT,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: BAR_ZONE_HEIGHT - MAX_BAR_HEIGHT - 7,
    paddingBottom: MIN_BAR_HEIGHT - 7,
  },
  yAxisLabel: {
    fontSize: 9.5,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  yAxisBottomSpacer: {
    height: LABEL_ZONE_HEIGHT + 2,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingBottom: 10,
  },
  yAxisFootText: {
    fontSize: 9.5,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  chartScrollWrap: {
    flex: 1,
    overflow: 'hidden',
  },
  gridOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: BAR_ZONE_HEIGHT,
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  flatListContent: {
    paddingRight: 8,
  },
  barZone: {
    height: BAR_ZONE_HEIGHT,
    justifyContent: 'flex-end',
    position: 'relative',
  },
  towerTouchCol: {
    height: BAR_ZONE_HEIGHT,
    justifyContent: 'flex-end',
    alignItems: 'center',
    zIndex: 3,
  },
  rlLabel: {
    fontSize: 9.5,
    fontFamily: MONO_FONT,
  },
  barOuter: {
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    alignItems: 'center',
    paddingTop: 3,
    overflow: 'hidden',
  },
  barCap: {
    width: 14,
    height: 3,
    borderRadius: 2,
  },
  selectedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    marginTop: 5,
  },
  missingPoleWrap: {
    width: BAR_WIDTH,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  missingPoleCap: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    marginBottom: 1,
  },
  missingPoleStem: {
    width: 0,
    flex: 1,
    borderLeftWidth: 2,
    borderStyle: 'dashed',
  },
  spanGapWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  maxTag: {
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  maxTagText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  spanPill: {
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: SPAN_GAP_WIDTH - 4,
  },
  spanPillText: {
    fontSize: 9.5,
    fontFamily: MONO_FONT,
  },
  groundLine: {
    height: 2,
    width: '100%',
  },
  labelZone: {
    height: LABEL_ZONE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  locBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: TOWER_COL_WIDTH - 4,
  },
  locText: {
    fontSize: 11,
    textAlign: 'center',
  },
  catMicroTag: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  catMicroSpacer: {
    height: 11,
  },
  missingRlNote: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
    fontStyle: 'italic',
  },
  detailCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  detailTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  detailBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 99,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  indexCounter: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: MONO_FONT,
  },
  detailLocTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  detailSubName: {
    fontSize: 12,
    marginTop: 1,
  },
  locateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  locateBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  riskBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  riskBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaCell: {
    width: '31%',
    flexGrow: 1,
    minWidth: 94,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 2,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  metaValue: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  monoText: {
    fontFamily: MONO_FONT,
  },
  crossingsBox: {
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  crossingsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  crossingsValue: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  stepperBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  stepperText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
