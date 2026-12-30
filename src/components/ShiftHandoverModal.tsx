import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber, GlassSegmentedControl, IosIconTile } from '@/src/components/AppleGlass';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import {
  getEarthReadings,
  getFaultEvents,
  getPatrolLogs,
  getSetting,
} from '@/src/db/database';

interface ShiftHandoverModalProps {
  visible: boolean;
  onClose: () => void;
}

type LangMode = 'hi' | 'en';
type ShiftWindow = '24h' | '7d';

export function ShiftHandoverModal({ visible, onClose }: ShiftHandoverModalProps) {
  const { colors } = useTheme();
  const [lang, setLang] = useState<LangMode>('hi');
  const [windowMode, setWindowMode] = useState<ShiftWindow>('24h');
  const [substationName, setSubstationName] = useState('765/400/220 kV उपकेंद्र');
  const [outgoingName, setOutgoingName] = useState('');
  const [incomingName, setIncomingName] = useState('');
  const [extraNote, setExtraNote] = useState('');

  const [activePermits, setActivePermits] = useState<any[]>([]);
  const [openDefects, setOpenDefects] = useState<any[]>([]);
  const [recentFaults, setRecentFaults] = useState<any[]>([]);
  const [highEarth, setHighEarth] = useState<any[]>([]);

  useEffect(() => {
    if (!visible) return;
    const cutoff = Date.now() - (windowMode === '24h' ? 86400_000 : 7 * 86400_000);
    Promise.all([
      getSetting('gridtrace_ptw_permits_v1'),
      getPatrolLogs({ limit: 300 }),
      getFaultEvents(undefined, 100),
      getEarthReadings(),
      getSetting('gridtrace_defect_states_v1'),
    ])
      .then(([permitsRaw, logs, faults, earth, statesRaw]) => {
        let permits: any[] = [];
        try {
          const p = permitsRaw ? JSON.parse(permitsRaw) : [];
          if (Array.isArray(p)) permits = p;
        } catch {}
        let states: Record<string, string> = {};
        try {
          const s = statesRaw ? JSON.parse(statesRaw) : {};
          if (s && typeof s === 'object') states = s;
        } catch {}

        setActivePermits(
          permits.filter((p) => p?.status === 'Active' || (p?.issuedAt || 0) >= cutoff)
        );
        setOpenDefects(
          logs.filter(
            (l) =>
              l.status !== 'OK' &&
              states[l.id] !== 'Resolved' &&
              (l.createdAt >= cutoff || l.status === 'Tripping/Flashover')
          )
        );
        setRecentFaults(faults.filter((f) => f.occurredAt >= cutoff));
        setHighEarth(earth.filter((e) => e.resistanceOhm > 2 && e.createdAt >= cutoff));
      })
      .catch(() => {});
  }, [visible, windowMode]);

  const reportText = useMemo(() => {
    const dateStr = new Date().toLocaleString('en-IN');
    if (lang === 'hi') {
      const ptwLines =
        activePermits.length > 0
          ? activePermits
              .map(
                (p, i) =>
                  `   ${i + 1}. PTW ${p.ptwNumber} | ${p.lineName} | स्थिति: ${
                    p.status === 'Active'
                      ? 'सक्रिय (Active)'
                      : p.status === 'Surrendered'
                        ? 'सरेंडर'
                        : 'बंद'
                  }`
              )
              .join('\n')
          : '   कोई सक्रिय/हालिया PTW नहीं';
      const faultLines =
        recentFaults.length > 0
          ? recentFaults
              .map(
                (f, i) =>
                  `   ${i + 1}. ${f.lineName} | ${f.faultType} | स्पैन Loc ${f.fromTowerLoc || '?'}–${f.toTowerLoc || '?'}`
              )
              .join('\n')
          : '   कोई ट्रिपिंग दर्ज नहीं';
      const defLines =
        openDefects.length > 0
          ? openDefects
              .slice(0, 8)
              .map(
                (d, i) =>
                  `   ${i + 1}. ${d.lineName} Loc ${d.towerLocNo} — ${d.status}${d.remark ? ` (${d.remark})` : ''}`
              )
              .join('\n')
          : '   कोई लंबित दोष नहीं';
      const erLines =
        highEarth.length > 0
          ? highEarth
              .slice(0, 5)
              .map((e, i) => `   ${i + 1}. ${e.lineName} Loc ${e.locNo} — ${e.resistanceOhm.toFixed(2)} Ω`)
              .join('\n')
          : '   सभी रीडिंग सीमा में (≤2 Ω)';

      return [
        `*पावरग्रिड शिफ्ट हैंडओवर / दैनिक रिपोर्ट*`,
        `स्थान: ${substationName}`,
        `दिनांक एवं समय: ${dateStr}`,
        outgoingName ? `हैंडओवर कर्ता: ${outgoingName}` : '',
        incomingName ? `कार्यभार ग्रहणकर्ता: ${incomingName}` : '',
        '',
        `1. PTW / शटडाउन विवरण (${activePermits.length}):`,
        ptwLines,
        '',
        `2. लाइन ट्रिपिंग / फॉल्ट विवरण (${recentFaults.length}):`,
        faultLines,
        '',
        `3. लंबित पेट्रोल दोष (${openDefects.length}):`,
        defLines,
        '',
        `4. उच्च अर्थ रेजिस्टेंस अलर्ट (>2 Ω):`,
        erLines,
        extraNote.trim() ? `\n5. विशेष टिप्पणी:\n   ${extraNote.trim()}` : '',
        '',
        '— GridTrace (POWERGRID Offline GIS) द्वारा तैयार',
      ]
        .filter((x, idx, arr) => x !== '' || (idx > 0 && arr[idx - 1] !== ''))
        .join('\n');
    }

    const ptwLines =
      activePermits.length > 0
        ? activePermits
            .map((p, i) => `   ${i + 1}. PTW ${p.ptwNumber} | ${p.lineName} | ${p.status}`)
            .join('\n')
        : '   No active/recent PTWs';
    const faultLines =
      recentFaults.length > 0
        ? recentFaults
            .map(
              (f, i) =>
                `   ${i + 1}. ${f.lineName} | ${f.faultType} | Span Loc ${f.fromTowerLoc || '?'}–${f.toTowerLoc || '?'}`
            )
            .join('\n')
        : '   No trippings logged';
    const defLines =
      openDefects.length > 0
        ? openDefects
            .slice(0, 8)
            .map(
              (d, i) =>
                `   ${i + 1}. ${d.lineName} Loc ${d.towerLocNo} — ${d.status}${d.remark ? ` (${d.remark})` : ''}`
            )
            .join('\n')
        : '   No pending defects';
    const erLines =
      highEarth.length > 0
        ? highEarth
            .slice(0, 5)
            .map((e, i) => `   ${i + 1}. ${e.lineName} Loc ${e.locNo} — ${e.resistanceOhm.toFixed(2)} Ω`)
            .join('\n')
        : '   All readings within ≤2 Ω';

    return [
      `*POWERGRID — Shift Handover / Daily Diary*`,
      `Location: ${substationName}`,
      `Date & Time: ${dateStr}`,
      outgoingName ? `Handed Over By: ${outgoingName}` : '',
      incomingName ? `Taken Over By: ${incomingName}` : '',
      '',
      `1. PTW / Shutdown Log (${activePermits.length}):`,
      ptwLines,
      '',
      `2. Line Trippings / Faults (${recentFaults.length}):`,
      faultLines,
      '',
      `3. Pending Patrol Defects (${openDefects.length}):`,
      defLines,
      '',
      `4. High Earth Resistance Alerts (>2 Ω):`,
      erLines,
      extraNote.trim() ? `\n5. Remarks:\n   ${extraNote.trim()}` : '',
      '',
      '— Generated via GridTrace Offline GIS',
    ]
      .filter((x, idx, arr) => x !== '' || (idx > 0 && arr[idx - 1] !== ''))
      .join('\n');
  }, [lang, substationName, outgoingName, incomingName, extraNote, activePermits, recentFaults, openDefects, highEarth]);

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
            <IosIconTile icon="document-text" bg="#5856D6" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Shift Handover Diary</Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                Formal Hindi / English WhatsApp register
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
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <GlassSegmentedControl
                  value={lang}
                  onChange={(v) => setLang(v as LangMode)}
                  options={[
                    { key: 'hi', label: 'हिंदी' },
                    { key: 'en', label: 'English' },
                  ]}
                  style={{ marginHorizontal: 0 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <GlassSegmentedControl
                  value={windowMode}
                  onChange={(v) => setWindowMode(v as ShiftWindow)}
                  options={[
                    { key: '24h', label: 'Last 24h' },
                    { key: '7d', label: 'Last 7d' },
                  ]}
                  style={{ marginHorizontal: 0 }}
                />
              </View>
            </View>

            <TextInput
              value={substationName}
              onChangeText={setSubstationName}
              placeholder="Substation / TLMC name"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={outgoingName}
                onChangeText={setOutgoingName}
                placeholder={lang === 'hi' ? 'हैंडओवर कर्ता' : 'Outgoing staff'}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              />
              <TextInput
                value={incomingName}
                onChangeText={setIncomingName}
                placeholder={lang === 'hi' ? 'प्राप्तकर्ता' : 'Incoming staff'}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              />
            </View>
            <TextInput
              value={extraNote}
              onChangeText={setExtraNote}
              placeholder={lang === 'hi' ? 'अतिरिक्त टिप्पणी / निर्देश' : 'Extra shift note / instructions'}
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
            />

            <View style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={{ fontSize: 12, lineHeight: 18, color: colors.text }}>{reportText}</Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                onPress={async () => {
                  await Clipboard.setStringAsync(reportText);
                  showGridToast('Shift diary copied!', 'success');
                }}
                style={[styles.cta, { flex: 1, backgroundColor: colors.surfaceAlt }]}
              >
                <Ionicons name="copy-outline" size={17} color={colors.text} />
                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>Copy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Share.share({ message: reportText })}
                style={[styles.cta, { flex: 2, backgroundColor: '#25D366' }]}
              >
                <Ionicons name="logo-whatsapp" size={18} color="#FFF" />
                <Text style={{ fontSize: 14, fontWeight: '800', color: '#FFF' }}>Share Diary</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '90%', borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 17, fontWeight: '800' },
  sub: { fontSize: 12, fontWeight: '600' },
  closePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  body: { padding: 16, gap: 10, paddingBottom: 28 },
  input: { height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 13.5, fontWeight: '600' },
  preview: { padding: 12, borderRadius: 14, borderWidth: 1 },
  cta: { height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
});
