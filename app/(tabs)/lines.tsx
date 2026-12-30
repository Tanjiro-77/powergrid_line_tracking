import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppleLargeHeader,
  GlassIconButton,
  GlassScreenEnter,
} from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { ExportModal } from '@/src/components/ExportModal';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { ImportReportModal } from '@/src/components/ImportReportModal';
import { LineAnalyticsModal } from '@/src/components/LineAnalyticsModal';
import { MergeLinesModal } from '@/src/components/MergeLinesModal';
import { SurveyModal } from '@/src/components/SurveyModal';
import { TowerManagerModal } from '@/src/components/TowerManagerModal';
import { getUiStrings } from '@/src/constants/i18n';
import { getReadableOnColor, PICKER_COLORS } from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteLine,
  deleteLinesBulk,
  deleteSampleLines,
  getPatrolCoverageByLine,
  getTowerById,
  setLinesVisibilityBulk,
  updateLineMetadata,
  updateLineVisibility,
} from '@/src/db/database';
import {
  CircuitType,
  LinePatrolCoverage,
  Tower,
  TransmissionLine,
  VoltageClass,
} from '@/src/types/grid';
import {
  pickAndImportKmlFiles,
  pickFolderAndImportKmlFiles,
} from '@/src/utils/importer';

const VOLTAGE_OPTIONS: { cls: VoltageClass; label: string }[] = [
  { cls: 'HVDC', label: '±800kV HVDC' },
  { cls: '765kV', label: '765kV' },
  { cls: '400kV', label: '400kV' },
  { cls: '220kV', label: '220kV' },
  { cls: '132kV', label: '132kV' },
  { cls: 'OTHER', label: 'Other' },
];
const QUICK_VOLTAGE_CHIPS: { key: 'ALL' | VoltageClass; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: '765kV', label: '765kV' },
  { key: '400kV', label: '400kV' },
  { key: '220kV', label: '220kV' },
  { key: '132kV', label: '132kV' },
];
const CIRCUIT_OPTIONS: CircuitType[] = ['S/C', 'D/C', 'M/C', 'LILO', 'HVDC', 'UNKNOWN'];

export default function LinesScreen() {
  const { colors } = useTheme();
  const { settings } = useSettings();
  const t = getUiStrings(settings.language);
  const {
    lines,
    refreshLines,
    loadSampleData,
    requestMapJump,
    lastImportReport,
    setLastImportReport,
  } = useGrid();

  const [importing, setImporting] = useState(false);

  // Search & quick voltage filter
  const [searchQuery, setSearchQuery] = useState('');
  const [voltageFilter, setVoltageFilter] = useState<'ALL' | VoltageClass>('ALL');

  // Bulk select / manage mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Full edit line modal state
  const [editLine, setEditLine] = useState<TransmissionLine | null>(null);
  const [editName, setEditName] = useState('');
  const [editVoltageClass, setEditVoltageClass] = useState<VoltageClass>('400kV');
  const [editVoltageLabel, setEditVoltageLabel] = useState('400kV');
  const [editCircuit, setEditCircuit] = useState<CircuitType>('D/C');
  const [editEndA, setEditEndA] = useState('');
  const [editEndB, setEditEndB] = useState('');
  const [editColor, setEditColor] = useState('');
  const [customHex, setCustomHex] = useState('');

  // Tower Manager + Survey + Export + Help modals
  const [managerLineId, setManagerLineId] = useState<string | null>(null);
  const [surveyVisible, setSurveyVisible] = useState(false);
  const [surveyLineId, setSurveyLineId] = useState('');
  const [editingTower, setEditingTower] = useState<Tower | null>(null);
  const [exportLineIds, setExportLineIds] = useState<string[] | undefined>(undefined);
  const [exportVisible, setExportVisible] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);
  const [mergeVisible, setMergeVisible] = useState(false);
  const [analyticsLineId, setAnalyticsLineId] = useState<string | null>(null);
  const analyticsLine = lines.find((l) => l.id === analyticsLineId) || null;
  const [coverageMap, setCoverageMap] = useState<Record<string, LinePatrolCoverage>>({});

  useEffect(() => {
    getPatrolCoverageByLine()
      .then(setCoverageMap)
      .catch(() => setCoverageMap({}));
  }, [lines]);

  const managerLine = lines.find((l) => l.id === managerLineId) || null;
  const totalTowers = useMemo(() => lines.reduce((s, l) => s + l.towerCount, 0), [lines]);
  const totalKm = useMemo(() => lines.reduce((s, l) => s + l.totalLengthKm, 0), [lines]);
  const visibleCount = useMemo(() => lines.filter((l) => l.visible).length, [lines]);
  const hasSamples = useMemo(() => lines.some((l) => l.isSample), [lines]);

  const filteredLines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lines.filter((l) => {
      if (voltageFilter !== 'ALL' && l.voltageClass !== voltageFilter) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.fileName.toLowerCase().includes(q) ||
        (l.endAName || '').toLowerCase().includes(q) ||
        (l.endBName || '').toLowerCase().includes(q) ||
        l.voltageLabel.toLowerCase().includes(q)
      );
    });
  }, [lines, searchQuery, voltageFilter]);

  const isFiltering = searchQuery.trim().length > 0 || voltageFilter !== 'ALL';
  const towersAccent = colors.isDark ? '#BF5AF2' : '#AF52DE';
  const towersBg = colors.isDark ? 'rgba(124, 58, 237, 0.22)' : '#EDE9FE';

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkImport = async () => {
    setImporting(true);
    try {
      const report = await pickAndImportKmlFiles({ generateFallbackPolyline: true });
      if (report) {
        await refreshLines();
        setLastImportReport(report);
      }
    } catch (err: any) {
      Alert.alert('Import Error', err?.message || 'Failed to open document picker.');
    } finally {
      setImporting(false);
    }
  };

  const handleReplaceFile = async (line: TransmissionLine) => {
    setImporting(true);
    try {
      const report = await pickAndImportKmlFiles({
        replaceLineId: line.id,
        generateFallbackPolyline: true,
      });
      if (report) {
        await refreshLines();
        setLastImportReport(report);
      }
    } catch (err: any) {
      Alert.alert('Replace Failed', err?.message || 'Could not replace line file.');
    } finally {
      setImporting(false);
    }
  };

  const handleScanFolder = async () => {
    setImporting(true);
    try {
      const report = await pickFolderAndImportKmlFiles();
      if (report) {
        await refreshLines();
        setLastImportReport(report);
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (!msg.toLowerCase().includes('cancel')) {
        Alert.alert('Folder Scan Error', msg || 'Could not scan the selected folder.');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleLoadSamples = async () => {
    setImporting(true);
    try {
      await loadSampleData();
    } catch (err: any) {
      Alert.alert('Sample Load Failed', err?.message || 'Could not load sample lines.');
    } finally {
      setImporting(false);
    }
  };

  const handleRemoveSamples = () => {
    Alert.alert(
      'Remove Sample Lines?',
      'Delete all built-in demo/sample lines while keeping your real imported lines?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await deleteSampleLines();
            await refreshLines();
          },
        },
      ]
    );
  };

  const handleDeleteLine = (line: TransmissionLine) => {
    Alert.alert(
      'Delete Line?',
      `Remove "${line.name}" (${line.towerCount} towers) from local storage?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteLine(line.id);
            await refreshLines();
          },
        },
      ]
    );
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    Alert.alert(
      `Delete ${selectedIds.length} Selected Lines?`,
      'All towers, paths, and boundaries for the selected lines will be permanently removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Selected',
          style: 'destructive',
          onPress: async () => {
            await deleteLinesBulk(selectedIds);
            setSelectedIds([]);
            setSelectMode(false);
            await refreshLines();
          },
        },
      ]
    );
  };

  const openEditModal = (line: TransmissionLine) => {
    setEditLine(line);
    setEditName(line.name);
    setEditVoltageClass(line.voltageClass);
    setEditVoltageLabel(line.voltageLabel);
    setEditCircuit(line.circuitType);
    setEditEndA(line.endAName || 'End-A S/S');
    setEditEndB(line.endBName || 'End-B S/S');
    setEditColor(line.color);
    setCustomHex(line.color);
  };

  const saveEdit = async () => {
    if (!editLine) return;
    if (!editName.trim()) {
      Alert.alert('Name Required', 'Line name cannot be empty.');
      return;
    }
    const finalColor = /^#[0-9A-Fa-f]{6}$/.test(customHex.trim())
      ? customHex.trim().toUpperCase()
      : editColor;
    await updateLineMetadata(editLine.id, {
      name: editName.trim(),
      voltageClass: editVoltageClass,
      voltageLabel: editVoltageLabel.trim() || editVoltageClass,
      circuitType: editCircuit,
      color: finalColor,
      endAName: editEndA.trim() || 'End-A S/S',
      endBName: editEndB.trim() || 'End-B S/S',
    });
    await refreshLines();
    setEditLine(null);
  };

  const handleFitOnMap = (line: TransmissionLine) => {
    requestMapJump({ type: 'line', lineId: line.id });
    router.push('/(tabs)');
  };

  const previewColor = /^#[0-9A-Fa-f]{6}$/.test(customHex.trim())
    ? customHex.trim()
    : editColor;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <AppleLargeHeader
        title={t.linesTitle}
        subtitle={`${lines.length} ${lines.length === 1 ? 'line' : 'lines'} · ${totalTowers} twrs · ${totalKm.toFixed(1)} km`}
        leading={<BrandLogo size={36} />}
        trailing={
          <>
            <GlassIconButton
              icon="add"
              active
              size={21}
              onPress={handleBulkImport}
              disabled={importing}
              accessibilityLabel="Import KML or KMZ files"
            />
            <GlassIconButton
              icon="help-circle-outline"
              onPress={() => setHelpVisible(true)}
              accessibilityLabel="Button Guide"
            />
            {lines.length >= 2 && !selectMode && (
              <GlassIconButton
                icon="git-merge-outline"
                onPress={() => setMergeVisible(true)}
                accessibilityLabel="Merge Two Lines"
              />
            )}
            {lines.length > 0 && (
              <GlassIconButton
                icon={selectMode ? 'close' : 'checkmark-done-outline'}
                active={selectMode}
                danger={selectMode}
                onPress={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds([]);
                }}
                accessibilityLabel={selectMode ? 'Done selecting' : 'Select lines'}
              />
            )}
          </>
        }
      />

      {/* Bulk management bar pinned cleanly when in Select mode */}
      {selectMode && (
        <View
          style={[
            styles.bulkBar,
            { backgroundColor: colors.surface, borderColor: colors.primary },
          ]}
        >
          <View style={styles.bulkTop}>
            <Text style={[styles.bulkTitle, { color: colors.text }]}>
              {selectedIds.length} of {lines.length} selected
            </Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity onPress={() => setSelectedIds(filteredLines.map((l) => l.id))}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.primary }}>
                  All
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSelectedIds([])}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textMuted }}>
                  None
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.bulkBtns}>
            <TouchableOpacity
              onPress={async () => {
                await setLinesVisibilityBulk(selectedIds, true);
                await refreshLines();
              }}
              disabled={selectedIds.length === 0}
              style={[
                styles.bulkBtn,
                { backgroundColor: colors.infoSoft, opacity: selectedIds.length ? 1 : 0.45 },
              ]}
            >
              <Ionicons name="eye-outline" size={15} color={colors.primary} />
              <Text style={[styles.bulkBtnText, { color: colors.primary }]}>Show</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={async () => {
                await setLinesVisibilityBulk(selectedIds, false);
                await refreshLines();
              }}
              disabled={selectedIds.length === 0}
              style={[
                styles.bulkBtn,
                { backgroundColor: colors.surfaceAlt, opacity: selectedIds.length ? 1 : 0.45 },
              ]}
            >
              <Ionicons name="eye-off-outline" size={15} color={colors.text} />
              <Text style={[styles.bulkBtnText, { color: colors.text }]}>Hide</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setExportLineIds(selectedIds);
                setExportVisible(true);
              }}
              disabled={selectedIds.length === 0}
              style={[
                styles.bulkBtn,
                { backgroundColor: colors.successSoft, opacity: selectedIds.length ? 1 : 0.45 },
              ]}
            >
              <Ionicons name="download-outline" size={15} color={colors.success} />
              <Text style={[styles.bulkBtnText, { color: colors.success }]}>Export</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleBulkDelete}
              disabled={selectedIds.length === 0}
              style={[
                styles.bulkBtn,
                { backgroundColor: colors.danger, opacity: selectedIds.length ? 1 : 0.45 },
              ]}
            >
              <Ionicons name="trash-outline" size={15} color="#FFFFFF" />
              <Text style={[styles.bulkBtnText, { color: '#FFFFFF' }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <FlatList
        data={filteredLines}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <GlassScreenEnter triggerKey="lines-hdr">
            {/* Compact Apple Inset Stats Ribbon */}
            <View
              style={[
                styles.kpiStrip,
                {
                  marginHorizontal: 0,
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                },
              ]}
            >
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.kpiValue, { color: colors.text }]} numberOfLines={1}>
                  {lines.length}
                </Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Lines</Text>
              </View>
              <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.separator, alignSelf: 'stretch' }} />
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.kpiValue, { color: colors.text }]} numberOfLines={1}>
                  {totalTowers}
                </Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Towers</Text>
              </View>
              <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.separator, alignSelf: 'stretch' }} />
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.kpiValue, { color: colors.primary }]} numberOfLines={1}>
                  {totalKm.toFixed(1)}
                </Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>km</Text>
              </View>
              <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.separator, alignSelf: 'stretch' }} />
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.kpiValue, { color: colors.success }]} numberOfLines={1}>
                  {visibleCount}
                </Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>On Map</Text>
              </View>
            </View>

            {/* Compact 1-Row Quick Action Toolbar */}
            <View style={styles.secondaryRow}>
              <TouchableOpacity
                onPress={handleBulkImport}
                disabled={importing}
                activeOpacity={0.8}
                style={[styles.sampleBtn, { flex: 1.25, backgroundColor: colors.primary, borderColor: colors.primary }]}
              >
                {importing ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="folder-open" size={15} color="#FFFFFF" />
                )}
                <Text style={[styles.sampleBtnText, { color: '#FFFFFF' }]} numberOfLines={1}>
                  Import
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleScanFolder}
                disabled={importing}
                activeOpacity={0.8}
                style={[styles.sampleBtn, { flex: 1, backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="scan-outline" size={15} color={colors.primary} />
                <Text style={[styles.sampleBtnText, { color: colors.text }]} numberOfLines={1}>
                  Scan
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setEditingTower(null);
                  setSurveyLineId('');
                  setSurveyVisible(true);
                }}
                disabled={importing}
                activeOpacity={0.8}
                style={[styles.sampleBtn, { flex: 1, backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="add-circle-outline" size={15} color={colors.success} />
                <Text style={[styles.sampleBtnText, { color: colors.text }]} numberOfLines={1}>
                  Tower
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleLoadSamples}
                disabled={importing}
                activeOpacity={0.8}
                style={[styles.sampleBtn, { flex: 1, backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Ionicons name="flask-outline" size={14} color={colors.warning} />
                <Text style={[styles.sampleBtnText, { color: colors.text }]} numberOfLines={1}>
                  Demo
                </Text>
              </TouchableOpacity>
            </View>

            {/* iOS Spotlight Search + Voltage Filter */}
            {lines.length > 0 && (
              <View style={[styles.filterSection, { paddingHorizontal: 0, marginTop: 10 }]}>
                <View
                  style={[
                    styles.searchBox,
                    { backgroundColor: colors.glassTrack, borderColor: 'transparent', borderRadius: 13 },
                  ]}
                >
                  <Ionicons name="search" size={16} color={colors.textMuted} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search lines, substations or files..."
                    placeholderTextColor={colors.textMuted}
                    style={[styles.searchInput, { color: colors.text }]}
                    returnKeyType="search"
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setSearchQuery('')}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>

                <View style={styles.voltageFilterRow}>
                  {QUICK_VOLTAGE_CHIPS.map((chip) => {
                    const active = voltageFilter === chip.key;
                    return (
                      <TouchableOpacity
                        key={chip.key}
                        onPress={() => setVoltageFilter(chip.key)}
                        activeOpacity={0.75}
                        style={[
                          styles.voltageChip,
                          {
                            backgroundColor: active ? colors.primary : colors.glassTrack,
                            borderColor: 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.voltageChipText,
                            { color: active ? '#FFFFFF' : colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {chip.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Subtle inline status / clear samples row */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 8, paddingHorizontal: 2, gap: 8 }}>
              <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '500', color: colors.textMuted }} numberOfLines={1}>
                {isFiltering
                  ? `Showing ${filteredLines.length} of ${lines.length} · Offline`
                  : settings.keepScreenSimple
                    ? 'Stored offline · Import, tap Towers, or Export'
                    : `${lines.length} stored offline`}
              </Text>
              {hasSamples && (
                <TouchableOpacity onPress={handleRemoveSamples} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.danger }}>
                    Clear Demo
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </GlassScreenEnter>
        }
        ListEmptyComponent={
          lines.length > 0 && isFiltering ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons name="filter-outline" size={34} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No Matching Lines
              </Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                Try a different line name, substation, or voltage filter.
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setSearchQuery('');
                  setVoltageFilter('ALL');
                }}
                style={[styles.clearFilterBtn, { backgroundColor: colors.primary }]}
              >
                <Ionicons name="refresh-outline" size={16} color={colors.primaryText} />
                <Text style={[styles.clearFilterText, { color: colors.primaryText }]}>
                  Clear Filters
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View
              style={[
                styles.quickStartCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <BrandLogo size={48} halo style={styles.qsLogo} />
              <Text style={[styles.qsTitle, { color: colors.text }]}>
                Quick Start · 3 Simple Steps
              </Text>
              <Text style={[styles.qsSubtitle, { color: colors.textMuted }]}>
                Bring all your POWERGRID lines offline in seconds
              </Text>

              <View style={styles.qsSteps}>
                <View
                  style={[
                    styles.qsStep,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.qsNum, { backgroundColor: colors.primary }]}>
                    <Text style={[styles.qsNumText, { color: colors.primaryText }]}>1</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.qsStepTitle, { color: colors.text }]}>
                      Import KML / KMZ or Scan Folder
                    </Text>
                    <Text style={[styles.qsStepSub, { color: colors.textMuted }]}>
                      Pick 15+ Google Earth files at once from Downloads or WhatsApp
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.qsStep,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.qsNum, { backgroundColor: towersAccent }]}>
                    <Text style={styles.qsNumTextLight}>2</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.qsStepTitle, { color: colors.text }]}>
                      Tap Towers to customize
                    </Text>
                    <Text style={[styles.qsStepSub, { color: colors.textMuted }]}>
                      Reorder Loc numbers, add crossings, reverse End-A/B, or log faults
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.qsStep,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.qsNum, { backgroundColor: colors.success }]}>
                    <Text style={styles.qsNumTextLight}>3</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.qsStepTitle, { color: colors.text }]}>
                      Export back to Google Earth
                    </Text>
                    <Text style={[styles.qsStepSub, { color: colors.textMuted }]}>
                      Share updated records as .KMZ, .KML, .GeoJSON, .GPX or .CSV anytime
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={[styles.qsHint, { color: colors.textMuted }]}>
                Tip: Tap "Samples" above to explore demo lines immediately.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isSelected = selectedIds.includes(item.id);
          return (
            <TouchableOpacity
              activeOpacity={selectMode ? 0.7 : 1}
              onPress={() => {
                if (selectMode) toggleSelect(item.id);
              }}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: isSelected ? colors.primary : colors.border,
                  borderWidth: isSelected ? 2 : 1,
                },
              ]}
            >
              <View style={[styles.swatchBar, { backgroundColor: item.color }]} />
              <View style={styles.cardBody}>
                <View style={styles.cardTop}>
                  {selectMode && (
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={isSelected ? colors.primary : colors.textMuted}
                      style={{ marginTop: 2 }}
                    />
                  )}
                  <View style={{ flex: 1 }}>
                    <View style={styles.badgeRow}>
                      <View
                        style={[
                          styles.vBadge,
                          { backgroundColor: item.color, borderColor: item.color },
                        ]}
                      >
                        <Text style={[styles.vBadgeText, { color: getReadableOnColor(item.color) }]}>
                          {item.voltageLabel}
                          {item.circuitType !== 'UNKNOWN' ? ` ${item.circuitType}` : ''}
                        </Text>
                      </View>
                      {item.isSample && (
                        <View style={[styles.sampleTag, { backgroundColor: colors.warningSoft }]}>
                          <Text style={[styles.sampleTagText, { color: colors.warning }]}>
                            SAMPLE
                          </Text>
                        </View>
                      )}
                      {item.usedFallbackPolyline && (
                        <View style={[styles.sampleTag, { backgroundColor: colors.infoSoft }]}>
                          <Text style={[styles.sampleTagText, { color: colors.info }]}>
                            AUTO PATH
                          </Text>
                        </View>
                      )}
                      {coverageMap[item.id] && (
                        <View
                          style={[
                            styles.sampleTag,
                            {
                              backgroundColor:
                                coverageMap[item.id].pct >= 80
                                  ? 'rgba(52,199,89,0.16)'
                                  : coverageMap[item.id].pct > 0
                                    ? colors.warningSoft
                                    : colors.surfaceAlt,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sampleTagText,
                              {
                                color:
                                  coverageMap[item.id].pct >= 80
                                    ? '#34C759'
                                    : coverageMap[item.id].pct > 0
                                      ? colors.warning
                                      : colors.textMuted,
                              },
                            ]}
                          >
                            PATROL {coverageMap[item.id].pct}%
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.lineTitle, { color: colors.text }]} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Text style={[styles.lineMeta, { color: colors.textSecondary }]}>
                      {item.totalLengthKm.toFixed(2)} km · {item.towerCount} towers ·{' '}
                      {item.endAName} → {item.endBName}
                    </Text>
                    <Text style={[styles.fileName, { color: colors.textMuted }]} numberOfLines={1}>
                      {item.fileName}
                    </Text>
                  </View>

                  {!selectMode && (
                    <Switch
                      value={item.visible}
                      onValueChange={async () => {
                        await updateLineVisibility(item.id, !item.visible);
                        await refreshLines();
                      }}
                      trackColor={{
                        false: colors.isDark ? 'rgba(120,120,128,0.36)' : 'rgba(120,120,128,0.22)',
                        true: '#34C759',
                      }}
                      thumbColor="#FFFFFF"
                    />
                  )}
                </View>

                {!selectMode && (
                  <View style={[styles.btnRow, { borderTopColor: colors.border }]}>
                    <TouchableOpacity
                      onPress={() => handleFitOnMap(item)}
                      style={styles.cardAction}
                    >
                      <View
                        style={[styles.actionPill, { backgroundColor: colors.infoSoft }]}
                      >
                        <Ionicons name="map-outline" size={15} color={colors.primary} />
                      </View>
                      <Text
                        style={[styles.cardActionText, { color: colors.primary }]}
                        numberOfLines={1}
                      >
                        Map
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setManagerLineId(item.id)}
                      style={styles.cardAction}
                    >
                      <View style={[styles.actionPill, { backgroundColor: towersBg }]}>
                        <Ionicons name="list-outline" size={15} color={towersAccent} />
                      </View>
                      <Text
                        style={[styles.cardActionText, { color: towersAccent }]}
                        numberOfLines={1}
                      >
                        Towers
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setExportLineIds([item.id]);
                        setExportVisible(true);
                      }}
                      style={styles.cardAction}
                    >
                      <View
                        style={[styles.actionPill, { backgroundColor: colors.successSoft }]}
                      >
                        <Ionicons name="download-outline" size={15} color={colors.success} />
                      </View>
                      <Text
                        style={[styles.cardActionText, { color: colors.success }]}
                        numberOfLines={1}
                      >
                        Export
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        Alert.alert(item.name, 'Choose an action for this line:', [
                          { text: 'Edit Details', onPress: () => openEditModal(item) },
                          { text: 'Line Stats', onPress: () => setAnalyticsLineId(item.id) },
                          { text: 'Replace File', onPress: () => handleReplaceFile(item) },
                          {
                            text: 'Delete Line',
                            style: 'destructive',
                            onPress: () => handleDeleteLine(item),
                          },
                          { text: 'Cancel', style: 'cancel' },
                        ])
                      }
                      style={styles.cardAction}
                    >
                      <View
                        style={[styles.actionPill, { backgroundColor: colors.surfaceAlt }]}
                      >
                        <Ionicons
                          name="ellipsis-horizontal"
                          size={15}
                          color={colors.textSecondary}
                        />
                      </View>
                      <Text
                        style={[styles.cardActionText, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        More
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* Full Line Metadata Editor Modal */}
      <Modal
        visible={Boolean(editLine)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditLine(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={[styles.modalColorBar, { backgroundColor: previewColor }]} />
              <BrandLogo size={30} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  Customize Line Details
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textMuted }]} numberOfLines={1}>
                  {editLine?.fileName}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setEditLine(null)}
                style={[styles.modalCloseBtn, { backgroundColor: colors.surfaceAlt }]}
              >
                <Ionicons name="close" size={18} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Identity Group */}
              <View
                style={[
                  styles.formGroup,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalLabel, { color: colors.textMuted }]}>LINE NAME</Text>
                <TextInput
                  value={editName}
                  onChangeText={setEditName}
                  style={[
                    styles.modalInput,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                      marginBottom: 0,
                    },
                  ]}
                  placeholder="Line name"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              {/* Voltage & Circuit Group */}
              <View
                style={[
                  styles.formGroup,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalLabel, { color: colors.textMuted }]}>VOLTAGE CLASS</Text>
                <View style={styles.chipWrap}>
                  {VOLTAGE_OPTIONS.map((v) => {
                    const active = editVoltageClass === v.cls;
                    return (
                      <TouchableOpacity
                        key={v.cls}
                        onPress={() => {
                          setEditVoltageClass(v.cls);
                          setEditVoltageLabel(v.label);
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primary : colors.surface,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? colors.primaryText : colors.text },
                          ]}
                        >
                          {v.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.modalLabel, { color: colors.textMuted, marginTop: 10 }]}>
                  CIRCUIT TYPE
                </Text>
                <View style={[styles.chipWrap, { marginBottom: 0 }]}>
                  {CIRCUIT_OPTIONS.map((c) => {
                    const active = editCircuit === c;
                    return (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setEditCircuit(c)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primary : colors.surface,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? colors.primaryText : colors.text },
                          ]}
                        >
                          {c}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Substations Group */}
              <View
                style={[
                  styles.formGroup,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                  END-A & END-B SUBSTATION NAMES
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.subFieldLabel, { color: colors.textSecondary }]}>
                      End-A S/S
                    </Text>
                    <TextInput
                      value={editEndA}
                      onChangeText={setEditEndA}
                      placeholder="End-A S/S"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.modalInput,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          color: colors.text,
                          marginBottom: 0,
                        },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.subFieldLabel, { color: colors.textSecondary }]}>
                      End-B S/S
                    </Text>
                    <TextInput
                      value={editEndB}
                      onChangeText={setEditEndB}
                      placeholder="End-B S/S"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.modalInput,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          color: colors.text,
                          marginBottom: 0,
                        },
                      ]}
                    />
                  </View>
                </View>
              </View>

              {/* Color Group */}
              <View
                style={[
                  styles.formGroup,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                  LINE COLOR (PRESETS OR CUSTOM HEX)
                </Text>
                <View style={styles.colorGrid}>
                  {PICKER_COLORS.map((hex) => {
                    const selected = editColor.toUpperCase() === hex.toUpperCase();
                    return (
                      <TouchableOpacity
                        key={hex}
                        onPress={() => {
                          setEditColor(hex);
                          setCustomHex(hex);
                        }}
                        style={[
                          styles.colorCircle,
                          {
                            backgroundColor: hex,
                            borderColor: selected ? colors.text : 'transparent',
                            borderWidth: selected ? 3 : 0,
                          },
                        ]}
                      />
                    );
                  })}
                </View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}>
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      borderWidth: 2,
                      borderColor: colors.border,
                      backgroundColor: previewColor,
                    }}
                  />
                  <TextInput
                    value={customHex}
                    onChangeText={setCustomHex}
                    placeholder="#007AFF"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    style={[
                      styles.modalInput,
                      {
                        flex: 1,
                        marginBottom: 0,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.modalBtns}>
                <TouchableOpacity
                  onPress={() => setEditLine(null)}
                  style={[styles.modalBtn, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Text style={[styles.modalBtnText, { color: colors.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={saveEdit}
                  style={[styles.modalBtn, { backgroundColor: colors.primary }]}
                >
                  <Ionicons name="checkmark-circle" size={18} color={colors.primaryText} />
                  <Text style={[styles.modalBtnText, { color: colors.primaryText }]}>
                    Save Changes
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <MergeLinesModal
        visible={mergeVisible}
        onClose={() => setMergeVisible(false)}
        lines={lines}
        onMerged={refreshLines}
      />

      <TowerManagerModal
        visible={Boolean(managerLine)}
        line={managerLine}
        onClose={() => setManagerLineId(null)}
        onAddTower={(line) => {
          setEditingTower(null);
          setSurveyLineId(line.id);
          setSurveyVisible(true);
        }}
        onEditTower={(twr) => {
          setEditingTower(twr);
          setSurveyLineId(twr.lineId);
          setSurveyVisible(true);
        }}
        onLocateTower={(twr) => {
          setManagerLineId(null);
          requestMapJump({ type: 'tower', towerId: twr.id, zoom: 17 });
          router.push('/(tabs)');
        }}
        onChanged={refreshLines}
      />

      <SurveyModal
        visible={surveyVisible}
        onClose={() => {
          setSurveyVisible(false);
          setEditingTower(null);
        }}
        coord={
          editingTower
            ? { latitude: editingTower.latitude, longitude: editingTower.longitude }
            : null
        }
        editingTower={editingTower}
        lines={lines}
        activeLineId={surveyLineId}
        onSelectActiveLine={setSurveyLineId}
        onSaved={async (_lineId, towerId) => {
          await refreshLines();
          await getTowerById(towerId);
        }}
      />

      <ExportModal
        visible={exportVisible}
        onClose={() => setExportVisible(false)}
        lines={lines}
        preselectedLineIds={exportLineIds}
      />

      <LineAnalyticsModal
        visible={Boolean(analyticsLine)}
        line={analyticsLine}
        onClose={() => setAnalyticsLineId(null)}
        onLocateTower={(twr) => {
          setAnalyticsLineId(null);
          requestMapJump({ type: 'tower', towerId: twr.id, zoom: 17 });
          router.push('/(tabs)');
        }}
      />

      <HelpGuideModal
        visible={helpVisible}
        onClose={() => setHelpVisible(false)}
        initialTab="lines"
      />

      <ImportReportModal
        report={lastImportReport}
        onClose={() => setLastImportReport(null)}
        onViewMap={() => {
          const firstAdded = lastImportReport?.results.find(
            (r) => (r.status === 'added' || r.status === 'replaced') && r.lineId
          );
          if (firstAdded?.lineId) {
            requestMapJump({ type: 'line', lineId: firstAdded.lineId });
          }
          router.push('/(tabs)');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 8,
  },
  headerRight: { flexDirection: 'row', gap: 7 },
  iconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
  },
  iconPillText: { fontSize: 12, fontWeight: '800' },
  title: { fontSize: 21, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 11,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
  },
  kpiValue: { fontSize: 16, fontWeight: '900', lineHeight: 19 },
  kpiLabel: { fontSize: 10.5, fontWeight: '700' },
  actions: { paddingHorizontal: 16, gap: 8 },
  secondaryRow: { flexDirection: 'row', gap: 7 },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: 18,
    paddingHorizontal: 16,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  importBtnText: { fontSize: 14.5, fontWeight: '800' },
  importBtnSub: { fontSize: 11, fontWeight: '600' },
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 40,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 8,
  },
  sampleBtnText: { fontSize: 12, fontWeight: '800' },
  stepHintPill: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  stepHintText: {
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  filterSection: {
    paddingHorizontal: 16,
    marginTop: 9,
    gap: 7,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 4,
  },
  voltageFilterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  voltageChip: {
    flex: 1,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  voltageChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  bulkBar: {
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 18,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  bulkTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bulkTitle: { fontSize: 13, fontWeight: '800' },
  bulkBtns: { flexDirection: 'row', gap: 6 },
  bulkBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 34,
    borderRadius: 10,
  },
  bulkBtnText: { fontSize: 12, fontWeight: '800' },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 9,
    marginBottom: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
  },
  infoText: { flex: 1, fontSize: 11, lineHeight: 14.5 },
  listContent: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 28 },
  card: {
    flexDirection: 'row',
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  swatchBar: { width: 6 },
  cardBody: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', padding: 12, gap: 8 },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
    flexWrap: 'wrap',
  },
  vBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1 },
  vBadgeText: { fontSize: 11, fontWeight: '800' },
  sampleTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  sampleTagText: { fontSize: 10, fontWeight: '800' },
  lineTitle: { fontSize: 15, fontWeight: '800', lineHeight: 20 },
  lineMeta: { fontSize: 12, fontWeight: '600', marginTop: 3 },
  fileName: { fontSize: 11, marginTop: 2 },
  btnRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  cardAction: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  actionPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardActionText: { fontSize: 11, fontWeight: '700' },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 16.5, fontWeight: '800' },
  emptySub: { fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  clearFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 19,
  },
  clearFilterText: { fontSize: 13, fontWeight: '800' },
  quickStartCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    marginTop: 6,
  },
  qsLogo: {
    marginBottom: 10,
  },
  qsTitle: { fontSize: 17, fontWeight: '900' },
  qsSubtitle: { fontSize: 12.5, fontWeight: '600', marginTop: 2, marginBottom: 14 },
  qsSteps: { width: '100%', gap: 9 },
  qsStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 11,
    borderRadius: 16,
    borderWidth: 1,
  },
  qsNum: {
    width: 28,
    height: 28,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qsNumText: { fontSize: 13, fontWeight: '900' },
  qsNumTextLight: { fontSize: 13, fontWeight: '900', color: '#FFFFFF' },
  qsStepTitle: { fontSize: 13.5, fontWeight: '800' },
  qsStepSub: { fontSize: 11.5, lineHeight: 15.5, marginTop: 1 },
  qsHint: { fontSize: 11.5, fontWeight: '600', marginTop: 12, textAlign: 'center' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 16 },
  modalCard: { borderRadius: 20, borderWidth: 1, padding: 16, maxHeight: '88%' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  modalColorBar: { width: 6, height: 34, borderRadius: 3 },
  modalTitle: { fontSize: 17.5, fontWeight: '900' },
  modalSubtitle: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formGroup: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  modalLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 7,
  },
  subFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13.5,
    fontWeight: '600',
    marginBottom: 6,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '700' },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 6 },
  colorCircle: { width: 32, height: 32, borderRadius: 16 },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 6, marginBottom: 2 },
  modalBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: { fontSize: 14, fontWeight: '800' },
});
