import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber, GlassSegmentedControl, IosIconTile } from '@/src/components/AppleGlass';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';
import { TransmissionLine } from '@/src/types/grid';

const THERMAL_KEY = 'gridtrace_thermal_logs_v1';

interface ThermalLog {
  id: string;
  lineName: string;
  locNo: string;
  component: string;
  measuredC: number;
  ambientC: number;
  deltaC: number;
  createdAt: number;
}

const COMPONENTS = ['Clamp', 'Jumper', 'Dead-End', 'PG Clamp', 'Isolator', 'Mid-Span Joint'];

const PRE_MONSOON_ITEMS = [
  'Tower foundation muffing cracks / spalling checked',
  'Revetment / retaining wall stability intact',
  'Soil erosion / water-logging around stubs inspected',
  'Earthing strip & nut-bolt continuity verified',
  'Bamboo / tree / vegetation clearance checked',
  'Drainage path clear at hillside/riverbank towers',
];

const FOG_WINTER_ITEMS = [
  'Pollution / brick-kiln / highway dust spans flagged',
  'Porcelain vs polymer insulator condition checked',
  'Disc crack, chipping, or tracking marks inspected',
  'Bird guards / anti-perching devices intact',
  'Jumpers & arcing horns spacing verified',
  'Previous fog-tripping spans marked for thermo-scan',
];

interface ThermalAndSeasonalModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
}

export function ThermalAndSeasonalModal({
  visible,
  onClose,
  lines,
}: ThermalAndSeasonalModalProps) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<'ir' | 'monsoon' | 'fog'>('ir');
  const [logs, setLogs] = useState<ThermalLog[]>([]);
  const [lineName, setLineName] = useState(lines[0]?.name || '');
  const [locNo, setLocNo] = useState('');
  const [component, setComponent] = useState(COMPONENTS[0]);
  const [measured, setMeasured] = useState('');
  const [ambient, setAmbient] = useState('32');

  const [monsoonChecks, setMonsoonChecks] = useState<boolean[]>(() => PRE_MONSOON_ITEMS.map(() => false));
  const [fogChecks, setFogChecks] = useState<boolean[]>(() => FOG_WINTER_ITEMS.map(() => false));

  useEffect(() => {
    if (!visible) return;
    if (!lineName && lines[0]?.name) setLineName(lines[0].name);
    getSetting(THERMAL_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setLogs(parsed);
      })
      .catch(() => {});
  }, [visible, lines, lineName]);

  const handleAddThermal = async () => {
    const m = Number.parseFloat(measured);
    const a = Number.parseFloat(ambient);
    if (!locNo.trim() || !Number.isFinite(m) || !Number.isFinite(a)) {
      Alert.alert('Missing Values', 'Enter Loc No, measured °C, and ambient °C.');
      return;
    }
    const entry: ThermalLog = {
      id: `ir_${Date.now()}`,
      lineName: lineName.trim() || 'EHV Line',
      locNo: locNo.trim(),
      component,
      measuredC: m,
      ambientC: a,
      deltaC: Math.max(0, m - a),
      createdAt: Date.now(),
    };
    const next = [entry, ...logs];
    setLogs(next);
    await setSetting(THERMAL_KEY, JSON.stringify(next));
    setLocNo('');
    setMeasured('');
    showGridToast(`Saved IR reading ΔT ${entry.deltaC.toFixed(1)}°C`, 'success');
  };

  const getBand = (delta: number) => {
    if (delta >= 25) return { label: 'URGENT', color: '#FF3B30' };
    if (delta >= 10) return { label: 'MONITOR', color: '#FF9500' };
    return { label: 'NORMAL', color: '#34C759' };
  };

  const renderChecklist = (
    title: string,
    items: string[],
    checks: boolean[],
    setChecks: (v: boolean[]) => void
  ) => {
    const done = checks.filter(Boolean).length;
    return (
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.textMuted }}>
          {title} ({done}/{items.length})
        </Text>
        {items.map((label, idx) => (
          <TouchableOpacity
            key={label}
            onPress={() => setChecks(checks.map((c, i) => (i === idx ? !c : c)))}
            style={[
              styles.checkRow,
              {
                backgroundColor: colors.surface,
                borderColor: checks[idx] ? '#34C759' : colors.border,
              },
            ]}
          >
            <Ionicons
              name={checks[idx] ? 'checkbox' : 'square-outline'}
              size={20}
              color={checks[idx] ? '#34C759' : colors.textMuted}
            />
            <Text style={{ flex: 1, fontSize: 13, color: colors.text, fontWeight: '600' }}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          onPress={() => {
            const msg = [
              `*POWERGRID — ${title}*`,
              `Line: ${lineName || 'EHV Line'}`,
              `Completed: ${done}/${items.length}`,
              '',
              ...items.map((lbl, i) => `${checks[i] ? '✅' : '⬜'} ${lbl}`),
            ].join('\n');
            Share.share({ message: msg });
          }}
          style={[styles.cta, { backgroundColor: '#25D366' }]}
        >
          <Ionicons name="logo-whatsapp" size={18} color="#FFF" />
          <Text style={styles.ctaText}>Share Checklist</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bg,
              borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
            },
          ]}
        >
          <GlassGrabber />
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <IosIconTile icon="thermometer" bg="#FF9500" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Thermo-Vision & Seasonal
              </Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                IR hotspot ΔT log · Pre-Monsoon · Fog checks
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closePill, { backgroundColor: colors.surfaceAlt }]}
            >
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.text }}>Done</Text>
            </TouchableOpacity>
          </View>

          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            <GlassSegmentedControl
              value={tab}
              onChange={(v) => setTab(v as 'ir' | 'monsoon' | 'fog')}
              options={[
                { key: 'ir', label: 'IR Hotspot' },
                { key: 'monsoon', label: 'Monsoon' },
                { key: 'fog', label: 'Winter/Fog' },
              ]}
              style={{ marginHorizontal: 0 }}
            />
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {tab === 'ir' && (
              <>
                <TextInput
                  value={lineName}
                  onChangeText={setLineName}
                  placeholder="Line name"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={locNo}
                    onChangeText={setLocNo}
                    placeholder="Loc No"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                  />
                  <TextInput
                    value={measured}
                    onChangeText={setMeasured}
                    keyboardType="decimal-pad"
                    placeholder="Spot °C"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                  />
                  <TextInput
                    value={ambient}
                    onChangeText={setAmbient}
                    keyboardType="decimal-pad"
                    placeholder="Amb °C"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                  />
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {COMPONENTS.map((c) => {
                    const active = c === component;
                    return (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setComponent(c)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? '#FF9500' : colors.surface,
                            borderColor: active ? '#FF9500' : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? '#FFF' : colors.text }}>
                          {c}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity onPress={handleAddThermal} style={[styles.cta, { backgroundColor: '#FF9500' }]}>
                  <Ionicons name="add-circle-outline" size={18} color="#FFF" />
                  <Text style={styles.ctaText}>Log IR Reading</Text>
                </TouchableOpacity>

                {logs.map((item) => {
                  const band = getBand(item.deltaC);
                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.logCard,
                        { backgroundColor: colors.surface, borderColor: band.color },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text }}>
                          Loc {item.locNo} · {item.component}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '900', color: band.color }}>
                          ΔT {item.deltaC.toFixed(1)}°C ({band.label})
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                        {item.lineName} · Spot {item.measuredC}°C / Amb {item.ambientC}°C · {new Date(item.createdAt).toLocaleDateString()}
                      </Text>
                      <TouchableOpacity
                        onPress={async () => {
                          const next = logs.filter((l) => l.id !== item.id);
                          setLogs(next);
                          await setSetting(THERMAL_KEY, JSON.stringify(next));
                        }}
                        style={{ alignSelf: 'flex-end' }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.danger }}>
                          Delete
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </>
            )}

            {tab === 'monsoon' &&
              renderChecklist('Pre-Monsoon Patrol Checklist', PRE_MONSOON_ITEMS, monsoonChecks, setMonsoonChecks)}
            {tab === 'fog' &&
              renderChecklist('Winter / Fog Patrol Checklist', FOG_WINTER_ITEMS, fogChecks, setFogChecks)}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 17, fontWeight: '800' },
  sub: { fontSize: 12, fontWeight: '600' },
  closePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  body: { padding: 16, gap: 10, paddingBottom: 28 },
  input: { height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 13.5, fontWeight: '600' },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  cta: { height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  ctaText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 12, borderWidth: 1 },
  logCard: { padding: 11, borderRadius: 12, borderWidth: 1, gap: 3 },
});
