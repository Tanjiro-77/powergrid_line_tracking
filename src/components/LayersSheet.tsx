import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { VOLTAGE_FILTERS } from '@/src/constants/theme';
import { getReadableOnColor } from '@/src/constants/theme';
import { useTheme } from '@/src/context/ThemeContext';
import { setAllLinesVisibility, updateLineVisibility } from '@/src/db/database';
import {
  LayerVisibilityOptions,
  TransmissionLine,
  VoltageClass,
} from '@/src/types/grid';

interface LayersSheetProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
  voltageFilter: 'ALL' | VoltageClass;
  onVoltageFilterChange: (v: 'ALL' | VoltageClass) => void;
  layerOptions: LayerVisibilityOptions;
  onLayerOptionsChange: (next: LayerVisibilityOptions) => void;
  onFitToLine: (line: TransmissionLine) => void;
  onRefresh: () => Promise<void>;
}

export function LayersSheet({
  visible,
  onClose,
  lines,
  voltageFilter,
  onVoltageFilterChange,
  layerOptions,
  onLayerOptionsChange,
  onFitToLine,
  onRefresh,
}: LayersSheetProps) {
  const { colors } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');

  const visibleCount = useMemo(
    () => lines.filter((l) => l.visible).length,
    [lines]
  );
  const visibilityRatio = lines.length > 0 ? visibleCount / lines.length : 0;
  const visibilityPct = Math.round(visibilityRatio * 100);

  const filteredLines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lines.filter((l) => {
      if (voltageFilter !== 'ALL' && l.voltageClass !== voltageFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.voltageLabel.toLowerCase().includes(q) ||
        l.endAName.toLowerCase().includes(q) ||
        l.endBName.toLowerCase().includes(q) ||
        l.fileName.toLowerCase().includes(q)
      );
    });
  }, [lines, voltageFilter, searchQuery]);

  const toggleLine = async (line: TransmissionLine) => {
    await updateLineVisibility(line.id, !line.visible);
    await onRefresh();
  };

  const toggleAll = async (nextVisible: boolean) => {
    await setAllLinesVisibility(nextVisible);
    await onRefresh();
  };

  const categoryChip = (
    key: keyof LayerVisibilityOptions,
    label: string,
    icon: keyof typeof Ionicons.glyphMap
  ) => {
    const active = layerOptions[key];
    return (
      <TouchableOpacity
        key={key}
        onPress={() => onLayerOptionsChange({ ...layerOptions, [key]: !active })}
        activeOpacity={0.75}
        style={[
          styles.catChip,
          {
            backgroundColor: active ? colors.primary : colors.bg,
            borderColor: active ? colors.primary : colors.border,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={15}
          color={active ? colors.primaryText : colors.textSecondary}
        />
        <Text
          style={[
            styles.catChipText,
            { color: active ? colors.primaryText : colors.text },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismissArea} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <GlassGrabber />
          <View style={styles.header}>
            <BrandLogo size={36} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Transmission Layers</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Manage corridor visibility & map overlays
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Close layers sheet"
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Compact visible-vs-total summary strip with progress bar */}
          <View
            style={[
              styles.summaryStrip,
              { backgroundColor: colors.bg, borderColor: colors.border },
            ]}
          >
            <View style={styles.summaryTopRow}>
              <View style={styles.summaryLabelRow}>
                <Ionicons name="layers" size={14} color={colors.primary} />
                <Text style={[styles.summaryText, { color: colors.text }]}>
                  {visibleCount} of {lines.length} lines visible
                </Text>
              </View>
              <View
                style={[
                  styles.pctBadge,
                  {
                    backgroundColor:
                      visibleCount === lines.length && lines.length > 0
                        ? colors.successSoft
                        : colors.infoSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pctText,
                    {
                      color:
                        visibleCount === lines.length && lines.length > 0
                          ? colors.success
                          : colors.primary,
                    },
                  ]}
                >
                  {visibilityPct}%
                </Text>
              </View>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${visibilityPct}%`,
                    backgroundColor:
                      visibleCount === lines.length && lines.length > 0
                        ? colors.success
                        : colors.primary,
                  },
                ]}
              />
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {/* Voltage filter chips */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              VOLTAGE FILTER
            </Text>
            <Text style={[styles.helperCaption, { color: colors.textSecondary }]}>
              Filter loaded corridors by rated kV class to declutter dense regions.
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {VOLTAGE_FILTERS.map((vf) => {
                const active = voltageFilter === vf.key;
                return (
                  <TouchableOpacity
                    key={vf.key}
                    onPress={() => onVoltageFilterChange(vf.key)}
                    activeOpacity={0.75}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colors.primary : colors.bg,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: active ? colors.primaryText : colors.text },
                      ]}
                    >
                      {vf.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Folder category sub-toggles */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              MAP FEATURES
            </Text>
            <Text style={[styles.helperCaption, { color: colors.textSecondary }]}>
              Line Path: route corridors · Towers: structure pins · Substations: S/S ends ·
              Crossings: road/rail/river markers.
            </Text>
            <View style={styles.catGrid}>
              {categoryChip('towers', 'Towers', 'location')}
              {categoryChip('polylines', 'Line Path', 'git-commit')}
              {categoryChip('substations', 'Substations', 'business')}
              {categoryChip('crossings', 'Crossings', 'warning')}
              {categoryChip('patrolHeatmap', 'Patrol Age', 'flame')}
              {categoryChip('rowCorridor', 'RoW Band', 'resize')}
            </View>
            {layerOptions.patrolHeatmap && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8, marginBottom: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#34C759' }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>{'<30d OK'}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#FF9500' }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>30–90d</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#FF3B30' }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>{'>90d / Unpatrolled'}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#FF2D55' }} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textSecondary }}>Issue</Text>
                </View>
              </View>
            )}
            {layerOptions.rowCorridor && (
              <Text style={[styles.helperCaption, { color: colors.textSecondary, marginTop: 6 }]}>
                Reference RoW bands: 765kV 67m · 400kV 46m · 220kV 35m · 132kV 27m (adjustable).
              </Text>
            )}

            {/* Bulk Show / Hide */}
            <View style={styles.bulkRow}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 0, marginBottom: 0 }]}>
                LOADED LINES ({filteredLines.length})
              </Text>
              <View style={styles.bulkBtns}>
                <TouchableOpacity
                  onPress={() => toggleAll(true)}
                  style={[styles.bulkBtn, { backgroundColor: colors.infoSoft }]}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                >
                  <Text style={[styles.bulkBtnText, { color: colors.primary }]}>Show All</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => toggleAll(false)}
                  style={[styles.bulkBtn, { backgroundColor: colors.surfaceAlt }]}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                >
                  <Text style={[styles.bulkBtnText, { color: colors.textSecondary }]}>
                    Hide All
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Inline Search Lines Input */}
            <View
              style={[
                styles.searchWrap,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <Ionicons name="search" size={17} color={colors.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search lines by name, kV, or substation..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
                autoCorrect={false}
                clearButtonMode="never"
                returnKeyType="search"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Clear line search"
                >
                  <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {filteredLines.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Ionicons name="layers-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {searchQuery.trim().length > 0
                    ? `No lines match "${searchQuery.trim()}".`
                    : 'No lines match this filter. Import KML/KMZ files or load sample lines from the Lines tab.'}
                </Text>
                {(searchQuery.trim().length > 0 || voltageFilter !== 'ALL') && (
                  <TouchableOpacity
                    onPress={() => {
                      setSearchQuery('');
                      onVoltageFilterChange('ALL');
                    }}
                    style={[styles.clearFilterBtn, { backgroundColor: colors.infoSoft }]}
                  >
                    <Text style={[styles.clearFilterText, { color: colors.primary }]}>
                      Reset Filters
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              filteredLines.map((line) => (
                <View
                  key={line.id}
                  style={[
                    styles.lineCard,
                    {
                      backgroundColor: colors.bg,
                      borderColor: line.visible ? colors.border : `${colors.border}99`,
                      opacity: line.visible ? 1 : 0.72,
                    },
                  ]}
                >
                  <View style={[styles.colorBar, { backgroundColor: line.color }]} />
                  <View style={styles.lineInfo}>
                    <Text style={[styles.lineName, { color: colors.text }]} numberOfLines={2}>
                      {line.name}
                    </Text>
                    <View style={styles.metaRow}>
                      <View
                        style={[
                          styles.voltageBadge,
                          { backgroundColor: line.color, borderColor: line.color },
                        ]}
                      >
                        <Text style={[styles.voltageText, { color: getReadableOnColor(line.color) }]}>
                          {line.voltageLabel}
                          {line.circuitType !== 'UNKNOWN' ? ` ${line.circuitType}` : ''}
                        </Text>
                      </View>
                      <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                        {line.totalLengthKm.toFixed(1)} km · {line.towerCount} twrs
                      </Text>
                    </View>
                  </View>
                  <View style={styles.lineActions}>
                    <TouchableOpacity
                      onPress={() => {
                        onFitToLine(line);
                        onClose();
                      }}
                      style={[
                        styles.fitBtn,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                      activeOpacity={0.75}
                      accessibilityLabel={`Fit to ${line.name}`}
                    >
                      <Ionicons name="scan" size={18} color={colors.primary} />
                    </TouchableOpacity>
                    <View style={styles.switchWrap}>
                      <Switch
                        value={line.visible}
                        onValueChange={() => toggleLine(line)}
                        trackColor={{ false: colors.surfaceAlt, true: `${line.color}88` }}
                        thumbColor={line.visible ? line.color : colors.textMuted}
                      />
                    </View>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '84%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    paddingBottom: 20,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryStrip: {
    marginHorizontal: 18,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    gap: 8,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pctBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pctText: {
    fontSize: 11.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  body: {
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 10,
    marginBottom: 3,
  },
  helperCaption: {
    fontSize: 11.5,
    lineHeight: 16,
    marginBottom: 8,
  },
  chipRow: {
    gap: 8,
    paddingBottom: 4,
  },
  filterChip: {
    paddingHorizontal: 15,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    minHeight: 38,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  catChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  bulkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  bulkBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  bulkBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  bulkBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    paddingVertical: 0,
  },
  lineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 9,
  },
  colorBar: {
    width: 7,
    alignSelf: 'stretch',
  },
  lineInfo: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  lineName: {
    fontSize: 14.5,
    fontWeight: '800',
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  voltageBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  voltageText: {
    fontSize: 11,
    fontWeight: '800',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  lineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  fitBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchWrap: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 20,
    alignItems: 'center',
    gap: 9,
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  clearFilterBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
    marginTop: 2,
  },
  clearFilterText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
