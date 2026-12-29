import React, { useCallback, useEffect, useState } from 'react';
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
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  EarthResistanceCard,
  SagCalculatorCard,
  TwflZoneConverterCard,
} from '@/src/components/ToolsCalculators';
import { useGrid } from '@/src/context/GridContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addPatrolLog,
  EarthReading,
  getEarthReadings,
  getSetting,
  getTowersForLine,
  setSetting,
} from '@/src/db/database';
import {
  exportAllDataAsKml,
  exportEarthCsv,
  exportFullBackupJson,
  exportLinesCsv,
  exportPatrolLogsCsv,
  exportPlacesCsv,
} from '@/src/utils/exporters';
import { estimateFaultLocation } from '@/src/utils/geo';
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
  const { lines } = useGrid();

  const [tab, setTab] = useState<ToolsTab>('dispatch');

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

  const exportAny = async (kind: 'kml' | 'json' | 'patrol' | 'lines' | 'places' | 'earth') => {
    try {
      if (kind === 'kml') {
        const count = await exportAllDataAsKml();
        if (count === 0) Alert.alert('Nothing to Export', 'Import a line or save a place first.');
      } else if (kind === 'json') {
        await exportFullBackupJson();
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

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>POWERGRID Tools</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Offline O&M & TLMC field toolkit
          </Text>
        </View>
        <View style={[styles.freeBadge, { backgroundColor: colors.successSoft }]}>
          <Text style={[styles.freeBadgeText, { color: colors.success }]}>100% Free</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.subTabScroll}
        contentContainerStyle={styles.subTabRow}
      >
        {tabButton('dispatch', 'Tripping Dispatch', 'flash')}
        {tabButton('ptw', 'Safety PTW', 'shield-checkmark')}
        {tabButton('calc', 'Calculators & Ω', 'calculator')}
        {tabButton('export', 'Export Files', 'download')}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {tab === 'dispatch' && (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Emergency Tripping Dispatch Generator
            </Text>
            <Text style={[styles.cardSub, { color: colors.textMuted }]}>
              Creates a Control Room / WhatsApp dispatch with nearest tower links
            </Text>

            <Text style={[styles.label, { color: colors.textMuted }]}>LINE</Text>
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

            <Text style={[styles.label, { color: colors.textMuted }]}>FAULT TYPE</Text>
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

            <Text style={[styles.label, { color: colors.textMuted }]}>PHASE</Text>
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

            <Text style={[styles.label, { color: colors.textMuted }]}>
              TWFL DISTANCE (km) & REFERENCE END
            </Text>
            <View style={styles.rowGap}>
              <TextInput
                value={faultDistKm}
                onChangeText={setFaultDistKm}
                placeholder="e.g. 2.45"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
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

            <Text style={[styles.label, { color: colors.textMuted }]}>WEATHER</Text>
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
                  marginTop: 8,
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

            <TouchableOpacity
              onPress={() => handleGenerateTripDispatch(true)}
              style={[styles.ctaBtn, { backgroundColor: '#DC2626', marginTop: 12 }]}
            >
              <Ionicons name="logo-whatsapp" size={19} color="#FFFFFF" />
              <Text style={styles.ctaText}>Share Dispatch & Save Patrol Log</Text>
            </TouchableOpacity>
          </View>
        )}

        {tab === 'ptw' && (
          <>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <View>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    PTW / Line Clear Safety Checklist
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                    {ptwDoneCount} / {PTW_ITEMS.length} checked · Saved offline
                  </Text>
                </View>
                <TouchableOpacity onPress={resetPtw}>
                  <Text style={[styles.resetText, { color: colors.danger }]}>Reset</Text>
                </TouchableOpacity>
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
                    marginBottom: 10,
                  },
                ]}
              />

              {PTW_ITEMS.map((item, i) => {
                const checked = ptwChecks[i];
                return (
                  <TouchableOpacity
                    key={item}
                    onPress={() => togglePtw(i)}
                    style={[
                      styles.checkRow,
                      {
                        backgroundColor: checked ? colors.successSoft : colors.bg,
                        borderColor: checked ? colors.success : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={checked ? colors.success : colors.textMuted}
                    />
                    <Text style={[styles.checkText, { color: colors.text }]}>{item}</Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                onPress={sharePtwSummary}
                style={[styles.ctaBtn, { backgroundColor: colors.primary, marginTop: 10 }]}
              >
                <Ionicons name="share-outline" size={18} color={colors.primaryText} />
                <Text style={[styles.ctaText, { color: colors.primaryText }]}>
                  Share Checklist Summary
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
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Export Every File Type (Offline)
            </Text>
            <Text style={[styles.cardSub, { color: colors.textMuted }]}>
              Share cleanly as Google Earth KML, Excel CSV, or full JSON backup — zero cloud
              servers involved
            </Text>

            {[
              {
                key: 'kml' as const,
                title: 'Export All Lines & Places (.KML)',
                sub: 'Opens directly in Google Earth, QGIS, or another GridTrace phone',
                icon: 'globe-outline' as const,
                tint: '#059669',
              },
              {
                key: 'json' as const,
                title: 'Full Offline Backup (.JSON)',
                sub: 'All lines, towers, patrol logs, saved places & earth Ω readings',
                icon: 'archive-outline' as const,
                tint: '#7C3AED',
              },
              {
                key: 'patrol' as const,
                title: 'Export Patrol Logs (.CSV / Excel)',
                sub: 'All status tags, timestamps, coordinates & field remarks',
                icon: 'clipboard-outline' as const,
                tint: '#0284C7',
              },
              {
                key: 'lines' as const,
                title: 'Export Line Directory (.CSV / Excel)',
                sub: `${lines.length} imported lines with voltage, length & tower counts`,
                icon: 'git-branch-outline' as const,
                tint: '#2563EB',
              },
              {
                key: 'places' as const,
                title: 'Export My Places (.CSV / Excel)',
                sub: 'Saved approach roads, gates, material yards & fault spots',
                icon: 'bookmarks-outline' as const,
                tint: '#D97706',
              },
              {
                key: 'earth' as const,
                title: 'Export Earth Resistance Log (.CSV)',
                sub: `${earthReadings.length} saved tower footing resistance (Ω) readings`,
                icon: 'analytics-outline' as const,
                tint: '#DC2626',
              },
            ].map((item) => (
              <TouchableOpacity
                key={item.key}
                onPress={() => exportAny(item.key)}
                style={[
                  styles.exportRow,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <View style={[styles.expIcon, { backgroundColor: `${item.tint}22` }]}>
                  <Ionicons name={item.icon} size={21} color={item.tint} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.expTitle, { color: colors.text }]}>{item.title}</Text>
                  <Text style={[styles.expSub, { color: colors.textMuted }]}>{item.sub}</Text>
                </View>
                <Ionicons name="share-outline" size={19} color={item.tint} />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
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
    borderRadius: 14,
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
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  subTabText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 26,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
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
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 10,
    marginBottom: 6,
  },
  chipRow: {
    gap: 7,
    paddingBottom: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    maxWidth: 230,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rowGap: {
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  resetText: {
    fontSize: 13,
    fontWeight: '800',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    fontWeight: '600',
  },
  endPill: {
    height: 42,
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
    height: 48,
    borderRadius: 12,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 7,
  },
  checkText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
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
  exportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginTop: 8,
  },
  expIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  expSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
});
