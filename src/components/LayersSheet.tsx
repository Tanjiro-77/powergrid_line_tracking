import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VOLTAGE_FILTERS } from '@/src/constants/theme';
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

  const filteredLines =
    voltageFilter === 'ALL'
      ? lines
      : lines.filter((l) => l.voltageClass === voltageFilter);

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
        style={[
          styles.catChip,
          {
            backgroundColor: active ? colors.primary : colors.surfaceAlt,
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
            { color: active ? colors.primaryText : colors.textSecondary },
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
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: colors.text }]}>Transmission Layers</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {lines.filter((l) => l.visible).length} of {lines.length} lines visible
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* Voltage filter chips */}
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              VOLTAGE FILTER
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
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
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
            <View style={styles.catGrid}>
              {categoryChip('towers', 'Towers', 'location')}
              {categoryChip('polylines', 'Line Path', 'git-commit')}
              {categoryChip('substations', 'Substations', 'business')}
              {categoryChip('crossings', 'Crossings', 'warning')}
            </View>

            {/* Bulk Show / Hide */}
            <View style={styles.bulkRow}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted, marginTop: 0 }]}>
                LOADED LINES ({filteredLines.length})
              </Text>
              <View style={styles.bulkBtns}>
                <TouchableOpacity
                  onPress={() => toggleAll(true)}
                  style={[styles.bulkBtn, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Text style={[styles.bulkBtnText, { color: colors.primary }]}>Show All</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => toggleAll(false)}
                  style={[styles.bulkBtn, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Text style={[styles.bulkBtnText, { color: colors.textSecondary }]}>
                    Hide All
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {filteredLines.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Ionicons name="layers-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No lines match this filter. Import KML/KMZ files or load sample lines from the
                  Lines tab.
                </Text>
              </View>
            ) : (
              filteredLines.map((line) => (
                <View
                  key={line.id}
                  style={[
                    styles.lineCard,
                    { backgroundColor: colors.bg, borderColor: colors.border },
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
                          { backgroundColor: `${line.color}22`, borderColor: line.color },
                        ]}
                      >
                        <Text style={[styles.voltageText, { color: line.color }]}>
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
                      style={[styles.fitBtn, { backgroundColor: colors.surfaceAlt }]}
                      accessibilityLabel={`Fit to ${line.name}`}
                    >
                      <Ionicons name="scan" size={16} color={colors.primary} />
                    </TouchableOpacity>
                    <Switch
                      value={line.visible}
                      onValueChange={() => toggleLine(line)}
                      trackColor={{ false: colors.surfaceAlt, true: `${line.color}88` }}
                      thumbColor={line.visible ? line.color : colors.textMuted}
                    />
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
    maxHeight: '80%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingBottom: 24,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 10,
    marginBottom: 8,
  },
  chipRow: {
    gap: 8,
    paddingBottom: 4,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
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
    marginBottom: 12,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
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
    marginTop: 4,
    marginBottom: 10,
  },
  bulkBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  bulkBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bulkBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  lineCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 9,
  },
  colorBar: {
    width: 6,
    alignSelf: 'stretch',
  },
  lineInfo: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  lineName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  voltageBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  voltageText: {
    fontSize: 11,
    fontWeight: '800',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
  },
  lineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  fitBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
});
