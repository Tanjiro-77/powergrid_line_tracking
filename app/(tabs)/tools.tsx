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
import {
  AppleLargeHeader,
  GlassIconButton,
  GlassScreenEnter,
  GlassSegmentedControl,
  GlassSeparator,
  IosIconTile,
} from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { CrossingRegisterModal } from '@/src/components/CrossingRegisterModal';
import { EarthTrendChart } from '@/src/components/EarthTrendChart';
import { EmergencyDialBar } from '@/src/components/EmergencyDialBar';
import { ExportModal } from '@/src/components/ExportModal';
import { FaultEventsModal } from '@/src/components/FaultEventsModal';
import { showGridToast } from '@/src/components/GridToast';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { OfflineTilesModal } from '@/src/components/OfflineTilesModal';
import { PowergridFieldHubModal } from '@/src/components/PowergridFieldHub';
import { ShiftHandoverModal } from '@/src/components/ShiftHandoverModal';
import { ShiftPermitLogModal } from '@/src/components/ShiftPermitLogModal';
import { SpareKitModal } from '@/src/components/SpareKitModal';
import { SwitchyardBayModal } from '@/src/components/SwitchyardBayModal';
import { ThermalAndSeasonalModal } from '@/src/components/ThermalAndSeasonalModal';
import {
  EarthResistanceCard,
  SagCalculatorCard,
  TwflZoneConverterCard,
} from '@/src/components/ToolsCalculators';
import { TowerProfileModal } from '@/src/components/TowerProfileModal';
import { TrackRecorderModal } from '@/src/components/TrackRecorderModal';
import { WelcomeTourModal } from '@/src/components/WelcomeTourModal';
import { getUiStrings } from '@/src/constants/i18n';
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
import { exportDeltaSyncFile, pickAndMergeDeltaSync } from '@/src/utils/deltaSync';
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
  const t = getUiStrings(settings.language);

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
  const [faultEventsVisible, setFaultEventsVisible] = useState(false);
  const [handoverVisible, setHandoverVisible] = useState(false);
  const [thermalVisible, setThermalVisible] = useState(false);
  const [crossingVisible, setCrossingVisible] = useState(false);
  const [spareKitVisible, setSpareKitVisible] = useState(false);
  const [bayCardsVisible, setBayCardsVisible] = useState(false);
  const [profileLineId, setProfileLineId] = useState<string | null>(null);
  const profileLine = lines.find((l) => l.id === profileLineId) || null;

  // Tripping dispatch state
  const [selectedLineId, setSelectedLineId] = useState('');
  const [refEnd, setRefEnd] = useState<'A' | 'B'>('A');
  const [faultDistKm, setFaultDistKm] = useState('');
  const [faultType, setFaultType] = useState(FAULT_TYPES[0]);
  const [phase, setPhase] = useState(PHASES[0]);
  const [weather, setWeather] = useState(WEATHERS[0]);
  const [relayZone, setRelayZone] = useState('Zone-1');
  const [arStatus, setArStatus] = useState('A/R Lockout');
  const [carrierStatus, setCarrierStatus] = useState('OK');
  const [drTime, setDrTime] = useState('');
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
      `Time: ${new Date().toLocaleString('en-IN')}`,
      `Fault: ${faultType} | Phase: ${phase} | ${relayZone}`,
      `A/R: ${arStatus} | Carrier/DEF: ${carrierStatus}`,
      drTime.trim() ? `DR Time: ${drTime.trim()}` : '',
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

  const ptwDoneCount = ptwChecks.filter(Boolean).length;
  const ptwAllChecked = ptwDoneCount === PTW_ITEMS.length;
  const ptwProgressPct = Math.round((ptwDoneCount / PTW_ITEMS.length) * 100);

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <AppleLargeHeader
        title={t.toolsTitle}
        subtitle={t.toolsSub}
        leading={<BrandLogo size={36} />}
        trailing={
          <>
            <GlassIconButton
              icon="information-circle-outline"
              onPress={() => setAboutVisible(true)}
              accessibilityLabel="About GridTrace"
            />
            <GlassIconButton
              icon="help-circle-outline"
              onPress={() => setHelpVisible(true)}
              accessibilityLabel="Tools Help Guide"
            />
          </>
        }
      />

      {/* Authentic Apple iOS 26 animated sliding Liquid Glass Segmented Control */}
      <GlassSegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { key: 'dispatch', label: 'Trip', icon: 'flash' },
          { key: 'ptw', label: 'Safety', icon: 'shield-checkmark' },
          { key: 'calc', label: 'Calc', icon: 'calculator' },
          { key: 'export', label: 'Export', icon: 'download' },
        ]}
      />

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <GlassScreenEnter triggerKey={tab}>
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
          <>
          <EmergencyDialBar
            lineId={selectedLineId}
            onOpenContacts={() => setBayContactsVisible(true)}
          />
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
                  Standard Control Room / RLDC dispatch format
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {['Zone-1', 'Zone-2', 'Zone-3', 'SOTF', 'DEF'].map((z) => (
                <TouchableOpacity
                  key={z}
                  onPress={() => setRelayZone(z)}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    borderRadius: 9,
                    backgroundColor: relayZone === z ? colors.primary : colors.surfaceAlt,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: relayZone === z ? '#FFF' : colors.textSecondary }}>
                    {z}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {['A/R Successful', 'A/R Lockout', 'No A/R'].map((ar) => (
                <TouchableOpacity
                  key={ar}
                  onPress={() => setArStatus(ar)}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    borderRadius: 9,
                    backgroundColor: arStatus === ar ? '#FF3B30' : colors.surfaceAlt,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: arStatus === ar ? '#FFF' : colors.textSecondary }}>
                    {ar}
                  </Text>
                </TouchableOpacity>
              ))}
              {['OK', 'Fail', 'N/A'].map((c) => (
                <TouchableOpacity
                  key={`car_${c}`}
                  onPress={() => setCarrierStatus(c)}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    borderRadius: 9,
                    backgroundColor: carrierStatus === c ? '#5856D6' : colors.surfaceAlt,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: carrierStatus === c ? '#FFF' : colors.textSecondary }}>
                    Car: {c}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              value={drTime}
              onChangeText={setDrTime}
              placeholder="DR / Relay timestamp (e.g. 14:22:08.410 IST)"
              placeholderTextColor={colors.textMuted}
              style={{
                marginTop: 8,
                height: 38,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.bg,
                color: colors.text,
                paddingHorizontal: 10,
                fontSize: 12.5,
              }}
            />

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
              style={[styles.ctaBtn, { backgroundColor: '#FF3B30', marginTop: 12 }]}
            >
              <Ionicons name="logo-whatsapp" size={19} color="#FFFFFF" />
              <Text style={styles.ctaText}>Send WhatsApp & Save Log</Text>
            </TouchableOpacity>
          </View>
          </>
        )}

        {tab === 'ptw' && (
          <>
            {/* Apple Inset Grouped POWERGRID Shortcuts */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                  padding: 0,
                  overflow: 'hidden',
                },
              ]}
            >
              {[
                {
                  title: 'Permit Log (PTW)',
                  sub: 'Earthing-chain safety interlock & permits',
                  icon: 'document-text' as const,
                  bg: '#34C759',
                  onPress: () => setPermitLogVisible(true),
                },
                {
                  title: 'Shift Handover Diary',
                  sub: 'Formal Hindi / English WhatsApp register',
                  icon: 'newspaper' as const,
                  bg: '#5856D6',
                  onPress: () => setHandoverVisible(true),
                },
                {
                  title: 'IR Thermal & Seasonal',
                  sub: 'Hotspot ΔT log, Pre-Monsoon & Fog checks',
                  icon: 'thermometer' as const,
                  bg: '#FF9500',
                  onPress: () => setThermalVisible(true),
                },
                {
                  title: 'Critical Crossing Register',
                  sub: 'Rail, NH/SH, River, EHV & Forest spans',
                  icon: 'warning' as const,
                  bg: '#D97706',
                  onPress: () => setCrossingVisible(true),
                },
                {
                  title: 'Restoration Kit & Spares',
                  sub: 'Voltage-wise T&P kit & store stock count',
                  icon: 'briefcase' as const,
                  bg: '#32ADE6',
                  onPress: () => setSpareKitVisible(true),
                },
                {
                  title: 'Switchyard Bay Cards',
                  sub: 'CB, CT, CVT, LA, WT, Isolator & Reactor log',
                  icon: 'hardware-chip' as const,
                  bg: '#0E7490',
                  onPress: () => setBayCardsVisible(true),
                },
                {
                  title: 'Field Codes Hub',
                  sub: 'Tower, CAT-I/II/III, RoW & Soil guide',
                  icon: 'book' as const,
                  bg: '#FF9500',
                  onPress: () => setFieldHubVisible(true),
                },
                {
                  title: 'Bay & Call Directory',
                  sub: 'Bay No., Relay & Control Room dial',
                  icon: 'call' as const,
                  bg: '#007AFF',
                  onPress: () => setBayContactsVisible(true),
                },
                {
                  title: 'GPS Road Track',
                  sub: 'Record approach road & export KMZ/GPX',
                  icon: 'radio-button-on' as const,
                  bg: '#FF3B30',
                  onPress: () => setTrackVisible(true),
                },
              ].map((row, idx, arr) => (
                <View key={row.title}>
                  <TouchableOpacity
                    activeOpacity={0.72}
                    onPress={row.onPress}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                    }}
                  >
                    <IosIconTile icon={row.icon} bg={row.bg} size={30} iconSize={16} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }} numberOfLines={1}>
                        {row.title}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }} numberOfLines={1}>
                        {row.sub}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color={colors.textMuted} style={{ opacity: 0.7 }} />
                  </TouchableOpacity>
                  {idx < arr.length - 1 && <GlassSeparator insetLeft={56} />}
                </View>
              ))}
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
                    borderColor: ptwAllChecked ? '#34C759' : colors.border,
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
                    { backgroundColor: colors.isDark ? '#2C2C2E' : 'rgba(118,118,128,0.16)' },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${ptwProgressPct}%`,
                        backgroundColor: '#34C759',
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
                        borderColor: checked ? '#34C759' : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.checkBoxIcon,
                        {
                          backgroundColor: checked ? '#34C759' : 'transparent',
                          borderColor: checked ? '#34C759' : colors.textMuted,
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
                    backgroundColor: ptwAllChecked ? '#34C759' : colors.primary,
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
              activeOpacity={0.76}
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
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                },
              ]}
            >
              <IosIconTile icon="bar-chart" bg="#007AFF" size={38} iconSize={20} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                  Span & Elevation Profile
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]} numberOfLines={1}>
                  Tower heights (RL) & longest span chart
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.textMuted} style={{ opacity: 0.7 }} />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => setFaultEventsVisible(true)}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                },
              ]}
            >
              <IosIconTile icon="flash" bg="#FF3B30" size={38} iconSize={20} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                  Fault History & Hotspots
                </Text>
                <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]} numberOfLines={1}>
                  Two-end A/B mismatch check & repeat-trip spans
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.textMuted} style={{ opacity: 0.7 }} />
            </TouchableOpacity>
            <SagCalculatorCard />
            <TwflZoneConverterCard />
            <EarthTrendChart readings={earthReadings} />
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

            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                  padding: 0,
                  overflow: 'hidden',
                },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.72}
                onPress={async () => {
                  try {
                    await exportPrintableHtmlReport();
                  } catch (err: any) {
                    Alert.alert('Report Error', err?.message || 'Could not generate report.');
                  }
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                }}
              >
                <IosIconTile icon="print" bg="#007AFF" size={32} iconSize={17} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }} numberOfLines={1}>
                    Printable PDF / HTML Report
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }} numberOfLines={1}>
                    Print via USB HP printer or save as PDF
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={colors.textMuted} style={{ opacity: 0.7 }} />
              </TouchableOpacity>
              <GlassSeparator insetLeft={58} />
              <TouchableOpacity
                activeOpacity={0.72}
                onPress={() => setOfflineTilesVisible(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                }}
              >
                <IosIconTile icon="cloud-download" bg="#30B0C7" size={32} iconSize={17} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }} numberOfLines={1}>
                    Offline Corridor Tile Cache
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }} numberOfLines={1}>
                    Pre-download satellite/street tiles offline
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={colors.textMuted} style={{ opacity: 0.7 }} />
              </TouchableOpacity>
            </View>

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
                    tint: '#34C759',
                  },
                  {
                    key: 'kml' as const,
                    ext: '.KML',
                    title: 'Standard KML',
                    sub: 'QGIS & ArcGIS',
                    tint: '#007AFF',
                  },
                  {
                    key: 'geojson' as const,
                    ext: '.GEOJSON',
                    title: 'Web GIS',
                    sub: 'Maps & geojson.io',
                    tint: '#AF52DE',
                  },
                  {
                    key: 'gpx' as const,
                    ext: '.GPX',
                    title: 'GPS Track',
                    sub: 'Garmin & OsmAnd',
                    tint: '#FF9500',
                  },
                  {
                    key: 'csv_towers' as const,
                    ext: '.CSV',
                    title: 'Towers Sheet',
                    sub: 'My Maps & Excel',
                    tint: '#007AFF',
                  },
                  {
                    key: 'json' as const,
                    ext: '.JSON',
                    title: 'Full Backup',
                    sub: 'All offline data',
                    tint: '#636366',
                  },
                  {
                    key: 'patrol' as const,
                    ext: '.CSV',
                    title: 'Patrol Logs',
                    sub: 'Status & remarks',
                    tint: '#30B0C7',
                  },
                  {
                    key: 'lines' as const,
                    ext: '.CSV',
                    title: 'Lines List',
                    sub: `${lines.length} saved lines`,
                    tint: '#007AFF',
                  },
                  {
                    key: 'places' as const,
                    ext: '.CSV',
                    title: 'Saved Places',
                    sub: 'Gates & yards',
                    tint: '#FF9500',
                  },
                  {
                    key: 'earth' as const,
                    ext: '.CSV',
                    title: 'Earth Ω Log',
                    sub: `${earthReadings.length} readings`,
                    tint: '#FF3B30',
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

            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                letterSpacing: 0.65,
                color: colors.danger,
                marginTop: 10,
                marginBottom: 6,
                marginLeft: 4,
              }}
            >
              DATA CLEANUP & BULK REMOVE
            </Text>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                  padding: 0,
                  overflow: 'hidden',
                },
              ]}
            >
              {[
                {
                  label: 'Remove Only Sample/Demo Lines',
                  icon: 'flask' as const,
                  bg: '#FF9500',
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
                  icon: 'clipboard' as const,
                  bg: '#FF3B30',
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
                  icon: 'bookmark' as const,
                  bg: '#FF3B30',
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
                  icon: 'analytics' as const,
                  bg: '#FF3B30',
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
                  icon: 'trash' as const,
                  bg: '#D70015',
                  onPress: () =>
                    confirmCleanup(
                      'Reset ALL Local Data?',
                      'This wipes ALL lines, towers, patrol logs, saved places & earth readings. Export a .JSON backup first!',
                      async () => {
                        await clearAllAppData();
                      }
                    ),
                },
              ].map((row, idx, arr) => (
                <View key={row.label}>
                  <TouchableOpacity
                    activeOpacity={0.72}
                    onPress={row.onPress}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                    }}
                  >
                    <IosIconTile icon={row.icon} bg={row.bg} size={28} iconSize={15} />
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 14.5,
                        fontWeight: '600',
                        color: idx === arr.length - 1 ? colors.danger : colors.text,
                      }}
                      numberOfLines={1}
                    >
                      {row.label}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colors.textMuted}
                      style={{ opacity: 0.7 }}
                    />
                  </TouchableOpacity>
                  {idx < arr.length - 1 && <GlassSeparator insetLeft={54} />}
                </View>
              ))}
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Team Delta Sync (WhatsApp / Offline)
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                Share only new patrol logs, faults, earth Ω readings & permits — merge with duplicate protection.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                {([7, 30, 0] as const).map((days) => (
                  <TouchableOpacity
                    key={days}
                    onPress={async () => {
                      try {
                        const n = await exportDeltaSyncFile(days);
                        if (n === 0) {
                          Alert.alert('Nothing New', 'No field records found in this time range.');
                        } else {
                          showGridToast(`Exported ${n} delta record(s)`, 'success');
                        }
                      } catch (err: any) {
                        Alert.alert('Sync Export Failed', err?.message || 'Unable to export delta.');
                      }
                    }}
                    style={[
                      styles.ctaBtn,
                      { flex: 1, backgroundColor: colors.surfaceAlt, height: 38 },
                    ]}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.text }}>
                      {days === 0 ? 'Send All' : `Last ${days}d`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                onPress={async () => {
                  try {
                    const res = await pickAndMergeDeltaSync();
                    if (!res) return;
                    await refreshLines();
                    await loadEarth();
                    showGridToast(
                      `Merged ${res.addedPatrol} patrol, ${res.addedFaults} fault, ${res.addedEarth} earth (${res.skippedDuplicates} skipped)`,
                      'success'
                    );
                  } catch (err: any) {
                    Alert.alert('Delta Import Failed', err?.message || 'Invalid delta file.');
                  }
                }}
                style={[styles.ctaBtn, { backgroundColor: '#34C759', height: 42 }]}
              >
                <Ionicons name="sync-outline" size={17} color="#FFFFFF" />
                <Text style={[styles.ctaText, { fontSize: 13.5, color: '#FFFFFF' }]}>
                  Import Team Delta (.gridtrace.json)
                </Text>
              </TouchableOpacity>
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
        </GlassScreenEnter>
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

      <ShiftHandoverModal
        visible={handoverVisible}
        onClose={() => setHandoverVisible(false)}
      />

      <ThermalAndSeasonalModal
        visible={thermalVisible}
        onClose={() => setThermalVisible(false)}
        lines={lines}
      />

      <CrossingRegisterModal
        visible={crossingVisible}
        onClose={() => setCrossingVisible(false)}
        onLocateTower={(tw) => {
          requestMapJump({
            type: 'tower',
            towerId: tw.id,
            lineId: tw.lineId,
            latitude: tw.latitude,
            longitude: tw.longitude,
            zoom: 17,
          });
        }}
      />

      <SpareKitModal
        visible={spareKitVisible}
        onClose={() => setSpareKitVisible(false)}
      />

      <SwitchyardBayModal
        visible={bayCardsVisible}
        onClose={() => setBayCardsVisible(false)}
      />

      <FaultEventsModal
        visible={faultEventsVisible}
        onClose={() => setFaultEventsVisible(false)}
        lines={lines}
        onLocateCoord={(lat, lng) => {
          requestMapJump({
            type: 'coord',
            latitude: lat,
            longitude: lng,
            zoom: 16.5,
          });
        }}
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
  body: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  card: {
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    padding: 14,
    marginBottom: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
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
    backgroundColor: '#34C759',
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
    borderWidth: 1,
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
    backgroundColor: '#34C759',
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
