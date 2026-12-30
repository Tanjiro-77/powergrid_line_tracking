import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';
import { TransmissionLine } from '@/src/types/grid';

const STORAGE_KEY = 'gridtrace_ptw_permits_v1';

export type PermitStatus = 'Active' | 'Surrendered' | 'Closed';

export type ShutdownType =
  | 'Emergency'
  | 'Planned O&M'
  | 'Tree Cutting'
  | 'Insulator Work'
  | 'Hotline';

export interface EarthingSetEntry {
  locNo: string;
  removed: boolean;
}

export interface ShiftPermit {
  id: string;
  ptwNumber: string;
  lineId: string | null;
  lineName: string;
  shutdownType: ShutdownType;
  crewNames: string;
  supervisor: string;
  notes: string;
  earthingSets?: EarthingSetEntry[];
  workmenCount?: number;
  isolatorVerified?: boolean;
  earthSwitchVerified?: boolean;
  status: PermitStatus;
  issuedAt: number;
  surrenderedAt: number | null;
  closedAt: number | null;
}

type StatusFilter = 'All' | PermitStatus;

const SHUTDOWN_TYPES: ShutdownType[] = [
  'Emergency',
  'Planned O&M',
  'Tree Cutting',
  'Insulator Work',
  'Hotline',
];

const STATUS_FILTERS: StatusFilter[] = ['All', 'Active', 'Surrendered', 'Closed'];

const SHUTDOWN_TYPE_META: Record<
  ShutdownType,
  { icon: keyof typeof Ionicons.glyphMap; color: string; bgLight: string; bgDark: string }
> = {
  Emergency: {
    icon: 'flash',
    color: '#FF3B30',
    bgLight: '#FEE2E2',
    bgDark: 'rgba(220, 38, 38, 0.22)',
  },
  'Planned O&M': {
    icon: 'calendar',
    color: '#007AFF',
    bgLight: '#E0F2FE',
    bgDark: 'rgba(2, 132, 199, 0.22)',
  },
  'Tree Cutting': {
    icon: 'leaf',
    color: '#FF9500',
    bgLight: '#FEF3C7',
    bgDark: 'rgba(217, 119, 6, 0.22)',
  },
  'Insulator Work': {
    icon: 'construct',
    color: '#AF52DE',
    bgLight: '#EDE9FE',
    bgDark: 'rgba(124, 58, 237, 0.24)',
  },
  Hotline: {
    icon: 'flame',
    color: '#EA580C',
    bgLight: '#FFEDD5',
    bgDark: 'rgba(234, 88, 12, 0.24)',
  },
};

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const day = String(d.getDate()).padStart(2, '0');
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const month = months[d.getMonth()] ?? '';
  let hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${day} ${month}, ${hours}:${mins} ${ampm}`;
}

function isValidPermit(item: unknown): item is ShiftPermit {
  if (!item || typeof item !== 'object') return false;
  const p = item as Record<string, unknown>;
  return (
    typeof p.id === 'string' &&
    typeof p.ptwNumber === 'string' &&
    typeof p.lineName === 'string' &&
    typeof p.status === 'string' &&
    (p.status === 'Active' || p.status === 'Surrendered' || p.status === 'Closed') &&
    typeof p.issuedAt === 'number'
  );
}

function parsePermits(raw: string | null): ShiftPermit[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidPermit)
      .sort((a, b) => b.issuedAt - a.issuedAt);
  } catch {
    return [];
  }
}

export interface ShiftPermitLogModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
}

export function ShiftPermitLogModal({
  visible,
  onClose,
  lines,
}: ShiftPermitLogModalProps) {
  const { colors } = useTheme();
  const isDark = colors.isDark;

  const [permits, setPermits] = useState<ShiftPermit[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');

  // Form fields
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [customLineName, setCustomLineName] = useState('');
  const [ptwNumber, setPtwNumber] = useState('');
  const [earthingInput, setEarthingInput] = useState('');
  const [workmenInput, setWorkmenInput] = useState('');
  const [isolatorVerified, setIsolatorVerified] = useState(false);
  const [earthSwitchVerified, setEarthSwitchVerified] = useState(false);
  const [shutdownType, setShutdownType] = useState<ShutdownType>('Planned O&M');
  const [crewNames, setCrewNames] = useState('');
  const [supervisor, setSupervisor] = useState('');
  const [notes, setNotes] = useState('');

  const loadPermits = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await getSetting(STORAGE_KEY);
      setPermits(parsePermits(raw));
    } catch {
      showGridToast('Could not load saved permits', 'warning');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      loadPermits();
    }
  }, [visible, loadPermits]);

  const persistPermits = useCallback(async (next: ShiftPermit[]): Promise<boolean> => {
    try {
      await setSetting(STORAGE_KEY, JSON.stringify(next));
      setPermits(next);
      return true;
    } catch {
      showGridToast('Could not save permit log', 'danger');
      return false;
    }
  }, []);

  const lineColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const line of lines) {
      map.set(line.id, line.color);
    }
    return map;
  }, [lines]);

  const stats = useMemo(() => {
    let active = 0;
    let surrendered = 0;
    let closed = 0;
    for (const p of permits) {
      if (p.status === 'Active') active++;
      else if (p.status === 'Surrendered') surrendered++;
      else closed++;
    }
    return { total: permits.length, active, surrendered, closed };
  }, [permits]);

  const filteredPermits = useMemo(() => {
    if (statusFilter === 'All') return permits;
    return permits.filter((p) => p.status === statusFilter);
  }, [permits, statusFilter]);

  const resetForm = () => {
    setSelectedLineId(null);
    setCustomLineName('');
    setPtwNumber('');
    setShutdownType('Planned O&M');
    setCrewNames('');
    setSupervisor('');
    setNotes('');
    setEarthingInput('');
    setWorkmenInput('');
    setIsolatorVerified(false);
    setEarthSwitchVerified(false);
  };

  const handleSelectLineChip = (line: TransmissionLine) => {
    if (selectedLineId === line.id) {
      setSelectedLineId(null);
      setCustomLineName('');
    } else {
      setSelectedLineId(line.id);
      setCustomLineName(line.name);
    }
  };

  const handleCustomLineChange = (value: string) => {
    setCustomLineName(value);
    if (selectedLineId) {
      const matched = lines.find((l) => l.id === selectedLineId);
      if (!matched || matched.name !== value) {
        setSelectedLineId(null);
      }
    }
  };

  const handleSavePermit = async () => {
    const cleanLine = customLineName.trim();
    const cleanPtw = ptwNumber.trim();
    const cleanCrew = crewNames.trim();
    const cleanSupervisor = supervisor.trim();
    const cleanNotes = notes.trim();

    if (!cleanLine) {
      showGridToast('Select a line or type a line name', 'warning');
      return;
    }
    if (!cleanPtw) {
      showGridToast('Enter the Permit / PTW Number', 'warning');
      return;
    }

    const parsedEarthingSets: EarthingSetEntry[] = earthingInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((locNo) => ({ locNo, removed: false }));
    const workmenCount = Number.parseInt(workmenInput.trim(), 10);

    setSaving(true);
    try {
      const newPermit: ShiftPermit = {
        id: `ptw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ptwNumber: cleanPtw,
        lineId: selectedLineId,
        lineName: cleanLine,
        shutdownType,
        crewNames: cleanCrew,
        supervisor: cleanSupervisor,
        notes: cleanNotes,
        earthingSets: parsedEarthingSets,
        workmenCount: Number.isFinite(workmenCount) && workmenCount > 0 ? workmenCount : undefined,
        isolatorVerified,
        earthSwitchVerified,
        status: 'Active',
        issuedAt: Date.now(),
        surrenderedAt: null,
        closedAt: null,
      };
      const next = [newPermit, ...permits];
      const ok = await persistPermits(next);
      if (ok) {
        resetForm();
        setFormOpen(false);
        setStatusFilter('All');
        showGridToast(`Permit ${cleanPtw} saved`, 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEarthingSet = async (permitId: string, idx: number) => {
    const next = permits.map((item) => {
      if (item.id !== permitId || !item.earthingSets) return item;
      const updated = item.earthingSets.map((es, i) =>
        i === idx ? { ...es, removed: !es.removed } : es
      );
      return { ...item, earthingSets: updated };
    });
    await persistPermits(next);
  };

  const handleAdvanceStatus = async (permit: ShiftPermit) => {
    if (permit.status === 'Closed') return;

    const now = Date.now();
    const nextStatus: PermitStatus =
      permit.status === 'Active' ? 'Surrendered' : 'Closed';

    // HARD SAFETY INTERLOCK: block surrender while any discharge/earthing set is still ON LINE
    if (nextStatus === 'Surrendered') {
      const pendingRods = (permit.earthingSets || []).filter((e) => !e.removed);
      if (pendingRods.length > 0) {
        Alert.alert(
          '⚠ Earthing Set Still On Line',
          `Cannot surrender ${permit.ptwNumber}.\n\nPlease verify removal and tick off:\n• ${pendingRods.map((r) => r.locNo).join('\n• ')}\n\nNever charge a line with discharge/earthing rods connected.`,
          [{ text: 'OK' }]
        );
        return;
      }
      if (!permit.isolatorVerified || !permit.earthSwitchVerified) {
        const proceed = await new Promise<boolean>((resolve) => {
          Alert.alert(
            'Safety Check Reminder',
            `Isolator or Earth Switch check wasn't ticked when issuing ${permit.ptwNumber}. Confirm all line-side checks & workmen (${permit.workmenCount ?? '?'}) are clear before surrender?`,
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Confirm Clear', onPress: () => resolve(true) },
            ],
            { cancelable: true, onDismiss: () => resolve(false) }
          );
        });
        if (!proceed) return;
      }
    }

    const next = permits.map((item) => {
      if (item.id !== permit.id) return item;
      if (nextStatus === 'Surrendered') {
        return { ...item, status: 'Surrendered' as const, surrenderedAt: now };
      }
      return {
        ...item,
        status: 'Closed' as const,
        surrenderedAt: item.surrenderedAt ?? now,
        closedAt: now,
      };
    });

    const ok = await persistPermits(next);
    if (ok) {
      showGridToast(
        nextStatus === 'Surrendered'
          ? `${permit.ptwNumber} marked Surrendered`
          : `${permit.ptwNumber} marked Closed`,
        nextStatus === 'Closed' ? 'success' : 'info'
      );
    }
  };

  const handleSharePermit = async (permit: ShiftPermit) => {
    const statusIcon =
      permit.status === 'Active'
        ? '🔴 ACTIVE'
        : permit.status === 'Surrendered'
        ? '🟡 SURRENDERED'
        : '🟢 CLOSED';

    const messageLines = [
      '*POWERGRID — PTW / Shutdown Permit*',
      `Status: ${statusIcon}`,
      `PTW No: ${permit.ptwNumber}`,
      `Line: ${permit.lineName}`,
      `Work Type: ${permit.shutdownType}`,
      permit.notes ? `Location / Notes: ${permit.notes}` : '',
      permit.crewNames ? `Crew / Gang: ${permit.crewNames}` : '',
      permit.workmenCount ? `Workmen Count: ${permit.workmenCount}` : '',
      permit.earthingSets && permit.earthingSets.length > 0
        ? `Earthing Sets: ${permit.earthingSets.map((e) => `${e.locNo} (${e.removed ? 'Removed' : 'ON LINE'})`).join(', ')}`
        : '',
      `Safety Checks: Isolator ${permit.isolatorVerified ? '✓' : '—'} | Earth Sw ${permit.earthSwitchVerified ? '✓' : '—'}`,
      permit.supervisor ? `Issued By / Supervisor: ${permit.supervisor}` : '',
      `Issued: ${formatDateTime(permit.issuedAt)}`,
      permit.surrenderedAt ? `Surrendered: ${formatDateTime(permit.surrenderedAt)}` : '',
      permit.closedAt ? `Closed: ${formatDateTime(permit.closedAt)}` : '',
      '',
      'Sent via GridTrace Control Room Log',
    ].filter((line, idx, arr) => {
      if (line !== '') return true;
      return idx < arr.length - 1 && arr[idx + 1] !== '';
    });

    try {
      await Share.share({ message: messageLines.join('\n') });
    } catch {
      showGridToast('Unable to open share menu', 'warning');
    }
  };

  const handleDeletePermit = (permit: ShiftPermit) => {
    Alert.alert(
      'Delete Permit?',
      `Remove PTW "${permit.ptwNumber}" for ${permit.lineName}? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const next = permits.filter((item) => item.id !== permit.id);
            const ok = await persistPermits(next);
            if (ok) {
              showGridToast(`Permit ${permit.ptwNumber} deleted`, 'info');
            }
          },
        },
      ]
    );
  };

  const getStatusStyle = (status: PermitStatus) => {
    if (status === 'Active') {
      return {
        color: isDark ? '#F87171' : '#FF3B30',
        bg: isDark ? 'rgba(220, 38, 38, 0.22)' : '#FEE2E2',
        border: isDark ? 'rgba(248, 113, 113, 0.4)' : '#FECACA',
        icon: 'alert-circle' as keyof typeof Ionicons.glyphMap,
      };
    }
    if (status === 'Surrendered') {
      return {
        color: isDark ? '#FBBF24' : '#B45309',
        bg: isDark ? 'rgba(217, 119, 6, 0.22)' : '#FEF3C7',
        border: isDark ? 'rgba(251, 191, 36, 0.4)' : '#FDE68A',
        icon: 'time' as keyof typeof Ionicons.glyphMap,
      };
    }
    return {
      color: isDark ? '#34D399' : '#34C759',
      bg: isDark ? 'rgba(5, 150, 105, 0.22)' : '#D1FAE5',
      border: isDark ? 'rgba(52, 211, 153, 0.4)' : '#A7F3D0',
      icon: 'checkmark-circle' as keyof typeof Ionicons.glyphMap,
    };
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
      >
        <TouchableOpacity style={styles.dismissArea} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <GlassGrabber />

          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <BrandLogo size={34} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Shift & PTW Permit Log
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Offline shutdown permits for line crews & control room
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.bg }]}
              accessibilityLabel="Close permit log"
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* Live KPI Strip */}
            <View style={styles.kpiRow}>
              <View
                style={[
                  styles.kpiCard,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.kpiValue, { color: colors.text }]}>
                  {stats.total}
                </Text>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Total</Text>
              </View>

              <View
                style={[
                  styles.kpiCard,
                  {
                    backgroundColor: isDark ? 'rgba(220, 38, 38, 0.14)' : '#FEF2F2',
                    borderColor: isDark ? 'rgba(248, 113, 113, 0.35)' : '#FECACA',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.kpiValue,
                    { color: isDark ? '#F87171' : '#FF3B30' },
                  ]}
                >
                  {stats.active}
                </Text>
                <Text
                  style={[
                    styles.kpiLabel,
                    { color: isDark ? '#FCA5A5' : '#B91C1C' },
                  ]}
                >
                  Active
                </Text>
                {stats.surrendered > 0 && (
                  <Text
                    style={[
                      styles.kpiSubLabel,
                      { color: isDark ? '#FBBF24' : '#B45309' },
                    ]}
                  >
                    {stats.surrendered} surrendered
                  </Text>
                )}
              </View>

              <View
                style={[
                  styles.kpiCard,
                  {
                    backgroundColor: isDark ? 'rgba(5, 150, 105, 0.14)' : '#ECFDF5',
                    borderColor: isDark ? 'rgba(52, 211, 153, 0.35)' : '#A7F3D0',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.kpiValue,
                    { color: isDark ? '#34D399' : '#34C759' },
                  ]}
                >
                  {stats.closed}
                </Text>
                <Text
                  style={[
                    styles.kpiLabel,
                    { color: isDark ? '#6EE7B7' : '#047857' },
                  ]}
                >
                  Closed
                </Text>
              </View>
            </View>

            {/* Collapsible "+ New Permit" Toggle Card */}
            <View
              style={[
                styles.formCard,
                {
                  backgroundColor: colors.bg,
                  borderColor: formOpen ? colors.primary : colors.border,
                },
              ]}
            >
              <TouchableOpacity
                onPress={() => setFormOpen((prev) => !prev)}
                activeOpacity={0.8}
                style={styles.formToggleHeader}
              >
                <View
                  style={[
                    styles.formToggleIcon,
                    {
                      backgroundColor: formOpen
                        ? colors.primary
                        : isDark
                        ? 'rgba(56, 189, 248, 0.16)'
                        : '#E0F2FE',
                    },
                  ]}
                >
                  <Ionicons
                    name={formOpen ? 'remove' : 'add'}
                    size={18}
                    color={formOpen ? colors.primaryText : colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.formToggleTitle, { color: colors.text }]}>
                    {formOpen ? 'New Shutdown Permit' : '+ New Permit'}
                  </Text>
                  <Text style={[styles.formToggleHint, { color: colors.textMuted }]}>
                    {formOpen
                      ? 'Fill details below and tap Save Permit'
                      : 'Tap to issue and log a new PTW / shutdown permit'}
                  </Text>
                </View>
                <Ionicons
                  name={formOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textMuted}
                />
              </TouchableOpacity>

              {formOpen && (
                <View style={[styles.formBody, { borderTopColor: colors.border }]}>
                  {/* Line Picker Chips */}
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Transmission Line *
                  </Text>
                  {lines.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipScroll}
                    >
                      {lines.map((line) => {
                        const selected = selectedLineId === line.id;
                        return (
                          <TouchableOpacity
                            key={line.id}
                            onPress={() => handleSelectLineChip(line)}
                            activeOpacity={0.8}
                            style={[
                              styles.lineChip,
                              {
                                backgroundColor: selected
                                  ? colors.primary
                                  : colors.surface,
                                borderColor: selected ? colors.primary : colors.border,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.lineDot,
                                { backgroundColor: selected ? '#FFFFFF' : line.color },
                              ]}
                            />
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.lineChipText,
                                {
                                  color: selected
                                    ? colors.primaryText
                                    : colors.text,
                                },
                              ]}
                            >
                              {line.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                  <TextInput
                    value={customLineName}
                    onChangeText={handleCustomLineChange}
                    placeholder="Or type line name (e.g. 400kV Meerut–Muzaffarnagar)"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />

                  {/* PTW Number */}
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Permit / PTW Number *
                  </Text>
                  <TextInput
                    value={ptwNumber}
                    onChangeText={setPtwNumber}
                    placeholder="e.g. PTW-2026-041"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />

                  {/* Shutdown Type Pills */}
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Shutdown Type
                  </Text>
                  <View style={styles.pillWrap}>
                    {SHUTDOWN_TYPES.map((type) => {
                      const active = shutdownType === type;
                      const meta = SHUTDOWN_TYPE_META[type];
                      return (
                        <TouchableOpacity
                          key={type}
                          onPress={() => setShutdownType(type)}
                          activeOpacity={0.8}
                          style={[
                            styles.typePill,
                            {
                              backgroundColor: active
                                ? meta.color
                                : isDark
                                ? meta.bgDark
                                : meta.bgLight,
                              borderColor: active ? meta.color : 'transparent',
                            },
                          ]}
                        >
                          <Ionicons
                            name={meta.icon}
                            size={13}
                            color={active ? '#FFFFFF' : meta.color}
                          />
                          <Text
                            style={[
                              styles.typePillText,
                              { color: active ? '#FFFFFF' : meta.color },
                            ]}
                          >
                            {type}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Crew & Supervisor */}
                  <View style={styles.twoCol}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                        Crew / Gang Names
                      </Text>
                      <TextInput
                        value={crewNames}
                        onChangeText={setCrewNames}
                        placeholder="e.g. Rajesh, Amit"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                        Supervisor / Issued By
                      </Text>
                      <TextInput
                        value={supervisor}
                        onChangeText={setSupervisor}
                        placeholder="e.g. JE / Shift In-Charge"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                    </View>
                  </View>

                  {/* Earthing / Discharge Sets & Headcount (Safety Interlock) */}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 2 }}>
                      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                        Earthing / Discharge Rods (comma-sep)
                      </Text>
                      <TextInput
                        value={earthingInput}
                        onChangeText={setEarthingInput}
                        placeholder="e.g. Loc 12, Loc 15"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                        Workmen
                      </Text>
                      <TextInput
                        value={workmenInput}
                        onChangeText={setWorkmenInput}
                        keyboardType="number-pad"
                        placeholder="e.g. 6"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.input,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 4 }}>
                    <TouchableOpacity
                      onPress={() => setIsolatorVerified((v) => !v)}
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: isolatorVerified ? '#34C759' : colors.border,
                        backgroundColor: isolatorVerified ? 'rgba(52,199,89,0.14)' : colors.surface,
                      }}
                    >
                      <Ionicons
                        name={isolatorVerified ? 'checkbox' : 'square-outline'}
                        size={16}
                        color={isolatorVerified ? '#34C759' : colors.textMuted}
                      />
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.text }}>
                        Isolator Open
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setEarthSwitchVerified((v) => !v)}
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: earthSwitchVerified ? '#34C759' : colors.border,
                        backgroundColor: earthSwitchVerified ? 'rgba(52,199,89,0.14)' : colors.surface,
                      }}
                    >
                      <Ionicons
                        name={earthSwitchVerified ? 'checkbox' : 'square-outline'}
                        size={16}
                        color={earthSwitchVerified ? '#34C759' : colors.textMuted}
                      />
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.text }}>
                        Earth Sw Verified
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Work Location / Notes */}
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Work Location / Notes
                  </Text>
                  <TextInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="e.g. Loc 14–16, earth switch closed, jumper check"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    numberOfLines={2}
                    style={[
                      styles.input,
                      styles.notesInput,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />

                  {/* Form Actions */}
                  <View style={styles.formActionRow}>
                    <TouchableOpacity
                      onPress={() => {
                        resetForm();
                        setFormOpen(false);
                      }}
                      style={[
                        styles.cancelBtn,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                        Cancel
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleSavePermit}
                      disabled={saving}
                      activeOpacity={0.85}
                      style={[
                        styles.saveBtn,
                        { backgroundColor: '#34C759', opacity: saving ? 0.7 : 1 },
                      ]}
                    >
                      {saving ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
                          <Text style={styles.saveBtnText}>Save Permit</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* Status Filter Pills */}
            <View style={styles.filterSection}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Permit Log
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {STATUS_FILTERS.map((filter) => {
                  const selected = statusFilter === filter;
                  const count =
                    filter === 'All'
                      ? stats.total
                      : filter === 'Active'
                      ? stats.active
                      : filter === 'Surrendered'
                      ? stats.surrendered
                      : stats.closed;
                  return (
                    <TouchableOpacity
                      key={filter}
                      onPress={() => setStatusFilter(filter)}
                      activeOpacity={0.8}
                      style={[
                        styles.filterPill,
                        {
                          backgroundColor: selected ? colors.primary : colors.bg,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterPillText,
                          {
                            color: selected ? colors.primaryText : colors.textSecondary,
                          },
                        ]}
                      >
                        {filter} ({count})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Permit Cards */}
            {loading ? (
              <View style={styles.emptyBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                  Loading permits...
                </Text>
              </View>
            ) : filteredPermits.length === 0 ? (
              <View
                style={[
                  styles.emptyBox,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <Ionicons
                  name="clipboard-outline"
                  size={34}
                  color={colors.textMuted}
                />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {statusFilter === 'All'
                    ? 'No permits logged yet'
                    : `No ${statusFilter.toLowerCase()} permits`}
                </Text>
                <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                  {statusFilter === 'All'
                    ? 'Tap "+ New Permit" above to record your first shutdown PTW.'
                    : 'Switch filter to All or add a new permit.'}
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {filteredPermits.map((permit) => {
                  const st = getStatusStyle(permit.status);
                  const typeMeta = SHUTDOWN_TYPE_META[permit.shutdownType] ?? SHUTDOWN_TYPE_META['Planned O&M'];
                  const lineColor =
                    (permit.lineId ? lineColorMap.get(permit.lineId) : undefined) ??
                    colors.primary;

                  return (
                    <View
                      key={permit.id}
                      style={[
                        styles.permitCard,
                        {
                          backgroundColor: colors.bg,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      {/* Card Top Row */}
                      <View style={styles.permitTopRow}>
                        <View style={styles.ptwBadgeRow}>
                          <Text style={[styles.ptwNumber, { color: colors.text }]}>
                            {permit.ptwNumber}
                          </Text>
                          <View
                            style={[
                              styles.typeChip,
                              {
                                backgroundColor: isDark
                                  ? typeMeta.bgDark
                                  : typeMeta.bgLight,
                              },
                            ]}
                          >
                            <Ionicons
                              name={typeMeta.icon}
                              size={11}
                              color={typeMeta.color}
                            />
                            <Text
                              style={[styles.typeChipText, { color: typeMeta.color }]}
                            >
                              {permit.shutdownType}
                            </Text>
                          </View>
                        </View>

                        <View
                          style={[
                            styles.statusBadge,
                            {
                              backgroundColor: st.bg,
                              borderColor: st.border,
                            },
                          ]}
                        >
                          <Ionicons name={st.icon} size={12} color={st.color} />
                          <Text style={[styles.statusBadgeText, { color: st.color }]}>
                            {permit.status}
                          </Text>
                        </View>
                      </View>

                      {/* Line Name */}
                      <View style={styles.lineRow}>
                        <View
                          style={[styles.lineDot, { backgroundColor: lineColor }]}
                        />
                        <Text
                          style={[styles.permitLineName, { color: colors.text }]}
                          numberOfLines={2}
                        >
                          {permit.lineName}
                        </Text>
                      </View>

                      {/* Details */}
                      {(permit.notes || permit.crewNames || permit.supervisor) && (
                        <View
                          style={[
                            styles.detailsBox,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          {permit.notes ? (
                            <View style={styles.detailRow}>
                              <Ionicons
                                name="location-outline"
                                size={14}
                                color={colors.textMuted}
                              />
                              <Text
                                style={[
                                  styles.detailText,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                {permit.notes}
                              </Text>
                            </View>
                          ) : null}
                          {permit.crewNames ? (
                            <View style={styles.detailRow}>
                              <Ionicons
                                name="people-outline"
                                size={14}
                                color={colors.textMuted}
                              />
                              <Text
                                style={[
                                  styles.detailText,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                Crew: {permit.crewNames}
                              </Text>
                            </View>
                          ) : null}
                          {permit.supervisor ? (
                            <View style={styles.detailRow}>
                              <Ionicons
                                name="person-outline"
                                size={14}
                                color={colors.textMuted}
                              />
                              <Text
                                style={[
                                  styles.detailText,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                Issued by: {permit.supervisor}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      )}

                      {/* Earthing-Chain Interactive Verification */}
                      {permit.earthingSets && permit.earthingSets.length > 0 && (
                        <View
                          style={{
                            marginTop: 6,
                            padding: 9,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: permit.earthingSets.every((e) => e.removed)
                              ? '#34C759'
                              : '#FF3B30',
                            backgroundColor: permit.earthingSets.every((e) => e.removed)
                              ? 'rgba(52,199,89,0.10)'
                              : 'rgba(255,59,48,0.10)',
                            gap: 5,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: permit.earthingSets.every((e) => e.removed)
                                ? '#34C759'
                                : '#FF3B30',
                            }}
                          >
                            EARTHING RODS (
                            {permit.earthingSets.filter((e) => e.removed).length}/
                            {permit.earthingSets.length} REMOVED)
                            {permit.workmenCount ? ` · ${permit.workmenCount} Workmen` : ''}
                          </Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            {permit.earthingSets.map((es, idx) => (
                              <TouchableOpacity
                                key={`${permit.id}_es_${idx}`}
                                disabled={permit.status === 'Closed'}
                                onPress={() => handleToggleEarthingSet(permit.id, idx)}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 4,
                                  paddingHorizontal: 8,
                                  paddingVertical: 4,
                                  borderRadius: 8,
                                  borderWidth: 1,
                                  borderColor: es.removed ? '#34C759' : '#FF3B30',
                                  backgroundColor: colors.surface,
                                }}
                              >
                                <Ionicons
                                  name={es.removed ? 'checkmark-circle' : 'alert-circle'}
                                  size={13}
                                  color={es.removed ? '#34C759' : '#FF3B30'}
                                />
                                <Text
                                  style={{
                                    fontSize: 11,
                                    fontWeight: '700',
                                    color: colors.text,
                                  }}
                                >
                                  {es.locNo}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      )}

                      {/* Timestamps */}
                      <View style={styles.timeRow}>
                        <Text style={[styles.timeText, { color: colors.textMuted }]}>
                          Issued: {formatDateTime(permit.issuedAt)}
                        </Text>
                        {permit.surrenderedAt && (
                          <Text style={[styles.timeText, { color: colors.textMuted }]}>
                            Surrendered: {formatDateTime(permit.surrenderedAt)}
                          </Text>
                        )}
                        {permit.closedAt && (
                          <Text style={[styles.timeText, { color: colors.success }]}>
                            Closed: {formatDateTime(permit.closedAt)}
                          </Text>
                        )}
                      </View>

                      {/* Actions */}
                      <View style={styles.cardActions}>
                        {permit.status === 'Active' ? (
                          <TouchableOpacity
                            onPress={() => handleAdvanceStatus(permit)}
                            activeOpacity={0.85}
                            style={[
                              styles.advanceBtn,
                              { backgroundColor: '#FF9500' },
                            ]}
                          >
                            <Ionicons
                              name="arrow-forward-circle"
                              size={16}
                              color="#FFFFFF"
                            />
                            <Text style={styles.advanceBtnText}>
                              Mark Surrendered
                            </Text>
                          </TouchableOpacity>
                        ) : permit.status === 'Surrendered' ? (
                          <TouchableOpacity
                            onPress={() => handleAdvanceStatus(permit)}
                            activeOpacity={0.85}
                            style={[
                              styles.advanceBtn,
                              { backgroundColor: '#34C759' },
                            ]}
                          >
                            <Ionicons
                              name="checkmark-done-circle"
                              size={16}
                              color="#FFFFFF"
                            />
                            <Text style={styles.advanceBtnText}>Mark Closed</Text>
                          </TouchableOpacity>
                        ) : (
                          <View
                            style={[
                              styles.closedPill,
                              {
                                backgroundColor: isDark
                                  ? 'rgba(5, 150, 105, 0.16)'
                                  : '#ECFDF5',
                                borderColor: isDark
                                  ? 'rgba(52, 211, 153, 0.3)'
                                  : '#A7F3D0',
                              },
                            ]}
                          >
                            <Ionicons
                              name="checkmark-circle"
                              size={15}
                              color={colors.success}
                            />
                            <Text
                              style={[
                                styles.closedPillText,
                                { color: colors.success },
                              ]}
                            >
                              Permit Closed
                            </Text>
                          </View>
                        )}

                        <TouchableOpacity
                          onPress={() => handleSharePermit(permit)}
                          activeOpacity={0.8}
                          style={[
                            styles.iconBtn,
                            {
                              backgroundColor: isDark
                                ? 'rgba(16, 185, 129, 0.18)'
                                : '#D1FAE5',
                              borderColor: isDark
                                ? 'rgba(52, 211, 153, 0.35)'
                                : '#A7F3D0',
                            },
                          ]}
                          accessibilityLabel="Share permit on WhatsApp"
                        >
                          <Ionicons
                            name="logo-whatsapp"
                            size={17}
                            color={isDark ? '#34D399' : '#34C759'}
                          />
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => handleDeletePermit(permit)}
                          activeOpacity={0.8}
                          style={[
                            styles.iconBtn,
                            {
                              backgroundColor: colors.dangerSoft,
                              borderColor: isDark
                                ? 'rgba(248, 113, 113, 0.35)'
                                : '#FECACA',
                            },
                          ]}
                          accessibilityLabel="Delete permit"
                        >
                          <Ionicons
                            name="trash-outline"
                            size={17}
                            color={colors.danger}
                          />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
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
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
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
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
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
  body: {
    padding: 16,
    gap: 14,
    paddingBottom: 28,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 26,
  },
  kpiLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  kpiSubLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  formCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  formToggleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
  },
  formToggleIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formToggleTitle: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  formToggleHint: {
    fontSize: 11.5,
    marginTop: 1,
  },
  formBody: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: 1,
    gap: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  chipScroll: {
    gap: 7,
    paddingVertical: 2,
  },
  lineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 210,
  },
  lineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  lineChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  notesInput: {
    minHeight: 54,
    textAlignVertical: 'top',
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  typePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 9,
  },
  formActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 2,
    flexDirection: 'row',
    gap: 7,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  filterSection: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  filterRow: {
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyBox: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingVertical: 30,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  list: {
    gap: 11,
  },
  permitCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 13,
    gap: 9,
  },
  permitTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  ptwBadgeRow: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
  },
  ptwNumber: {
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: -0.1,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  typeChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  permitLineName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  detailsBox: {
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  detailText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 2,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  advanceBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  advanceBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  closedPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  closedPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
