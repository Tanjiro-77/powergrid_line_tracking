import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AboutModal } from '@/src/components/AboutModal';
import { BayContactsModal } from '@/src/components/BayContactsModal';
import { BrandLogo } from '@/src/components/BrandLogo';
import { ExportModal } from '@/src/components/ExportModal';
import { showGridToast } from '@/src/components/GridToast';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { OfflineTilesModal } from '@/src/components/OfflineTilesModal';
import { PowergridFieldHubModal } from '@/src/components/PowergridFieldHub';
import { ShiftPermitLogModal } from '@/src/components/ShiftPermitLogModal';
import {
  EarthResistanceCard,
  SagCalculatorCard,
  TwflZoneConverterCard,
} from '@/src/components/ToolsCalculators';
import { TowerProfileModal } from '@/src/components/TowerProfileModal';
import { TrackRecorderModal } from '@/src/components/TrackRecorderModal';
import { WelcomeTourModal } from '@/src/components/WelcomeTourModal';
import { useGrid } from '@/src/context/GridContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addPatrolLog,
  clearAllAppData,
  clearAllEarthReadings,
  clearAllSavedPlaces,
  deletePatrolLogsByStatus,
  deleteSampleLines,
  EarthReading,
  getEarthReadings,
  getSetting,
  getTowersForLine,
  setSetting,
} from '@/src/db/database';
import {
  DEFAULT_EXPORT_OPTIONS,
  exportEarthCsv,
  ExportFormat,
  exportLinesCsv,
  exportPatrolLogsCsv,
  exportPlacesCsv,
  runCustomExport,
} from '@/src/utils/exporters';
import { estimateFaultLocation } from '@/src/utils/geo';
import { exportPrintableHtmlReport } from '@/src/utils/htmlReport';
import { pickAndRestoreBackupJson } from '@/src/utils/importer';
import { buildGoogleMapsLink } from '@/src/utils/navigation';

type ToolsTab = 'dispatch' | 'ptw' | 'calc' | 'export';

const FAULT_TYPES = ['1Φ-G (SLG)', '2Φ (L-L)', '2Φ-G (DLG)', '3Φ', 'AR Success', 'AR Lockout'];
const PHASES = ['R', 'Y', 'B', 'R-Y', 'Y-B', 'B-R', 'R-Y-B'];
const WEATHERS = ['Clear', 'Rain/Storm', 'Fog/Dew', 'High Wind', 'Lightning'];

const PTW_ITEMS = [
  'Line shutdown confirmed with Control Room / RLDC / SLDC',
  'Isolators opened, visually verified & locked / tagged at both ends',
  'Substation earth switches closed at End-A and End-B',
  'Local earthing / discharge rods fixed on both sides of work location',
  'Toolbox Talk & hazard briefing completed with patrol gang',
  'Induction voltage checked; PPE (helmet, harness, gloves, boots) OK',
  'Tools, tackles & jumpers counted before climbing tower',
  'Return-to-service: all men, tools & discharge rods removed & counted',
];

const VOLTAGE_SAFETY_NOTES = [
  {
    kv: '765kV / ±800kV HVDC',
    note: 'Extra-high induced voltage zone — use insulated discharge rods strictly before touching conductors, confirm both-end earthing, and follow current POWERGRID O&M SOP & CEA Safety Regulations.',
  },
  {
    kv: '400kV',
    note: 'Verify double-circuit induced current precaution when adjacent circuit is live. Check insulator disc cleanliness, corona rings & jumper tightness during line clear.',
  },
  {
    kv: '220kV / 132kV',
    note: 'Confirm no back-feed from downstream state grid / LILO / distribution sources before closing local earthing rods.',
  },
];

export default function ToolsScreen() {
  const { colors } = useTheme();
  const { lines, refreshLines, requestMapJump } = useGrid();
  const { settings } = useSettings();

  const [tab, setTab] = useState<ToolsTab>('dispatch');
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportInitialFormat, setExportInitialFormat] = useState<ExportFormat | undefined>(undefined);
  const [helpVisible, setHelpVisible] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [tourVisible, setTourVisible] = useState(false);
  const [fieldHubVisible, setFieldHubVisible] = useState(false);
  const [permitLogVisible, setPermitLogVisible] = useState(false);
  const [bayContactsVisible, setBayContactsVisible] = useState(false);
  const [trackVisible, setTrackVisible] = useState(false);
  const [offlineTilesVisible, setOfflineTilesVisible] = useState(false);
  const [profileLineId, setProfileLineId] = useState<string | null>(null);
  const profileLine = lines.find((l) => l.id === profileLineId) || null;

  // Tripping dispatch state
  const [selectedLineId, setSelectedLineId] = useState('');
  const [refEnd, setRefEnd] = useState<'A' | 'B'>('A');
  const [faultDistKm, setFaultDistKm] = useState('');
  const [faultType, setFaultType] = useState(FAULT_TYPES[0]);
  const [phase, setPhase] = useState(PHASES[0]);
  const [weather, setWeather] = useState(WEATHERS[0]);
  const [crewName, setCrewName] = useState('');
  const [tripRemark, setTripRemark] = useState('');

  // PTW Checklist state
  const [ptwChecks, setPtwChecks] = useState<boolean[]>(
    () => PTW_ITEMS.map(() => false)
  );
  const [ptwLineName, setPtwLineName] = useState('');

  // Earth readings
  const [earthReadings, setEarthReadings] = useState<EarthReading[]>([]);

  useEffect(() => {
    if (!selectedLineId && lines.length > 0) {
      setSelectedLineId(lines[0].id);
    }
  }, [lines, selectedLineId]);

  useEffect(() => {
    getSetting('ptw_checks')
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length === PTW_ITEMS.length) {
            setPtwChecks(parsed);
          }
        }
      })
      .catch(() => {});
  }, []);

  const loadEarth = useCallback(async () => {
    try {
      const rows = await getEarthReadings();
      setEarthReadings(rows);
    } catch {
      setEarthReadings([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadEarth();
    }, [loadEarth])
  );

  const togglePtw = (idx: number) => {
    setPtwChecks((prev) => {
      const next = [...prev];
      next[idx] = !next[idx];
      setSetting('ptw_checks', JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const resetPtw = () => {
    const empty = PTW_ITEMS.map(() => false);
    setPtwChecks(empty);
    setSetting('ptw_checks', JSON.stringify(empty)).catch(() => {});
  };

  const sharePtwSummary = async () => {
    const done = ptwChecks.filter(Boolean).length;
    const msg = [
      `*POWERGRID PTW / Safety Checklist (${done}/${PTW_ITEMS.length})*`,
      ptwLineName ? `Line: ${ptwLineName}` : '',
      `Time: ${new Date().toLocaleString()}`,
      '',
      ...PTW_ITEMS.map((item, i) => `${ptwChecks[i] ? '✅' : '⬜'} ${item}`),
      '',
      'Note: Always comply with official Permit-to-Work & approved POWERGRID SOP.',
    ]
      .filter(Boolean)
      .join('\n');
    await Share.share({ message: msg });
  };

  const handleGenerateTripDispatch = async (saveLog: boolean) => {
    const line = lines.find((l) => l.id === selectedLineId);
    const km = Number.parseFloat(faultDistKm.replace(',', '.'));
    let spanBlock = `TWFL Reading: ${faultDistKm || 'N/A'} km from End-${refEnd}`;

    if (line && Number.isFinite(km) && km >= 0) {
      const towers = await getTowersForLine(line.id);
      const est = estimateFaultLocation(line.id, line.name, towers, refEnd, km);
      if (est) {
        spanBlock = [
          `TWFL Reading: ${km.toFixed(2)} km from End-${refEnd} (${
            refEnd === 'A' ? line.endAName : line.endBName
          })`,
          `Est. Fault Span: Loc ${est.fromTower.locNo} ↔ Loc ${est.toTower.locNo} (${est.fromKm.toFixed(2)}–${est.toKm.toFixed(2)} km)`,
          `Loc ${est.fromTower.locNo} Map: ${buildGoogleMapsLink(est.fromTower.latitude, est.fromTower.longitude)}`,
          `Loc ${est.toTower.locNo} Map: ${buildGoogleMapsLink(est.toTower.latitude, est.toTower.longitude)}`,
        ].join('\n');

        if (saveLog) {
          await addPatrolLog({
            tower: est.fromTower,
            status: 'Tripping/Flashover',
            remark: `${faultType} | Phase ${phase} | TWFL ${km.toFixed(2)} km from End-${refEnd}${tripRemark ? ` | ${tripRemark}` : ''}`,
          });
        }
      }
    }

    const msg = [
      `*POWERGRID LINE TRIPPING / PATROL DISPATCH*`,
      `Line: ${line ? `${line.voltageLabel} ${line.name}` : 'Select Line'}`,
      `Time: ${new Date().toLocaleString()}`,
      `Fault: ${faultType} | Phase: ${phase}`,
      `Weather: ${weather}`,
      spanBlock,
      crewName.trim() ? `Patrol Team: ${crewName.trim()}` : '',
      tripRemark.trim() ? `Observation: ${tripRemark.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await Share.share({
      title: 'Line Tripping Dispatch',
      message: msg,
    });

    if (saveLog) {
      Alert.alert('Saved & Ready', 'Tripping entry also saved locally in Patrol Logs.');
    }
  };

  const exportAny = async (
    kind: 'kmz' | 'kml' | 'geojson' | 'gpx' | 'csv_towers' | 'json' | 'patrol' | 'lines' | 'places' | 'earth'
  ) => {
    try {
      if (
        kind === 'kmz' ||
        kind === 'kml' ||
        kind === 'geojson' ||
        kind === 'gpx' ||
        kind === 'csv_towers' ||
        kind === 'json'
      ) {
        const count = await runCustomExport({
          ...DEFAULT_EXPORT_OPTIONS,
          format: kind,
          includeEarthReadings: kind === 'json',
        });
        if (count === 0) {
          Alert.alert('Nothing to Export', 'Import a line or save a place first.');
        }
      } else if (kind === 'lines') {
        const n = await exportLinesCsv();
        if (n === 0) Alert.alert('Empty', 'No lines imported yet.');
      } else if (kind === 'patrol') {
        const n = await exportPatrolLogsCsv();
        if (n === 0) Alert.alert('Empty', 'No patrol logs saved yet.');
      } else if (kind === 'places') {
        const n = await exportPlacesCsv();
        if (n === 0) Alert.alert('Empty', 'No saved places yet.');
      } else {
        const n = await exportEarthCsv();
        if (n === 0) Alert.alert('Empty', 'No earth resistance readings yet.');
      }
    } catch (err: any) {
      Alert.alert('Export Error', err?.message || 'Could not share export.');
    }
  };

  const confirmCleanup = (
    title: string,
    message: string,
    action: () => Promise<void>
  ) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm Delete',
        style: 'destructive',
        onPress: async () => {
          await action();
          await refreshLines();
          await loadEarth();
        },
      },
    ]);
  };

  const tabButton = (key: ToolsTab, label: string, icon: keyof typeof Ionicons.glyphMap) => {
    const active = tab === key;
    return (
      <TouchableOpacity
        key={key}
        onPress={() => setTab(key)}
        style={[
          styles.subTab,
          {
            backgroundColor: active ? colors.primary : colors.surface,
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
            styles.subTabText,
            { color: active ? colors.primaryText : colors.text },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  const ptwDoneCount = ptwChecks.filter(Boolean).length;
  const ptwAllChecked = ptwDoneCount === PTW_ITEMS.length;
  const ptwProgressPct = Math.round((ptwDoneCount / PTW_ITEMS.length) * 100);

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <View style={styles.header}>
        <View style={styles.headerTitleGroup}>
          <BrandLogo size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              Field Tools
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
              Offline POWERGRID toolkit
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <TouchableOpacity
            onPress={() => setAboutVisible(true)}
            accessibilityLabel="About GridTrace"
            style={[
              styles.freeBadge,
              {
                width: 38,
                height: 38,
                paddingHorizontal: 0,
                paddingVertical: 0,
                borderRadius: 19,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="information-circle-outline" size={20} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setHelpVisible(true)}
            accessibilityLabel="Tools Help Guide"
            style={[
              styles.freeBadge,
              {
                width: 38,
                height: 38,
                paddingHorizontal: 0,
                paddingVertical: 0,
                borderRadius: 19,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="help-circle-outline" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.subTabScroll}
        contentContainerStyle={styles.subTabRow}
      >
        {tabButton('dispatch', 'Trip Alert', 'flash')}
        {tabButton('ptw', 'Safety', 'shield-checkmark')}
        {tabButton('calc', 'Calc', 'calculator')}
        {tabButton('export', 'Export', 'download')}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {settings.keepScreenSimple && (
          <View
            style={[
              styles.tipPill,
              { backgroundColor: colors.infoSoft, borderColor: `${colors.primary}44` },
            ]}
          >
            <Ionicons name="bulb-outline" size={15} color={colors.primary} />
            <Text style={[styles.tipPillText, { color: colors.text }]}>
              <Text style={{ fontWeight: '800', color: colors.primary }}>What this does: </Text>
              {tab === 'dispatch'
                ? 'Make a ready WhatsApp fault message with Google Maps links.'
                : tab === 'ptw'
                  ? 'Tick off 8 safety checks before climbing or working.'
                  : tab === 'calc'
                    ? 'Check wire sag, fault km, and earthing Ω readings.'
                    : 'Save your lines for Google Earth, My Maps, Excel, or backup.'}
            </Text>
          </View>
        )}

        {tab === 'dispatch' && (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.dispatchHeaderRow}>
              <View style={[styles.dispatchIconWrap, { backgroundColor: colors.dangerSoft }]}>
                <Ionicons name="flash" size={20} color={colors.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Trip Alert Message
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
                  Ready fault message with nearest tower map links
                </Text>
              </View>
            </View>

            {/* 1. Line */}
            <View style={[styles.stepSection, { borderTopColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.stepBadgeText, { color: colors.primaryText }]}>1</Text>
                </View>
                <Text style={[styles.stepTitle, { color: colors.text }]}>Line</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {lines.map((l) => {
                  const active = l.id === selectedLineId;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      onPress={() => setSelectedLineId(l.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? `${l.color}22` : colors.bg,
                          borderColor: active ? l.color : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.chipText, { color: active ? l.color : colors.text }]}
                        numberOfLines={1}
                      >
                        {l.voltageLabel} · {l.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* 2. Fault & Phase */}
            <View style={[styles.stepSection, { borderTopColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: colors.danger }]}>
                  <Text style={[styles.stepBadgeText, { color: '#FFFFFF' }]}>2</Text>
                </View>
                <Text style={[styles.stepTitle, { color: colors.text }]}>Fault & Phase</Text>
              </View>
              <Text style={[styles.subLabel, { color: colors.textMuted }]}>FAULT TYPE</Text>
              <View style={styles.chipWrap}>
                {FAULT_TYPES.map((ft) => (
                  <TouchableOpacity
                    key={ft}
                    onPress={() => setFaultType(ft)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: faultType === ft ? colors.danger : colors.bg,
                        borderColor: faultType === ft ? colors.danger : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: faultType === ft ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {ft}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.subLabel, { color: colors.textMuted, marginTop: 10 }]}>
                PHASE
              </Text>
              <View style={styles.chipWrap}>
                {PHASES.map((ph) => (
                  <TouchableOpacity
                    key={ph}
                    onPress={() => setPhase(ph)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: phase === ph ? colors.primary : colors.bg,
                        borderColor: phase === ph ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: phase === ph ? colors.primaryText : colors.text },
                      ]}
                    >
                      {ph}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 3. Distance (km) */}
            <View style={[styles.stepSection, { borderTopColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.stepBadgeText, { color: colors.primaryText }]}>3</Text>
                </View>
                <Text style={[styles.stepTitle, { color: colors.text }]}>Distance (km)</Text>
              </View>
              <View style={styles.rowGap}>
                <View
                  style={[
                    styles.distanceInputWrap,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <TextInput
                    value={faultDistKm}
                    onChangeText={setFaultDistKm}
                    placeholder="e.g. 2.45"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={[styles.distanceInput, { color: colors.text }]}
                  />
                  <View style={[styles.unitTag, { backgroundColor: colors.surfaceAlt }]}>
                    <Text style={[styles.unitTagText, { color: colors.textSecondary }]}>km</Text>
                  </View>
                </View>
                {(['A', 'B'] as const).map((end) => (
                  <TouchableOpacity
                    key={end}
                    onPress={() => setRefEnd(end)}
                    style={[
                      styles.endPill,
                      {
                        backgroundColor: refEnd === end ? colors.primary : colors.bg,
                        borderColor: refEnd === end ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.endPillText,
                        { color: refEnd === end ? colors.primaryText : colors.text },
                      ]}
                    >
                      End-{end}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 4. Weather & Crew */}
            <View style={[styles.stepSection, { borderTopColor: colors.border }]}>
              <View style={styles.stepHeader}>
                <View style={[styles.stepBadge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.stepBadgeText, { color: colors.primaryText }]}>4</Text>
                </View>
                <Text style={[styles.stepTitle, { color: colors.text }]}>Weather & Crew</Text>
              </View>
              <View style={styles.chipWrap}>
                {WEATHERS.map((w) => (
                  <TouchableOpacity
                    key={w}
                    onPress={() => setWeather(w)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: weather === w ? colors.primary : colors.bg,
                        borderColor: weather === w ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: weather === w ? colors.primaryText : colors.text },
                      ]}
                    >
                      {w}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                value={crewName}
                onChangeText={setCrewName}
                placeholder="Patrol team / Technician name (optional)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    color: colors.text,
                    marginTop: 10,
                  },
                ]}
              />
              <TextInput
                value={tripRemark}
                onChangeText={setTripRemark}
                placeholder="Observation / relay note (optional)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    color: colors.text,
                    marginTop: 8,
                  },
                ]}
              />
            </View>

            <TouchableOpacity
              onPress={() => handleGenerateTripDispatch(true)}
              style={[styles.ctaBtn, { backgroundColor: '#DC2626', marginTop: 12 }]}
            >
              <Ionicons name="logo-whatsapp" size={19} color="#FFFFFF" />
              <Text style={styles.ctaText}>Send WhatsApp & Save Log</Text>
            </TouchableOpacity>
          </View>
        )}

        {tab === 'ptw' && (
          <>
            {/* POWERGRID Power Pack shortcuts */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <TouchableOpacity
                onPress={() => setPermitLogVisible(true)}
                style={[
                  styles.card,
                  {
                    flex: 1,
                    marginBottom: 0,
                    backgroundColor: colors.surface,
                    borderColor: '#059669',
                    padding: 12,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Ionicons name="document-text-outline" size={18} color="#059669" />
                  <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                    Permit Log
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>
                  Track Active / Closed PTW shutdowns
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setFieldHubVisible(true)}
                style={[
                  styles.card,
                  {
                    flex: 1,
                    marginBottom: 0,
                    backgroundColor: colors.surface,
                    borderColor: '#D97706',
                    padding: 12,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Ionicons name="book-outline" size={18} color="#D97706" />
                  <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                    Field Codes
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>
                  Tower, CAT-I/II/III, RoW & Soil guide
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <TouchableOpacity
                onPress={() => setBayContactsVisible(true)}
                style={[
                  styles.card,
                  {
                    flex: 1,
                    marginBottom: 0,
                    backgroundColor: colors.surface,
                    borderColor: colors.primary,
                    padding: 12,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Ionicons name="call-outline" size={18} color={colors.primary} />
                  <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                    Bay & Call
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>
                  Bay No., Relay & Control Room
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setTrackVisible(true)}
                style={[
                  styles.card,
                  {
                    flex: 1,
                    marginBottom: 0,
                    backgroundColor: colors.surface,
                    borderColor: '#DC2626',
                    padding: 12,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Ionicons name="radio-button-on" size={17} color="#DC2626" />
                  <Text style={{ fontSize: 13, fontWeight: '900', color: colors.text }}>
                    Road Track
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>
                  Record jeep route & export
                </Text>
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Safety Checklist (8 Steps)
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
                    Saved on your phone automatically
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={resetPtw}
                  style={[
                    styles.resetBtn,
                    { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                  ]}
                >
                  <Ionicons name="refresh-outline" size={14} color={colors.danger} />
                  <Text style={[styles.resetText, { color: colors.danger }]}>Reset</Text>
                </TouchableOpacity>
              </View>

              {/* Visual PTW Progress Bar */}
              <View
                style={[
                  styles.ptwProgressCard,
                  {
                    backgroundColor: ptwAllChecked ? colors.successSoft : colors.bg,
                    borderColor: ptwAllChecked ? '#059669' : colors.border,
                  },
                ]}
              >
                <View style={styles.ptwProgressTop}>
                  <Text style={[styles.ptwProgressCount, { color: colors.text }]}>
                    {ptwDoneCount} / {PTW_ITEMS.length} checked
                  </Text>
                  {ptwAllChecked ? (
                    <View style={styles.allCheckedBadge}>
                      <Ionicons name="checkmark-circle" size={13} color="#FFFFFF" />
                      <Text style={styles.allCheckedText}>ALL CHECKED</Text>
                    </View>
                  ) : (
                    <View style={[styles.pctBadge, { backgroundColor: colors.surfaceAlt }]}>
                      <Text style={[styles.pctBadgeText, { color: colors.textSecondary }]}>
                        {ptwProgressPct}%
                      </Text>
                    </View>
                  )}
                </View>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: colors.isDark ? '#1E293B' : '#E2E8F0' },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${ptwProgressPct}%`,
                        backgroundColor: '#059669',
                      },
                    ]}
                  />
                </View>
              </View>

              <TextInput
                value={ptwLineName}
                onChangeText={setPtwLineName}
                placeholder="Line name / Shutdown ref. (optional)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    color: colors.text,
                    marginBottom: 12,
                  },
                ]}
              />

              {PTW_ITEMS.map((item, i) => {
                const checked = ptwChecks[i];
                return (
                  <TouchableOpacity
                    key={item}
                    activeOpacity={0.75}
                    onPress={() => togglePtw(i)}
                    style={[
                      styles.checkRow,
                      {
                        backgroundColor: checked ? colors.successSoft : colors.bg,
                        borderColor: checked ? '#059669' : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.checkBoxIcon,
                        {
                          backgroundColor: checked ? '#059669' : 'transparent',
                          borderColor: checked ? '#059669' : colors.textMuted,
                        },
                      ]}
                    >
                      {checked ? (
                        <Ionicons name="checkmark" size={17} color="#FFFFFF" />
                      ) : (
                        <Text style={[styles.checkIndexText, { color: colors.textMuted }]}>
                          {i + 1}
                        </Text>
                      )}
                    </View>
                    <Text
                      style={[
                        styles.checkText,
                        {
                          color: colors.text,
                          opacity: checked ? 0.92 : 1,
                        },
                      ]}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                onPress={sharePtwSummary}
                style={[
                  styles.ctaBtn,
                  {
                    backgroundColor: ptwAllChecked ? '#059669' : colors.primary,
                    marginTop: 12,
                  },
                ]}
              >
                <Ionicons
                  name="share-outline"
                  size={18}
                  color={ptwAllChecked ? '#FFFFFF' : colors.primaryText}
                />
                <Text
                  style={[
                    styles.ctaText,
                    { color: ptwAllChecked ? '#FFFFFF' : colors.primaryText },
                  ]}
                >
                  Share Safety Summary
                </Text>
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Quick Field Safety Reminders
              </Text>
              {VOLTAGE_SAFETY_NOTES.map((v) => (
                <View
                  key={v.kv}
                  style={[styles.noteBox, { backgroundColor: colors.bg, borderColor: colors.border }]}
                >
                  <Text style={[styles.noteKv, { color: colors.warning }]}>{v.kv}</Text>
                  <Text style={[styles.noteText, { color: colors.textSecondary }]}>
                    {v.note}
                  </Text>
                </View>
              ))}
              <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
                Reminder only — always follow current approved POWERGRID O&M SOPs, official
                Permit-to-Work instructions, and applicable CEA safety regulations.
              </Text>
            </View>
          </>
        )}

        {tab === 'calc' && (
          <>
            <TouchableOpacity
              onPress={() => {
                if (lines.length === 0) {
                  Alert.alert('No Lines Loaded', 'Import a line or load samples first to view the span & height profile.');
                  return;
                }
                setProfileLineId(selectedLineId || lines[0].id);
              }}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.primary,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 11,
                },
              ]}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 16,
                  backgroundColor: colors.infoSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="bar-chart-outline" size={21} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Span & Elevation Profile Chart
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
                  See every tower height (RL) & spot the longest span instantly
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
            <SagCalculatorCard />
            <TwflZoneConverterCard />
            <EarthResistanceCard
              readings={earthReadings}
              defaultLineName={lines[0]?.name || ''}
              onChanged={loadEarth}
            />
          </>
        )}

        {tab === 'export' && (
          <>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                setExportInitialFormat('kmz');
                setExportModalVisible(true);
              }}
              style={[styles.card, styles.exportHeroCard]}
            >
              <View style={styles.exportHeroTop}>
                <View style={styles.exportHeroIcon}>
                  <Ionicons name="options" size={24} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.exportHeroTitle}>Choose What to Export</Text>
                  <Text style={styles.exportHeroSub}>
                    Pick lines, details & file type before saving
                  </Text>
                </View>
                <View style={styles.exportHeroChevron}>
                  <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
                </View>
              </View>
              <View style={styles.exportHeroExtRow}>
                {['.KMZ', '.KML', '.GEOJSON', '.GPX', '.CSV'].map((ext) => (
                  <View key={ext} style={styles.exportHeroPill}>
                    <Text style={styles.exportHeroPillText}>{ext}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={async () => {
                try {
                  await exportPrintableHtmlReport();
                } catch (err: any) {
                  Alert.alert('Report Error', err?.message || 'Could not generate report.');
                }
              }}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.primary,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 11,
                },
              ]}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 16,
                  backgroundColor: colors.infoSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="print-outline" size={21} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Printable PDF / HTML Report
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
                  Print via USB HP printer or save as PDF from Chrome
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setOfflineTilesVisible(true)}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: '#0891B2',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 11,
                },
              ]}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 16,
                  backgroundColor: colors.infoSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="cloud-download-outline" size={21} color="#0891B2" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Offline Corridor Tile Cache
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
                  Download free satellite/street tiles before zero-signal patrol
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#0891B2" />
            </TouchableOpacity>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                One-Tap Export
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Opens directly in Google Earth, My Maps, Excel, or GPS apps
              </Text>

              <View style={styles.exportGrid}>
                {[
                  {
                    key: 'kmz' as const,
                    ext: '.KMZ',
                    title: 'Google Earth',
                    sub: 'Best & smallest',
                    tint: '#059669',
                  },
                  {
                    key: 'kml' as const,
                    ext: '.KML',
                    title: 'Standard KML',
                    sub: 'QGIS & ArcGIS',
                    tint: '#0284C7',
                  },
                  {
                    key: 'geojson' as const,
                    ext: '.GEOJSON',
                    title: 'Web GIS',
                    sub: 'Maps & geojson.io',
                    tint: '#7C3AED',
                  },
                  {
                    key: 'gpx' as const,
                    ext: '.GPX',
                    title: 'GPS Track',
                    sub: 'Garmin & OsmAnd',
                    tint: '#D97706',
                  },
                  {
                    key: 'csv_towers' as const,
                    ext: '.CSV',
                    title: 'Towers Sheet',
                    sub: 'My Maps & Excel',
                    tint: '#2563EB',
                  },
                  {
                    key: 'json' as const,
                    ext: '.JSON',
                    title: 'Full Backup',
                    sub: 'All offline data',
                    tint: '#475569',
                  },
                  {
                    key: 'patrol' as const,
                    ext: '.CSV',
                    title: 'Patrol Logs',
                    sub: 'Status & remarks',
                    tint: '#0891B2',
                  },
                  {
                    key: 'lines' as const,
                    ext: '.CSV',
                    title: 'Lines List',
                    sub: `${lines.length} saved lines`,
                    tint: '#3B82F6',
                  },
                  {
                    key: 'places' as const,
                    ext: '.CSV',
                    title: 'Saved Places',
                    sub: 'Gates & yards',
                    tint: '#F59E0B',
                  },
                  {
                    key: 'earth' as const,
                    ext: '.CSV',
                    title: 'Earth Ω Log',
                    sub: `${earthReadings.length} readings`,
                    tint: '#DC2626',
                  },
                ].map((item) => (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() => exportAny(item.key)}
                    activeOpacity={0.8}
                    style={[
                      styles.exportGridCard,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.exportGridTop}>
                      <View
                        style={[
                          styles.extBadge,
                          {
                            backgroundColor: colors.isDark ? `${item.tint}2E` : `${item.tint}18`,
                            borderColor: `${item.tint}55`,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                          style={[styles.extBadgeText, { color: item.tint }]}
                        >
                          {item.ext}
                        </Text>
                      </View>
                      <Ionicons name="share-outline" size={16} color={item.tint} />
                    </View>
                    <Text
                      style={[styles.expTitle, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.expSub, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {item.sub}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View
              style={[
                styles.card,
                styles.cleanupCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.danger,
                },
              ]}
            >
              <View
                style={[
                  styles.cleanupBanner,
                  { backgroundColor: colors.dangerSoft, borderColor: `${colors.danger}44` },
                ]}
              >
                <Ionicons name="warning-outline" size={20} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { color: colors.danger }]}>
                    Data Cleanup & Bulk Remove
                  </Text>
                  <Text style={[styles.cleanupSub, { color: colors.danger }]}>
                    Irreversible actions — asks for confirmation before deleting
                  </Text>
                </View>
              </View>
              {[
                {
                  label: 'Remove Only Sample/Demo Lines',
                  icon: 'flask-outline' as const,
                  onPress: () =>
                    confirmCleanup(
                      'Remove Sample Lines?',
                      'Deletes only built-in sample lines. Your real lines stay safe.',
                      async () => {
                        await deleteSampleLines();
                      }
                    ),
                },
                {
                  label: 'Clear All Patrol Logs',
                  icon: 'clipboard-outline' as const,
                  onPress: () =>
                    confirmCleanup(
                      'Clear All Patrol Logs?',
                      'Permanently delete every saved patrol inspection record?',
                      async () => {
                        await deletePatrolLogsByStatus('ALL');
                      }
                    ),
                },
                {
                  label: 'Clear All Saved Places',
                  icon: 'bookmark-outline' as const,
                  onPress: () =>
                    confirmCleanup(
                      'Clear All Saved Places?',
                      'Permanently delete all bookmarked gates, roads & fault spots?',
                      async () => {
                        await clearAllSavedPlaces();
                      }
                    ),
                },
                {
                  label: 'Clear All Earth Resistance Readings',
                  icon: 'analytics-outline' as const,
                  onPress: () =>
                    confirmCleanup(
                      'Clear Earth Readings?',
                      'Permanently delete all saved Ω footing resistance readings?',
                      async () => {
                        await clearAllEarthReadings();
                      }
                    ),
                },
                {
                  label: 'Reset Entire App Data (Fresh Start)',
                  icon: 'trash-outline' as const,
                  onPress: () =>
                    confirmCleanup(
                      'Reset ALL Local Data?',
                      'This wipes ALL lines, towers, patrol logs, saved places & earth readings. Export a .JSON backup first!',
                      async () => {
                        await clearAllAppData();
                      }
                    ),
                },
              ].map((row) => (
                <TouchableOpacity
                  key={row.label}
                  onPress={row.onPress}
                  style={[
                    styles.cleanupRow,
                    { backgroundColor: colors.dangerSoft, borderColor: `${colors.danger}66` },
                  ]}
                >
                  <Ionicons name={row.icon} size={18} color={colors.danger} />
                  <Text style={[styles.expTitle, { color: colors.danger, flex: 1 }]}>
                    {row.label}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.danger} />
                </TouchableOpacity>
              ))}
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.primary },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Restore Full Backup (.JSON)
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Restore lines, towers, patrol logs, saved places & earth readings from a GridTrace JSON backup file
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={async () => {
                    try {
                      const res = await pickAndRestoreBackupJson('merge');
                      if (!res) return;
                      await refreshLines();
                      await loadEarth();
                      showGridToast(
                        `Merged ${res.linesRestored} lines & ${res.towersRestored} towers!`,
                        'success'
                      );
                    } catch (err: any) {
                      Alert.alert('Restore Failed', err?.message || 'Invalid backup file.');
                    }
                  }}
                  style={[
                    styles.ctaBtn,
                    { flex: 1, backgroundColor: colors.primary, height: 42 },
                  ]}
                >
                  <Ionicons name="git-merge-outline" size={17} color={colors.primaryText} />
                  <Text style={[styles.ctaText, { fontSize: 13, color: colors.primaryText }]}>
                    Merge Backup
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    Alert.alert(
                      'Replace All With Backup?',
                      'This replaces all current local data with the backup file you pick. Continue?',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Pick & Replace',
                          style: 'destructive',
                          onPress: async () => {
                            try {
                              const res = await pickAndRestoreBackupJson('replace');
                              if (!res) return;
                              await refreshLines();
                              await loadEarth();
                              showGridToast(
                                `Restored ${res.linesRestored} lines & ${res.towersRestored} towers!`,
                                'success'
                              );
                            } catch (err: any) {
                              Alert.alert(
                                'Restore Failed',
                                err?.message || 'Invalid backup file.'
                              );
                            }
                          },
                        },
                      ]
                    );
                  }}
                  style={[
                    styles.ctaBtn,
                    {
                      flex: 1,
                      backgroundColor: colors.surfaceAlt,
                      borderWidth: 1,
                      borderColor: colors.border,
                      height: 42,
                    },
                  ]}
                >
                  <Ionicons name="refresh-outline" size={17} color={colors.text} />
                  <Text style={[styles.ctaText, { fontSize: 13, color: colors.text }]}>
                    Replace All
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => setAboutVisible(true)}
              style={[
                styles.brandFooter,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <BrandLogo size={26} />
              <Text style={[styles.brandFooterText, { color: colors.textMuted }]}>
                GridTrace · 100% Free Offline POWERGRID GIS · Tap for About
              </Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      <PowergridFieldHubModal
        visible={fieldHubVisible}
        onClose={() => setFieldHubVisible(false)}
      />

      <ShiftPermitLogModal
        visible={permitLogVisible}
        onClose={() => setPermitLogVisible(false)}
        lines={lines}
      />

      <BayContactsModal
        visible={bayContactsVisible}
        onClose={() => setBayContactsVisible(false)}
        lines={lines}
      />

      <TrackRecorderModal
        visible={trackVisible}
        onClose={() => setTrackVisible(false)}
      />

      <OfflineTilesModal
        visible={offlineTilesVisible}
        onClose={() => setOfflineTilesVisible(false)}
        lines={lines}
      />

      <TowerProfileModal
        visible={Boolean(profileLine)}
        line={profileLine}
        onClose={() => setProfileLineId(null)}
        onLocateTower={(twr) => {
          setProfileLineId(null);
          requestMapJump({ type: 'tower', towerId: twr.id, zoom: Math.max(18.5, settings.gpsZoomLevel - 0.5) });
          router.push('/(tabs)');
        }}
      />

      <ExportModal
        visible={exportModalVisible}
        onClose={() => setExportModalVisible(false)}
        lines={lines}
        initialFormat={exportInitialFormat}
      />

      <AboutModal
        visible={aboutVisible}
        onClose={() => setAboutVisible(false)}
        onOpenTour={() => {
          setAboutVisible(false);
          setTourVisible(true);
        }}
        onOpenGuide={() => {
          setAboutVisible(false);
          setHelpVisible(true);
        }}
      />

      <WelcomeTourModal
        visible={tourVisible}
        onClose={() => setTourVisible(false)}
      />

      <HelpGuideModal
        visible={helpVisible}
        onClose={() => setHelpVisible(false)}
        initialTab={tab === 'export' ? 'export' : 'map'}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  freeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 18,
  },
  freeBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  subTabScroll: {
    maxHeight: 48,
    marginBottom: 8,
  },
  subTabRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  subTab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 15,
    borderRadius: 19,
    borderWidth: 1,
  },
  subTabText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 10,
  },
  dispatchHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  dispatchIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    marginBottom: 12,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 9,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 12.5,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  subLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  chipRow: {
    gap: 7,
    paddingBottom: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 235,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rowGap: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '800',
  },
  ptwProgressCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 11,
    marginBottom: 12,
  },
  ptwProgressTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  ptwProgressCount: {
    fontSize: 13.5,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  allCheckedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#059669',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 16,
  },
  allCheckedText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  pctBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  pctBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
  },
  distanceInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingLeft: 12,
    paddingRight: 7,
    height: 44,
    gap: 6,
  },
  distanceInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  unitTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  unitTagText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    fontWeight: '600',
  },
  endPill: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endPillText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 16,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 54,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  checkBoxIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkIndexText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  checkText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  noteBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginTop: 8,
  },
  noteKv: {
    fontSize: 12.5,
    fontWeight: '800',
    marginBottom: 3,
  },
  noteText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  disclaimer: {
    fontSize: 11,
    marginTop: 10,
    fontStyle: 'italic',
  },
  exportHeroCard: {
    backgroundColor: '#059669',
    borderColor: '#34D399',
    padding: 15,
  },
  exportHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  exportHeroIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportHeroTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  exportHeroSub: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    marginTop: 2,
  },
  exportHeroChevron: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportHeroExtRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  exportHeroPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  exportHeroPillText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  exportGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  exportGridCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  exportGridTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  extBadge: {
    minWidth: 46,
    height: 24,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  extBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  expTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  expSub: {
    fontSize: 11,
    lineHeight: 14,
  },
  cleanupCard: {
    marginTop: 8,
    borderWidth: 1.5,
  },
  cleanupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 4,
  },
  cleanupSub: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
    opacity: 0.9,
  },
  cleanupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 8,
  },
  brandFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginTop: 2,
    marginBottom: 8,
  },
  brandFooterText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  tipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 10,
  },
  tipPillText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
});
