import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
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
import {
  addFaultEvent,
  deleteFaultEvent,
  getFaultEvents,
  getFaultHotspots,
  getTowersForLine,
} from '@/src/db/database';
import {
  FaultEvent,
  FaultHotspot,
  FaultType,
  TransmissionLine,
  WeatherTag,
} from '@/src/types/grid';
import { computeTwoEndMismatchKm, estimateFaultLocation } from '@/src/utils/geo';

interface FaultEventsModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
  onLocateCoord?: (lat: number, lng: number, label: string) => void;
}

const FAULT_TYPES: FaultType[] = ['L-G', 'L-L', 'L-L-G', '3-Phase', 'Transient', 'Auto-Reclose'];
const WEATHERS: WeatherTag[] = ['Clear', 'Rain', 'Fog', 'Storm/Lightning', 'High Wind'];

export function FaultEventsModal({
  visible,
  onClose,
  lines,
  onLocateCoord,
}: FaultEventsModalProps) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<'log' | 'history'>('log');
  const [selectedLineId, setSelectedLineId] = useState(lines[0]?.id || '');
  const [endAInput, setEndAInput] = useState('');
  const [endBInput, setEndBInput] = useState('');
  const [faultType, setFaultType] = useState<FaultType>('L-G');
  const [weather, setWeather] = useState<WeatherTag>('Clear');
  const [restoreMin, setRestoreMin] = useState('');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);

  const [events, setEvents] = useState<FaultEvent[]>([]);
  const [hotspots, setHotspots] = useState<FaultHotspot[]>([]);

  const activeLine = useMemo(
    () => lines.find((l) => l.id === selectedLineId) || lines[0] || null,
    [lines, selectedLineId]
  );

  const refreshHistory = useCallback(async () => {
    const [ev, hs] = await Promise.all([getFaultEvents(), getFaultHotspots(2)]);
    setEvents(ev);
    setHotspots(hs);
  }, []);

  useEffect(() => {
    if (visible) {
      if (!selectedLineId && lines[0]?.id) setSelectedLineId(lines[0].id);
      refreshHistory().catch(() => {});
    }
  }, [visible, lines, selectedLineId, refreshHistory]);

  const endAKm = endAInput.trim() ? Number.parseFloat(endAInput) : null;
  const endBKm = endBInput.trim() ? Number.parseFloat(endBInput) : null;
  const mismatchKm = activeLine
    ? computeTwoEndMismatchKm(endAKm, endBKm, activeLine.totalLengthKm)
    : null;

  const handleSave = async () => {
    if (!activeLine) {
      Alert.alert('Select Line', 'Import a transmission line first.');
      return;
    }
    if (
      (endAKm === null || !Number.isFinite(endAKm)) &&
      (endBKm === null || !Number.isFinite(endBKm))
    ) {
      Alert.alert('Relay Distance Needed', 'Enter End-A km and/or End-B km distance reading.');
      return;
    }
    setSaving(true);
    try {
      const towers = await getTowersForLine(activeLine.id);
      const useEnd: 'A' | 'B' =
        endAKm !== null && Number.isFinite(endAKm) ? 'A' : 'B';
      const distKm = useEnd === 'A' ? (endAKm as number) : (endBKm as number);
      const est = estimateFaultLocation(activeLine.id, activeLine.name, towers, useEnd, distKm);

      await addFaultEvent({
        lineId: activeLine.id,
        lineName: activeLine.name,
        endAKm: endAKm !== null && Number.isFinite(endAKm) ? endAKm : null,
        endBKm: endBKm !== null && Number.isFinite(endBKm) ? endBKm : null,
        totalLengthKm: activeLine.totalLengthKm,
        mismatchKm,
        faultType,
        weather,
        restorationMin: restoreMin.trim() ? Number.parseFloat(restoreMin) || null : null,
        fromTowerLoc: est?.fromTower.locNo || '',
        toTowerLoc: est?.toTower.locNo || '',
        latitude: est?.interpolatedCoord.latitude ?? null,
        longitude: est?.interpolatedCoord.longitude ?? null,
        remark: remark.trim(),
      });

      setEndAInput('');
      setEndBInput('');
      setRestoreMin('');
      setRemark('');
      await refreshHistory();
      setTab('history');
      showGridToast('Fault event logged offline', 'success');
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Unable to log fault event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (ev: FaultEvent) => {
    Alert.alert('Delete Fault Event', `Remove ${ev.faultType} log on ${ev.lineName}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteFaultEvent(ev.id);
          await refreshHistory();
        },
      },
    ]);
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
            <IosIconTile icon="flash" bg="#FF3B30" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Fault History & Hotspots
              </Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                Two-end relay check · {hotspots.length} repeat span(s)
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
              onChange={(v) => setTab(v as 'log' | 'history')}
              options={[
                { key: 'log', label: 'Log Trip' },
                { key: 'history', label: `History (${events.length})` },
              ]}
              style={{ marginHorizontal: 0 }}
            />
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {tab === 'log' ? (
              <>
                <Text style={[styles.label, { color: colors.textMuted }]}>LINE</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
                  {lines.map((l) => {
                    const active = l.id === activeLine?.id;
                    return (
                      <TouchableOpacity
                        key={l.id}
                        onPress={() => setSelectedLineId(l.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? `${l.color}22` : colors.surface,
                            borderColor: active ? l.color : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? l.color : colors.text }}>
                          {l.voltageLabel} · {l.name} ({l.totalLengthKm.toFixed(1)} km)
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.label, { color: colors.textMuted }]}>
                  TWO-END RELAY DISTANCE (KM)
                </Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.miniLabel, { color: colors.textSecondary }]}>
                      From {activeLine?.endAName || 'End-A'}
                    </Text>
                    <TextInput
                      value={endAInput}
                      onChangeText={setEndAInput}
                      keyboardType="decimal-pad"
                      placeholder="e.g. 12.40"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.miniLabel, { color: colors.textSecondary }]}>
                      From {activeLine?.endBName || 'End-B'}
                    </Text>
                    <TextInput
                      value={endBInput}
                      onChangeText={setEndBInput}
                      keyboardType="decimal-pad"
                      placeholder="e.g. 34.10"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border },
                      ]}
                    />
                  </View>
                </View>

                {mismatchKm !== null && (
                  <View
                    style={[
                      styles.mismatchBox,
                      {
                        backgroundColor: mismatchKm > 0.5 ? 'rgba(255,59,48,0.14)' : 'rgba(52,199,89,0.14)',
                        borderColor: mismatchKm > 0.5 ? '#FF3B30' : '#34C759',
                      },
                    ]}
                  >
                    <Ionicons
                      name={mismatchKm > 0.5 ? 'alert-circle' : 'checkmark-circle'}
                      size={18}
                      color={mismatchKm > 0.5 ? '#FF3B30' : '#34C759'}
                    />
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 12,
                        fontWeight: '700',
                        color: mismatchKm > 0.5 ? '#FF3B30' : '#34C759',
                      }}
                    >
                      {mismatchKm > 0.5
                        ? `Two-end mismatch: ${mismatchKm.toFixed(2)} km (check A+B vs ${activeLine?.totalLengthKm.toFixed(2)} km)`
                        : `Two-end consistent (Δ ${mismatchKm.toFixed(2)} km)`}
                    </Text>
                  </View>
                )}

                <Text style={[styles.label, { color: colors.textMuted }]}>FAULT TYPE</Text>
                <View style={styles.wrapRow}>
                  {FAULT_TYPES.map((ft) => {
                    const active = faultType === ft;
                    return (
                      <TouchableOpacity
                        key={ft}
                        onPress={() => setFaultType(ft)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? '#FF3B30' : colors.surface,
                            borderColor: active ? '#FF3B30' : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFF' : colors.text }}>
                          {ft}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.label, { color: colors.textMuted }]}>WEATHER</Text>
                <View style={styles.wrapRow}>
                  {WEATHERS.map((w) => {
                    const active = weather === w;
                    return (
                      <TouchableOpacity
                        key={w}
                        onPress={() => setWeather(w)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primary : colors.surface,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFF' : colors.text }}>
                          {w}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: colors.textMuted }]}>RESTORE (MIN)</Text>
                    <TextInput
                      value={restoreMin}
                      onChangeText={setRestoreMin}
                      keyboardType="decimal-pad"
                      placeholder="e.g. 42"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 2 }}>
                    <Text style={[styles.label, { color: colors.textMuted }]}>REMARK</Text>
                    <TextInput
                      value={remark}
                      onChangeText={setRemark}
                      placeholder="Relay phase / cause / patrol finding"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border },
                      ]}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  onPress={handleSave}
                  disabled={saving}
                  style={[styles.cta, { backgroundColor: '#FF3B30' }]}
                >
                  <Ionicons name="save-outline" size={18} color="#FFF" />
                  <Text style={styles.ctaText}>{saving ? 'Saving…' : 'Save Fault Event'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                {hotspots.length > 0 && (
                  <View
                    style={[
                      styles.card,
                      {
                        backgroundColor: 'rgba(234,88,12,0.12)',
                        borderColor: '#EA580C',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#EA580C', marginBottom: 6 }}>
                      REPEAT-FAULT HOTSPOT SPANS (≥2 TRIPS)
                    </Text>
                    {hotspots.map((hs, idx) => (
                      <View
                        key={`${hs.lineId}_${hs.fromTowerLoc}_${idx}`}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}
                      >
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, flex: 1 }}>
                          {hs.lineName}: Loc {hs.fromTowerLoc}–{hs.toTowerLoc} ({hs.count}×)
                        </Text>
                        {hs.latitude !== null && hs.longitude !== null && onLocateCoord && (
                          <TouchableOpacity
                            onPress={() => {
                              onLocateCoord(hs.latitude as number, hs.longitude as number, `${hs.fromTowerLoc}-${hs.toTowerLoc}`);
                              onClose();
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#EA580C' }}>Map</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ))}
                  </View>
                )}

                {events.length === 0 ? (
                  <Text style={{ textAlign: 'center', color: colors.textMuted, marginTop: 32, fontSize: 13 }}>
                    No fault events logged yet. Record trippings under "Log Trip" to detect repeat spans.
                  </Text>
                ) : (
                  events.map((ev) => (
                    <View
                      key={ev.id}
                      style={[
                        styles.card,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text, flex: 1 }}>
                          {ev.lineName} · {ev.faultType}
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.textMuted }}>
                          {new Date(ev.occurredAt).toLocaleDateString()}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 3 }}>
                        Span: Loc {ev.fromTowerLoc || '?'}–{ev.toTowerLoc || '?'} · {ev.weather}
                        {ev.restorationMin ? ` · ${ev.restorationMin} min` : ''}
                      </Text>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                        {ev.endAKm !== null ? `A: ${ev.endAKm.toFixed(2)} km` : ''}
                        {ev.endAKm !== null && ev.endBKm !== null ? ' · ' : ''}
                        {ev.endBKm !== null ? `B: ${ev.endBKm.toFixed(2)} km` : ''}
                        {ev.mismatchKm !== null ? ` · Δ ${ev.mismatchKm.toFixed(2)} km` : ''}
                      </Text>
                      {ev.remark ? (
                        <Text style={{ fontSize: 12, color: colors.text, marginTop: 4 }}>{ev.remark}</Text>
                      ) : null}
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 14, marginTop: 8 }}>
                        {ev.latitude !== null && ev.longitude !== null && onLocateCoord && (
                          <TouchableOpacity
                            onPress={() => {
                              onLocateCoord(ev.latitude as number, ev.longitude as number, `${ev.fromTowerLoc}-${ev.toTowerLoc}`);
                              onClose();
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>
                              Locate on Map
                            </Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity onPress={() => handleDelete(ev)}>
                          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.danger }}>
                            Delete
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  sub: { fontSize: 12, fontWeight: '600' },
  closePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  body: { padding: 16, gap: 10, paddingBottom: 28 },
  label: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.4, marginTop: 4 },
  miniLabel: { fontSize: 11.5, fontWeight: '600', marginBottom: 4 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  input: {
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  mismatchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  cta: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  ctaText: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  card: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
});
