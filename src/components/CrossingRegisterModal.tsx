import { useEffect, useMemo, useState } from 'react';
import {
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

import { GlassGrabber, IosIconTile } from '@/src/components/AppleGlass';
import { useTheme } from '@/src/context/ThemeContext';
import { getDb, getSetting, setSetting } from '@/src/db/database';
import { Tower } from '@/src/types/grid';

const NOTES_KEY = 'gridtrace_crossing_notes_v1';

interface CrossingRegisterModalProps {
  visible: boolean;
  onClose: () => void;
  onLocateTower?: (tower: Tower) => void;
}

export function CrossingRegisterModal({
  visible,
  onClose,
  onLocateTower,
}: CrossingRegisterModalProps) {
  const { colors } = useTheme();
  const [crossings, setCrossings] = useState<Tower[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) return;
    getDb()
      .then((db) =>
        db.getAllAsync<any>(
          `SELECT t.*, l.name AS line_name, l.color AS line_color, l.voltage_class, l.voltage_label, l.circuit_type
           FROM towers t
           INNER JOIN lines l ON l.id = t.line_id
           WHERE t.category = 'crossing' OR t.crossings != ''
           ORDER BY l.name ASC, t.seq_index ASC
           LIMIT 250`
        )
      )
      .then((rows) =>
        setCrossings(
          rows.map((r) => ({
            id: r.id,
            lineId: r.line_id,
            lineName: r.line_name,
            lineColor: r.line_color,
            voltageClass: r.voltage_class,
            voltageLabel: r.voltage_label,
            circuitType: r.circuit_type,
            seqIndex: r.seq_index,
            name: r.name,
            locNo: r.loc_no,
            locNormalized: r.loc_normalized,
            folder: r.folder,
            category: r.category,
            latitude: r.latitude,
            longitude: r.longitude,
            elevationM: r.elevation_m,
            towerType: r.tower_type,
            extension: r.extension,
            spanPrevM: r.span_prev_m,
            spanNextM: r.span_next_m,
            cumulativeKm: r.cumulative_km,
            deviationAngle: r.deviation_angle,
            foundationType: r.foundation_type,
            crossings: r.crossings,
            substationEnd: r.substation_end,
            descriptionClean: r.description_clean,
            attributes: [],
          }))
        )
      )
      .catch(() => setCrossings([]));

    getSetting(NOTES_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setNotes(parsed);
      })
      .catch(() => {});
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return crossings;
    return crossings.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.crossings.toLowerCase().includes(q) ||
        c.locNo.toLowerCase().includes(q) ||
        (c.lineName || '').toLowerCase().includes(q)
    );
  }, [crossings, query]);

  const saveNote = async (id: string, val: string) => {
    const next = { ...notes, [id]: val };
    setNotes(next);
    await setSetting(NOTES_KEY, JSON.stringify(next));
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
            <IosIconTile icon="warning" bg="#D97706" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Critical Crossing Register</Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                Rail · NH/SH · River · EHV Line · Forest ({crossings.length})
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
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search rail, NH, river, line, loc…"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            />
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {filtered.length === 0 ? (
              <Text style={{ textAlign: 'center', color: colors.textMuted, marginTop: 28, fontSize: 13 }}>
                No crossing features found. Import KML lines with crossing metadata or tag crossings on the tower card.
              </Text>
            ) : (
              filtered.map((c) => (
                <View
                  key={c.id}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text }}>
                        {c.crossings || c.name}
                      </Text>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                        {c.voltageLabel} · {c.lineName} · Loc {c.locNo || c.name}
                      </Text>
                    </View>
                    {onLocateTower && (
                      <TouchableOpacity
                        onPress={() => {
                          onLocateTower(c);
                          onClose();
                        }}
                        style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: colors.infoSoft }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primary }}>Map</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <TextInput
                    value={notes[c.id] || ''}
                    onChangeText={(txt) => saveNote(c.id, txt)}
                    placeholder="Authority / clearance / inspection note…"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.noteInput,
                      { backgroundColor: colors.bg, color: colors.text, borderColor: colors.border },
                    ]}
                  />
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
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 17, fontWeight: '800' },
  sub: { fontSize: 12, fontWeight: '600' },
  closePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  input: { height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 13.5, fontWeight: '600' },
  body: { padding: 16, gap: 10, paddingBottom: 28 },
  card: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 8 },
  noteInput: { height: 36, borderRadius: 9, borderWidth: 1, paddingHorizontal: 10, fontSize: 12 },
});
