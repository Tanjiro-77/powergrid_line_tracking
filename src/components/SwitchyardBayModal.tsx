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

import { GlassGrabber, IosIconTile } from '@/src/components/AppleGlass';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';

const STORAGE_KEY = 'gridtrace_switchyard_bays_v1';

type EquipType = 'CB' | 'CT' | 'CVT' | 'LA' | 'WT' | 'Isolator' | 'Line Reactor';

interface BayEquipEntry {
  id: string;
  bayName: string;
  equipType: EquipType;
  make: string;
  serialNo: string;
  sf6OrStatus: string;
  lastTestDate: string;
  nextDueDate: string;
}

const EQUIP_TYPES: EquipType[] = ['CB', 'CT', 'CVT', 'LA', 'WT', 'Isolator', 'Line Reactor'];

interface SwitchyardBayModalProps {
  visible: boolean;
  onClose: () => void;
}

export function SwitchyardBayModal({ visible, onClose }: SwitchyardBayModalProps) {
  const { colors } = useTheme();
  const [entries, setEntries] = useState<BayEquipEntry[]>([]);
  const [bayName, setBayName] = useState('');
  const [equipType, setEquipType] = useState<EquipType>('CB');
  const [make, setMake] = useState('');
  const [serialNo, setSerialNo] = useState('');
  const [sf6OrStatus, setSf6OrStatus] = useState('');
  const [lastTestDate, setLastTestDate] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');

  useEffect(() => {
    if (!visible) return;
    getSetting(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setEntries(parsed);
      })
      .catch(() => {});
  }, [visible]);

  const handleSave = async () => {
    if (!bayName.trim()) {
      Alert.alert('Bay Name Needed', 'Enter bay number/name (e.g., 400kV Bay 401 Meerut).');
      return;
    }
    const item: BayEquipEntry = {
      id: `bay_${Date.now()}`,
      bayName: bayName.trim(),
      equipType,
      make: make.trim(),
      serialNo: serialNo.trim(),
      sf6OrStatus: sf6OrStatus.trim(),
      lastTestDate: lastTestDate.trim(),
      nextDueDate: nextDueDate.trim(),
    };
    const next = [item, ...entries];
    setEntries(next);
    await setSetting(STORAGE_KEY, JSON.stringify(next));
    setMake('');
    setSerialNo('');
    setSf6OrStatus('');
    setLastTestDate('');
    setNextDueDate('');
    showGridToast(`Saved ${equipType} card for ${item.bayName}`, 'success');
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
            <IosIconTile icon="hardware-chip" bg="#0E7490" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Switchyard Bay Cards</Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                CB · CT · CVT · LA · WT · Isolator · Reactor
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
            <TextInput
              value={bayName}
              onChangeText={setBayName}
              placeholder="Bay No. / Feeder (e.g. 400kV Bay 401)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {EQUIP_TYPES.map((et) => (
                <TouchableOpacity
                  key={et}
                  onPress={() => setEquipType(et)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: equipType === et ? '#0E7490' : colors.surface,
                      borderColor: equipType === et ? '#0E7490' : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '700', color: equipType === et ? '#FFF' : colors.text }}>
                    {et}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={make}
                onChangeText={setMake}
                placeholder="Make (BHEL/ABB/GE)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              />
              <TextInput
                value={serialNo}
                onChangeText={setSerialNo}
                placeholder="Serial No."
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              />
            </View>
            <TextInput
              value={sf6OrStatus}
              onChangeText={setSf6OrStatus}
              placeholder="SF6 pressure / Tan-δ / IR note"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={lastTestDate}
                onChangeText={setLastTestDate}
                placeholder="Last test (DD/MM/YY)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              />
              <TextInput
                value={nextDueDate}
                onChangeText={setNextDueDate}
                placeholder="Next due (DD/MM/YY)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              />
            </View>

            <TouchableOpacity onPress={handleSave} style={[styles.cta, { backgroundColor: '#0E7490' }]}>
              <Ionicons name="save-outline" size={18} color="#FFF" />
              <Text style={styles.ctaText}>Save Equipment Card</Text>
            </TouchableOpacity>

            {entries.map((it) => (
              <View
                key={it.id}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text, flex: 1 }}>
                    {it.bayName} · {it.equipType}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      Share.share({
                        message: `*POWERGRID Switchyard Card*\nBay: ${it.bayName}\nEquipment: ${it.equipType}\nMake: ${it.make || '—'} | S/N: ${it.serialNo || '—'}\nStatus/SF6: ${it.sf6OrStatus || '—'}\nLast Test: ${it.lastTestDate || '—'} | Next Due: ${it.nextDueDate || '—'}`,
                      });
                    }}
                  >
                    <Ionicons name="share-outline" size={17} color={colors.primary} />
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                  {it.make || 'Make —'} · S/N: {it.serialNo || '—'}
                </Text>
                {it.sf6OrStatus ? (
                  <Text style={{ fontSize: 12, color: colors.text }}>{it.sf6OrStatus}</Text>
                ) : null}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>
                    Last: {it.lastTestDate || '—'} · Due: {it.nextDueDate || '—'}
                  </Text>
                  <TouchableOpacity
                    onPress={async () => {
                      const next = entries.filter((x) => x.id !== it.id);
                      setEntries(next);
                      await setSetting(STORAGE_KEY, JSON.stringify(next));
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.danger }}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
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
  body: { padding: 16, gap: 9, paddingBottom: 28 },
  input: { height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 13, fontWeight: '600' },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  cta: { height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  ctaText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  card: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
});
