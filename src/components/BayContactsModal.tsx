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
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber, GlassSeparator, IosIconTile } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';
import { TransmissionLine } from '@/src/types/grid';

const STORAGE_KEY = 'gridtrace_bay_contacts_v1';

export interface BayContactInfo {
  bayEndA: string;
  bayEndB: string;
  relayInfo: string;
  lineReactor: string;
  controlRoomPhone: string;
  supervisorPhone: string;
  notes: string;
}

const EMPTY_INFO: BayContactInfo = {
  bayEndA: '',
  bayEndB: '',
  relayInfo: '',
  lineReactor: '',
  controlRoomPhone: '',
  supervisorPhone: '',
  notes: '',
};

interface BayContactsModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
}

export function BayContactsModal({ visible, onClose, lines }: BayContactsModalProps) {
  const { colors } = useTheme();
  const [selectedLineId, setSelectedLineId] = useState(lines[0]?.id || '');
  const [store, setStore] = useState<Record<string, BayContactInfo>>({});
  const [draft, setDraft] = useState<BayContactInfo>(EMPTY_INFO);

  const activeLine = lines.find((l) => l.id === selectedLineId) || lines[0] || null;

  useEffect(() => {
    if (!visible) return;
    getSetting(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setStore(parsed);
          const id = selectedLineId || lines[0]?.id || '';
          setDraft(parsed[id] || EMPTY_INFO);
        }
      })
      .catch(() => {});
  }, [visible]);

  useEffect(() => {
    if (!activeLine) return;
    setDraft(store[activeLine.id] || EMPTY_INFO);
  }, [activeLine?.id, store]);

  const handleSave = async () => {
    if (!activeLine) return;
    const next = { ...store, [activeLine.id]: draft };
    setStore(next);
    await setSetting(STORAGE_KEY, JSON.stringify(next));
    showGridToast(`Saved bay & contact info for ${activeLine.name}`, 'success');
  };

  const handleCall = async (phone: string, label: string) => {
    const clean = phone.replace(/[^0-9+]/g, '');
    if (!clean) {
      Alert.alert('No Number', `Enter a phone number for ${label} first.`);
      return;
    }
    try {
      await Linking.openURL(`tel:${clean}`);
    } catch {
      Alert.alert('Call Failed', `Unable to open dialer for ${clean}.`);
    }
  };

  const handleShare = async () => {
    if (!activeLine) return;
    const msg = [
      `*POWERGRID Bay & Emergency Card*`,
      `Line: ${activeLine.voltageLabel} ${activeLine.name}`,
      draft.bayEndA ? `End-A Bay: ${draft.bayEndA}` : '',
      draft.bayEndB ? `End-B Bay: ${draft.bayEndB}` : '',
      draft.relayInfo ? `Relay/Protection: ${draft.relayInfo}` : '',
      draft.lineReactor ? `Line Reactor: ${draft.lineReactor}` : '',
      draft.controlRoomPhone ? `Control Room: ${draft.controlRoomPhone}` : '',
      draft.supervisorPhone ? `Supervisor: ${draft.supervisorPhone}` : '',
      draft.notes ? `Notes: ${draft.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    await Share.share({ message: msg });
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
            <BrandLogo size={34} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Bay & Emergency Contacts
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Saved offline per line · 1-tap dial
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closePill, { backgroundColor: colors.surfaceAlt }]}
            >
              <Text style={[styles.closePillText, { color: colors.text }]}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {lines.length === 0 ? (
              <Text style={[styles.empty, { color: colors.textMuted }]}>
                Import a line first to attach bay details and emergency contacts.
              </Text>
            ) : (
              <>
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
                            backgroundColor: active ? `${l.color}22` : colors.bg,
                            borderColor: active ? l.color : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: active ? l.color : colors.text }}>
                          {l.voltageLabel} · {l.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <View style={styles.callRow}>
                  <TouchableOpacity
                    onPress={() => handleCall(draft.controlRoomPhone, 'Control Room')}
                    style={[styles.callBtn, { backgroundColor: '#34C759' }]}
                  >
                    <Ionicons name="call" size={16} color="#FFFFFF" />
                    <Text style={styles.callText}>Call Control Room</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleCall(draft.supervisorPhone, 'Supervisor')}
                    style={[styles.callBtn, { backgroundColor: colors.primary }]}
                  >
                    <Ionicons name="person" size={16} color={colors.primaryText} />
                    <Text style={[styles.callText, { color: colors.primaryText }]}>
                      Call Supervisor
                    </Text>
                  </TouchableOpacity>
                </View>

                <View
                  style={[
                    styles.groupCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                      borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                    },
                  ]}
                >
                  {(
                    [
                      ['End-A Bay', 'bayEndA', 'Bay 701 (Main)', 'git-branch-outline', '#007AFF'],
                      ['End-B Bay', 'bayEndB', 'Bay 402 (Dia-2)', 'git-branch-outline', '#5856D6'],
                      ['Relay / Protection', 'relayInfo', 'ABB REL670 / Siemens 7SA87', 'shield-checkmark-outline', '#34C759'],
                      ['Line Reactor', 'lineReactor', '240 MVAR switchable', 'flash-outline', '#FF9500'],
                      ['Control Room Phone', 'controlRoomPhone', '0121-XXXXXXX', 'call-outline', '#34C759'],
                      ['Supervisor Phone', 'supervisorPhone', '+91-XXXXXXXXXX', 'person-outline', '#007AFF'],
                      ['Quick Note', 'notes', 'Gate code, key location, notes', 'document-text-outline', '#8E8E93'],
                    ] as const
                  ).map(([label, key, ph, icon, bg], idx, arr) => (
                    <View key={key}>
                      <View style={styles.fieldRow}>
                        <IosIconTile icon={icon} bg={bg} size={28} iconSize={15} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
                          <TextInput
                            value={draft[key]}
                            onChangeText={(txt) => setDraft((prev) => ({ ...prev, [key]: txt }))}
                            placeholder={ph}
                            placeholderTextColor={colors.textMuted}
                            keyboardType={key.includes('Phone') ? 'phone-pad' : 'default'}
                            style={[styles.input, { color: colors.text }]}
                          />
                        </View>
                      </View>
                      {idx < arr.length - 1 && <GlassSeparator insetLeft={54} />}
                    </View>
                  ))}
                </View>

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    onPress={handleShare}
                    style={[styles.secBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                  >
                    <Ionicons name="share-outline" size={18} color={colors.text} />
                    <Text style={[styles.secText, { color: colors.text }]}>Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleSave}
                    style={[styles.saveBtn, { backgroundColor: '#34C759' }]}
                  >
                    <Ionicons name="save-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.saveText}>Save Details</Text>
                  </TouchableOpacity>
                </View>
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
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    paddingBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closePill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderCurve: 'continuous' },
  closePillText: { fontSize: 13, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  empty: { fontSize: 13, textAlign: 'center', padding: 20 },
  chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  callRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  callBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  callText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  groupCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 0.2 },
  input: {
    height: 28,
    paddingVertical: 2,
    fontSize: 14.5,
    fontWeight: '600',
  },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  secBtn: {
    flex: 0.8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  secText: { fontSize: 14, fontWeight: '800' },
  saveBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    borderRadius: 16,
    borderCurve: 'continuous',
  },
  saveText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '900' },
});
