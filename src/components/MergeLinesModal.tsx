import { useMemo, useState } from 'react';
import {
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

import { GlassGrabber, IosIconTile } from '@/src/components/AppleGlass';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { getTowersForLine, mergeTwoLines } from '@/src/db/database';
import { TransmissionLine } from '@/src/types/grid';
import { formatDistance, haversineMeters } from '@/src/utils/geo';

interface MergeLinesModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
  onMerged: () => Promise<void>;
}

export function MergeLinesModal({
  visible,
  onClose,
  lines,
  onMerged,
}: MergeLinesModalProps) {
  const { colors } = useTheme();
  const [lineAId, setLineAId] = useState(lines[0]?.id || '');
  const [lineBId, setLineBId] = useState(lines[1]?.id || '');
  const [reverseB, setReverseB] = useState(false);
  const [mergedName, setMergedName] = useState('');
  const [busy, setBusy] = useState(false);

  const lineA = useMemo(() => lines.find((l) => l.id === lineAId) || lines[0] || null, [lines, lineAId]);
  const lineB = useMemo(
    () => lines.find((l) => l.id === lineBId && l.id !== lineA?.id) || lines.find((l) => l.id !== lineA?.id) || null,
    [lines, lineBId, lineA?.id]
  );

  const handleAutoDetectDirection = async () => {
    if (!lineA || !lineB) return;
    const [a, b] = await Promise.all([getTowersForLine(lineA.id), getTowersForLine(lineB.id)]);
    if (a.length === 0 || b.length === 0) return;
    const tailA = a[a.length - 1];
    const headB = b[0];
    const tailB = b[b.length - 1];
    const dNormal = haversineMeters(tailA, headB);
    const dRev = haversineMeters(tailA, tailB);
    const shouldRev = dRev < dNormal;
    setReverseB(shouldRev);
    Alert.alert(
      'Direction Checked',
      `End of "${lineA.name}" to:\n• Start of "${lineB.name}": ${formatDistance(dNormal)}\n• End of "${lineB.name}" (reversed): ${formatDistance(dRev)}\n\nSelected: ${shouldRev ? 'Reverse Line B' : 'Keep Line B order'}.`
    );
  };

  const handleMerge = async () => {
    if (!lineA || !lineB || lineA.id === lineB.id) {
      Alert.alert('Select Two Lines', 'Choose two different lines to merge.');
      return;
    }
    const finalName = mergedName.trim() || `${lineA.name} + ${lineB.name}`;
    Alert.alert(
      'Confirm Line Merge',
      `Merge "${lineB.name}" (${lineB.towerCount} twrs) into "${lineA.name}" (${lineA.towerCount} twrs) as:\n\n"${finalName}"\n\nLine B will be removed after merging. Spans, chainage, and corridor path will recalculate automatically.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Merge Lines',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await mergeTwoLines(lineA.id, lineB.id, { reverseB, newName: finalName });
              await onMerged();
              setMergedName('');
              showGridToast(`Merged into "${finalName}"!`, 'success');
              onClose();
            } catch (err: any) {
              Alert.alert('Merge Failed', err?.message || 'Unable to merge lines.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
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
            <IosIconTile icon="git-merge" bg="#5856D6" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Merge Two Lines</Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                Join two sections into one continuous corridor
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closePill, { backgroundColor: colors.surfaceAlt }]}
            >
              <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.text }}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {lines.length < 2 ? (
              <Text style={{ textAlign: 'center', color: colors.textMuted, marginVertical: 28, fontSize: 13 }}>
                Import or create at least 2 lines to merge them together.
              </Text>
            ) : (
              <>
                <Text style={[styles.label, { color: colors.textMuted }]}>1. FIRST SECTION (KEEP)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
                  {lines.map((l) => {
                    const active = l.id === lineA?.id;
                    return (
                      <TouchableOpacity
                        key={`a_${l.id}`}
                        onPress={() => setLineAId(l.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? `${l.color}22` : colors.surface,
                            borderColor: active ? l.color : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? l.color : colors.text }}>
                          {l.voltageLabel} · {l.name} ({l.towerCount})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.label, { color: colors.textMuted }]}>2. SECOND SECTION (APPEND)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
                  {lines
                    .filter((l) => l.id !== lineA?.id)
                    .map((l) => {
                      const active = l.id === lineB?.id;
                      return (
                        <TouchableOpacity
                          key={`b_${l.id}`}
                          onPress={() => setLineBId(l.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active ? `${l.color}22` : colors.surface,
                              borderColor: active ? l.color : colors.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: active ? l.color : colors.text }}>
                            {l.voltageLabel} · {l.name} ({l.towerCount})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>

                <View style={[styles.optRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: '700', color: colors.text }}>
                      Reverse Section B order
                    </Text>
                    <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                      Use if End-B meets End-B
                    </Text>
                  </View>
                  <Switch value={reverseB} onValueChange={setReverseB} />
                </View>

                <TouchableOpacity
                  onPress={handleAutoDetectDirection}
                  style={[styles.secondaryBtn, { backgroundColor: colors.infoSoft }]}
                >
                  <Ionicons name="compass-outline" size={16} color={colors.primary} />
                  <Text style={{ fontSize: 13, fontWeight: '800', color: colors.primary }}>
                    Auto-Check Closest Joining End
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.label, { color: colors.textMuted }]}>3. MERGED LINE NAME (OPTIONAL)</Text>
                <TextInput
                  value={mergedName}
                  onChangeText={setMergedName}
                  placeholder={lineA && lineB ? `${lineA.name} + ${lineB.name}` : 'Merged corridor name'}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
                />

                <TouchableOpacity
                  onPress={handleMerge}
                  disabled={busy}
                  style={[styles.cta, { backgroundColor: '#5856D6' }]}
                >
                  <Ionicons name="git-merge-outline" size={18} color="#FFF" />
                  <Text style={styles.ctaText}>{busy ? 'Merging…' : 'Merge Into One Line'}</Text>
                </TouchableOpacity>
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
  sheet: { maxHeight: '86%', borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 17, fontWeight: '800' },
  sub: { fontSize: 12, fontWeight: '600' },
  closePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  body: { padding: 16, gap: 10, paddingBottom: 28 },
  label: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.4, marginTop: 4 },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 12, borderWidth: 1 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  secondaryBtn: { height: 40, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 13.5, fontWeight: '600' },
  cta: { height: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  ctaText: { color: '#FFF', fontSize: 15, fontWeight: '800' },
});
