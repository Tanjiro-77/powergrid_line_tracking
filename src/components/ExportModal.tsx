import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import { TransmissionLine } from '@/src/types/grid';
import {
  DEFAULT_EXPORT_OPTIONS,
  EXPORT_FORMATS,
  ExportFormat,
  ExportOptions,
  LabelStyle,
  runCustomExport,
} from '@/src/utils/exporters';

interface ExportModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
  preselectedLineIds?: string[];
  initialFormat?: ExportFormat;
}

const LABEL_STYLES: { key: LabelStyle; label: string; example: string }[] = [
  { key: 'full', label: 'Full', example: 'Loc 10/0 (DA +6 m)' },
  { key: 'loc_type', label: 'Loc + Type', example: 'Loc 10/0 (DA)' },
  { key: 'loc_only', label: 'Loc Only', example: 'Loc 10/0' },
];

export function ExportModal({
  visible,
  onClose,
  lines,
  preselectedLineIds,
  initialFormat,
}: ExportModalProps) {
  const { colors } = useTheme();
  const { settings } = useSettings();
  const resolvedInitialFormat = initialFormat ?? settings.defaultExportFormat;
  const [format, setFormat] = useState<ExportFormat>(resolvedInitialFormat);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [includeTowers, setIncludeTowers] = useState(DEFAULT_EXPORT_OPTIONS.includeTowers);
  const [includePaths, setIncludePaths] = useState(DEFAULT_EXPORT_OPTIONS.includePaths);
  const [includeBoundaries, setIncludeBoundaries] = useState(
    DEFAULT_EXPORT_OPTIONS.includeBoundaries
  );
  const [includePatrolLogs, setIncludePatrolLogs] = useState(
    DEFAULT_EXPORT_OPTIONS.includePatrolLogs
  );
  const [includePlaces, setIncludePlaces] = useState(DEFAULT_EXPORT_OPTIONS.includePlaces);
  const [includeEarthReadings, setIncludeEarthReadings] = useState(true);
  const [labelStyle, setLabelStyle] = useState<LabelStyle>('full');
  const [includeHtmlTable, setIncludeHtmlTable] = useState(true);
  const [includeExtendedData, setIncludeExtendedData] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setFormat(initialFormat ?? settings.defaultExportFormat);
    setLabelStyle(settings.defaultLabelStyle);
    if (preselectedLineIds && preselectedLineIds.length > 0) {
      setSelectedIds(preselectedLineIds);
      const single =
        preselectedLineIds.length === 1
          ? lines.find((l) => l.id === preselectedLineIds[0])
          : null;
      setFileName(single ? single.name : '');
      setIncludePatrolLogs(false);
      setIncludePlaces(false);
    } else {
      setSelectedIds(lines.map((l) => l.id));
      setFileName('');
      setIncludePatrolLogs(true);
      setIncludePlaces(true);
    }
  }, [visible, initialFormat, settings.defaultExportFormat, settings.defaultLabelStyle, preselectedLineIds?.join(','), lines.length]);

  const toggleLine = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const activeFormat = EXPORT_FORMATS.find((f) => f.format === format) || EXPORT_FORMATS[0];
  const isKmlOrKmz = format === 'kml' || format === 'kmz';
  const extUpper = activeFormat.ext.toUpperCase();

  const canExport =
    selectedIds.length > 0 ||
    (format !== 'csv_towers' && (includePatrolLogs || includePlaces)) ||
    (format === 'json' && includeEarthReadings);

  const exportButtonLabel = (() => {
    const parts: string[] = [];
    if (selectedIds.length > 0) {
      parts.push(`${selectedIds.length} ${selectedIds.length === 1 ? 'Line' : 'Lines'}`);
    }
    const extras: string[] = [];
    if (format !== 'csv_towers' && includePlaces) extras.push('Places');
    if (format !== 'csv_towers' && includePatrolLogs) extras.push('Logs');
    if (format === 'json' && includeEarthReadings) extras.push('Earth Ω');

    if (parts.length === 0 && extras.length === 0) {
      return `Select Data to Export`;
    }
    if (parts.length > 0 && extras.length === 0) {
      return `Export ${parts[0]} as ${extUpper}`;
    }
    if (parts.length === 0 && extras.length > 0) {
      const joined =
        extras.length === 1
          ? extras[0]
          : extras.length === 2
            ? `${extras[0]} & ${extras[1]}`
            : `${extras.slice(0, -1).join(', ')} & ${extras[extras.length - 1]}`;
      return `Export ${joined} as ${extUpper}`;
    }
    return `Export ${parts[0]} + ${extras.join(' & ')} (${extUpper})`;
  })();

  const handleExport = async () => {
    if (
      selectedIds.length === 0 &&
      !includePatrolLogs &&
      !includePlaces &&
      !(format === 'json' && includeEarthReadings)
    ) {
      Alert.alert(
        'Nothing Selected',
        'Select at least one line or turn on Patrol Logs / Saved Places to export.'
      );
      return;
    }

    setExporting(true);
    try {
      const opts: ExportOptions = {
        format,
        lineIds: selectedIds.length > 0 ? selectedIds : ['__none__'],
        customFileName: fileName.trim() || undefined,
        includeTowers,
        includePaths,
        includeBoundaries,
        includePatrolLogs,
        includePlaces,
        includeEarthReadings,
        labelStyle,
        includeHtmlTable,
        includeExtendedData,
      };
      // If user unchecked all lines but kept patrol/places, pass empty filter logic via a real empty set handling:
      if (selectedIds.length === 0) {
        opts.includeTowers = false;
        opts.includePaths = false;
        opts.includeBoundaries = false;
      }
      const count = await runCustomExport(opts);
      if (count === 0) {
        Alert.alert(
          'No Data Found',
          'No matching towers, paths, logs, or saved places exist for your selected options.'
        );
      } else {
        onClose();
      }
    } catch (err: any) {
      Alert.alert('Export Failed', err?.message || 'Could not create export file.');
    } finally {
      setExporting(false);
    }
  };

  const toggleRow = (
    label: string,
    sub: string,
    value: boolean,
    onChange: (v: boolean) => void
  ) => (
    <View style={[styles.toggleRow, { borderBottomColor: colors.separator }]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={[styles.toggleLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.toggleSub, { color: colors.textMuted }]}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.surfaceAlt, true: `${colors.primary}88` }}
        thumbColor={value ? colors.primary : colors.textMuted}
      />
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <GlassGrabber />
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <BrandLogo size={36} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Export Map & Line Data
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Choose format, lines & exact fields (100% offline)
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* Step 1: Format Picker */}
            <Text style={[styles.secLabel, { color: colors.textMuted }]}>
              1. CHOOSE FILE EXTENSION
            </Text>
            <View style={styles.formatGrid}>
              {EXPORT_FORMATS.map((f) => {
                const active = f.format === format;
                const appTags = f.supportedApps
                  .split('·')
                  .map((s) => s.trim())
                  .filter(Boolean);
                return (
                  <TouchableOpacity
                    key={f.format}
                    onPress={() => setFormat(f.format)}
                    activeOpacity={0.85}
                    style={[
                      styles.formatCard,
                      {
                        backgroundColor: active ? `${f.tint}14` : colors.bg,
                        borderColor: active ? f.tint : colors.border,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={styles.formatTop}>
                      <View style={styles.formatTitleCluster}>
                        <View
                          style={[
                            styles.formatExtPill,
                            {
                              backgroundColor: active ? f.tint : `${f.tint}1F`,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.formatExt,
                              { color: active ? '#FFFFFF' : f.tint },
                            ]}
                          >
                            {f.ext.toUpperCase()}
                          </Text>
                        </View>
                        <Text
                          style={[styles.formatLabel, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {f.label}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.badge,
                          {
                            backgroundColor: active ? `${f.tint}24` : colors.surfaceAlt,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: active ? f.tint : colors.textSecondary },
                          ]}
                        >
                          {f.badge}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.formatDesc, { color: colors.textSecondary }]}>
                      {f.description}
                    </Text>
                    <View style={styles.compatRow}>
                      {appTags.map((tag) => {
                        const isGoogle = /google/i.test(tag);
                        return (
                          <View
                            key={tag}
                            style={[
                              styles.compatTag,
                              {
                                backgroundColor: isGoogle
                                  ? colors.infoSoft
                                  : colors.surface,
                                borderColor: isGoogle
                                  ? `${colors.primary}44`
                                  : colors.border,
                              },
                            ]}
                          >
                            {isGoogle && (
                              <Ionicons
                                name="checkmark-circle"
                                size={10}
                                color={colors.primary}
                              />
                            )}
                            <Text
                              style={[
                                styles.compatTagText,
                                {
                                  color: isGoogle
                                    ? colors.primary
                                    : colors.textMuted,
                                },
                              ]}
                            >
                              {tag}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Step 2: Custom file name */}
            <Text style={[styles.secLabel, { color: colors.textMuted }]}>
              2. CUSTOM FILE NAME (OPTIONAL)
            </Text>
            <View style={styles.fileNameRow}>
              <TextInput
                value={fileName}
                onChangeText={setFileName}
                placeholder={
                  selectedIds.length === 1
                    ? lines.find((l) => l.id === selectedIds[0])?.name || 'POWERGRID_Line'
                    : 'GridTrace_POWERGRID'
                }
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
              <View style={[styles.extPill, { backgroundColor: `${activeFormat.tint}22` }]}>
                <Text style={[styles.extPillText, { color: activeFormat.tint }]}>
                  {activeFormat.ext}
                </Text>
              </View>
            </View>

            {/* Step 3: Select lines */}
            {lines.length > 0 && (
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.secLabel, { color: colors.textMuted, marginTop: 12 }]}>
                    3. SELECT LINES ({selectedIds.length}/{lines.length})
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity onPress={() => setSelectedIds(lines.map((l) => l.id))}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>
                        All
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setSelectedIds([])}>
                      <Text
                        style={{ fontSize: 12, fontWeight: '800', color: colors.textMuted }}
                      >
                        None
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  {lines.map((l, idx) => {
                    const checked = selectedIds.includes(l.id);
                    return (
                      <TouchableOpacity
                        key={l.id}
                        onPress={() => toggleLine(l.id)}
                        style={[
                          styles.lineRow,
                          idx < lines.length - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.separator,
                          },
                        ]}
                      >
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={checked ? l.color : colors.textMuted}
                        />
                        <View style={[styles.swatch, { backgroundColor: l.color }]} />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[styles.lineName, { color: colors.text }]}
                            numberOfLines={1}
                          >
                            {l.name}
                          </Text>
                          <Text style={[styles.lineMeta, { color: colors.textMuted }]}>
                            {l.voltageLabel} · {l.towerCount} towers · {l.totalLengthKm.toFixed(1)} km
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {/* Step 4: Label Style */}
            {format !== 'json' && (
              <>
                <Text style={[styles.secLabel, { color: colors.textMuted }]}>
                  4. TOWER LABEL STYLE
                </Text>
                <View style={styles.chipRow}>
                  {LABEL_STYLES.map((ls) => {
                    const active = ls.key === labelStyle;
                    return (
                      <TouchableOpacity
                        key={ls.key}
                        onPress={() => setLabelStyle(ls.key)}
                        style={[
                          styles.labelChip,
                          {
                            backgroundColor: active ? colors.primary : colors.bg,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.labelChipTitle,
                            { color: active ? colors.primaryText : colors.text },
                          ]}
                        >
                          {ls.label}
                        </Text>
                        <Text
                          style={[
                            styles.labelChipEx,
                            {
                              color: active ? colors.primaryText : colors.textMuted,
                              opacity: active ? 0.85 : 1,
                            },
                          ]}
                        >
                          {ls.example}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {/* Step 5: What to include */}
            <Text style={[styles.secLabel, { color: colors.textMuted }]}>
              5. WHAT TO INCLUDE
            </Text>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              {toggleRow(
                'Tower & Substation Pins',
                'Coordinates, type, extension, spans & chainage',
                includeTowers,
                setIncludeTowers
              )}
              {format !== 'csv_towers' &&
                toggleRow(
                  'Line Corridor Paths',
                  'Connecting transmission line polylines',
                  includePaths,
                  setIncludePaths
                )}
              {(isKmlOrKmz || format === 'geojson') &&
                toggleRow(
                  'Boundaries & Polygons',
                  'Substation yards / RoW corridor polygons',
                  includeBoundaries,
                  setIncludeBoundaries
                )}
              {format !== 'csv_towers' &&
                toggleRow(
                  'Patrol Inspection Logs',
                  'Field status pins (Tripping, RoW, Foundation, etc.)',
                  includePatrolLogs,
                  setIncludePatrolLogs
                )}
              {format !== 'csv_towers' &&
                toggleRow(
                  'My Saved Places',
                  'Bookmarked approach roads, gates & yards',
                  includePlaces,
                  setIncludePlaces
                )}
              {format === 'json' &&
                toggleRow(
                  'Earth Resistance Readings (Ω)',
                  'All saved footing resistance logs',
                  includeEarthReadings,
                  setIncludeEarthReadings
                )}
              {isKmlOrKmz && (
                <>
                  {toggleRow(
                    'HTML Spec Table in Popup',
                    'Pretty formatted table inside Google Earth popup',
                    includeHtmlTable,
                    setIncludeHtmlTable
                  )}
                  {toggleRow(
                    'KML ExtendedData Fields',
                    'Structured fields readable by QGIS / ArcGIS / My Maps',
                    includeExtendedData,
                    setIncludeExtendedData
                  )}
                </>
              )}
            </View>
          </ScrollView>

          <View
            style={[
              styles.footer,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <TouchableOpacity
              onPress={handleExport}
              disabled={exporting}
              activeOpacity={0.88}
              style={[
                styles.exportBtn,
                {
                  backgroundColor: canExport ? activeFormat.tint : colors.surfaceAlt,
                },
              ]}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons
                    name={canExport ? 'share-outline' : 'alert-circle-outline'}
                    size={20}
                    color={canExport ? '#FFFFFF' : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.exportBtnText,
                      { color: canExport ? '#FFFFFF' : colors.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {exportButtonLabel}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: { width: 36, height: 4.5, borderRadius: 3, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  closeBtn: { padding: 6 },
  body: { paddingHorizontal: 16, paddingBottom: 18 },
  secLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 14,
    marginBottom: 7,
  },
  formatGrid: { gap: 8 },
  formatCard: { borderRadius: 18,
    borderCurve: 'continuous', padding: 11, gap: 6 },
  formatTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  formatTitleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  formatExtPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  formatExt: { fontSize: 11.5, fontWeight: '900', letterSpacing: 0.4 },
  badge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.3 },
  formatLabel: { fontSize: 13.5, fontWeight: '800', flexShrink: 1 },
  formatDesc: { fontSize: 11.5, lineHeight: 16 },
  compatRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 1 },
  compatTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  compatTagText: { fontSize: 9.5, fontWeight: '700' },
  fileNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    fontWeight: '600',
  },
  extPill: {
    height: 42,
    paddingHorizontal: 13,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extPillText: { fontSize: 13, fontWeight: '900' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  card: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  lineName: { fontSize: 13.5, fontWeight: '800' },
  lineMeta: { fontSize: 11.5, marginTop: 1 },
  chipRow: { flexDirection: 'row', gap: 7 },
  labelChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  labelChipTitle: { fontSize: 12, fontWeight: '800' },
  labelChipEx: { fontSize: 10, marginTop: 2, textAlign: 'center' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toggleLabel: { fontSize: 13, fontWeight: '700' },
  toggleSub: { fontSize: 11, marginTop: 1 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 18,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
  },
  exportBtnText: { fontSize: 14.5, fontWeight: '900', flexShrink: 1 },
});
