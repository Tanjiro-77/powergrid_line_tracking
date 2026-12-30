import { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber, GlassSegmentedControl, IosIconTile } from '@/src/components/AppleGlass';
import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';

const STOCK_KEY = 'gridtrace_spare_stock_v1';

type KitVoltage = '765kV' | '400kV' | '220kV' | '132kV';

const KIT_ITEMS: Record<KitVoltage, Array<{ id: string; name: string; unit: string }>> = {
  '765kV': [
    { id: 'ins_poly_765', name: 'Composite/Polymer Insulator String', unit: 'set' },
    { id: 'disc_160', name: '160 kN Porcelain Disc Insulator', unit: 'nos' },
    { id: 'clamp_bersimis', name: 'Hex/Quad Tension Hardware Set', unit: 'set' },
    { id: 'spacer_damper', name: 'Hex/Quad Spacer Damper', unit: 'nos' },
    { id: 'earthing_set_765', name: 'Discharge / Earthing Rod Set', unit: 'set' },
    { id: 'safety_harness', name: 'Full-Body Safety Harness + Lanyard', unit: 'nos' },
    { id: 'torque_wrench', name: 'Torque Wrench & Box Spanner Kit', unit: 'kit' },
    { id: 'chain_pulley', name: 'Chain Pulley Block (3T)', unit: 'nos' },
  ],
  '400kV': [
    { id: 'ins_poly_400', name: '400kV Polymer Insulator String', unit: 'set' },
    { id: 'disc_120', name: '120 kN Disc Insulator', unit: 'nos' },
    { id: 'moose_clamp', name: 'Twin Moose Suspension/Tension Clamp', unit: 'set' },
    { id: 'spacer_400', name: 'Twin Bundle Spacer Damper', unit: 'nos' },
    { id: 'pg_clamp_400', name: 'PG Clamp / Jumper Cone', unit: 'nos' },
    { id: 'earthing_set_400', name: 'Discharge / Earthing Rod Set', unit: 'set' },
    { id: 'chain_pulley_400', name: 'Chain Pulley Block (2T/3T)', unit: 'nos' },
    { id: 'safety_harness_400', name: 'Full-Body Safety Harness + Helmets', unit: 'set' },
  ],
  '220kV': [
    { id: 'ins_poly_220', name: '220kV Polymer Insulator String', unit: 'set' },
    { id: 'disc_70', name: '70/90 kN Disc Insulator', unit: 'nos' },
    { id: 'zebra_clamp', name: 'Zebra Suspension/Tension Hardware', unit: 'set' },
    { id: 'vib_damper_220', name: 'Stockbridge Vibration Damper', unit: 'nos' },
    { id: 'earthing_set_220', name: 'Discharge / Earthing Rod Set', unit: 'set' },
    { id: 'safety_harness_220', name: 'Safety Harness & Insulating Gloves', unit: 'set' },
  ],
  '132kV': [
    { id: 'ins_poly_132', name: '132kV Polymer Insulator String', unit: 'set' },
    { id: 'disc_45', name: '45/70 kN Disc Insulator', unit: 'nos' },
    { id: 'panther_clamp', name: 'Panther Hardware & Jumper Clamp', unit: 'set' },
    { id: 'earthing_set_132', name: 'Discharge / Earthing Rod Set', unit: 'set' },
    { id: 'safety_harness_132', name: 'Safety Harness & Rope Tackle', unit: 'set' },
  ],
};

interface SpareKitModalProps {
  visible: boolean;
  onClose: () => void;
}

export function SpareKitModal({ visible, onClose }: SpareKitModalProps) {
  const { colors } = useTheme();
  const [voltage, setVoltage] = useState<KitVoltage>('400kV');
  const [packed, setPacked] = useState<Record<string, boolean>>({});
  const [stock, setStock] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!visible) return;
    getSetting(STOCK_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setStock(parsed);
      })
      .catch(() => {});
  }, [visible]);

  const adjustStock = async (id: string, delta: number) => {
    const cur = stock[id] ?? 0;
    const nextVal = Math.max(0, cur + delta);
    const next = { ...stock, [id]: nextVal };
    setStock(next);
    await setSetting(STOCK_KEY, JSON.stringify(next));
  };

  const items = KIT_ITEMS[voltage];
  const packedCount = items.filter((it) => packed[it.id]).length;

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
            <IosIconTile icon="briefcase" bg="#007AFF" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Restoration Kit & Store Stock
              </Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                {packedCount}/{items.length} packed for {voltage} emergency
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
              value={voltage}
              onChange={(v) => setVoltage(v as KitVoltage)}
              options={[
                { key: '765kV', label: '765kV' },
                { key: '400kV', label: '400kV' },
                { key: '220kV', label: '220kV' },
                { key: '132kV', label: '132kV' },
              ]}
              style={{ marginHorizontal: 0 }}
            />
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {items.map((it) => {
              const isPacked = Boolean(packed[it.id]);
              const qty = stock[it.id] ?? 0;
              return (
                <View
                  key={it.id}
                  style={[
                    styles.row,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isPacked ? '#34C759' : colors.border,
                    },
                  ]}
                >
                  <TouchableOpacity
                    onPress={() => setPacked((prev) => ({ ...prev, [it.id]: !isPacked }))}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                  >
                    <Ionicons
                      name={isPacked ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={isPacked ? '#34C759' : colors.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                        {it.name}
                      </Text>
                      <Text style={{ fontSize: 11, color: qty === 0 ? '#FF9500' : colors.textMuted }}>
                        Store stock: {qty} {it.unit}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <View style={styles.stepper}>
                    <TouchableOpacity
                      onPress={() => adjustStock(it.id, -1)}
                      style={[styles.stepBtn, { backgroundColor: colors.surfaceAlt }]}
                    >
                      <Ionicons name="remove" size={16} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text, minWidth: 22, textAlign: 'center' }}>
                      {qty}
                    </Text>
                    <TouchableOpacity
                      onPress={() => adjustStock(it.id, 1)}
                      style={[styles.stepBtn, { backgroundColor: colors.infoSoft }]}
                    >
                      <Ionicons name="add" size={16} color={colors.primary} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}

            <TouchableOpacity
              onPress={() => {
                const msg = [
                  `*POWERGRID — ${voltage} Restoration Kit Checklist*`,
                  ...items.map(
                    (it) =>
                      `${packed[it.id] ? '✅' : '⬜'} ${it.name} (Stock: ${stock[it.id] ?? 0} ${it.unit})`
                  ),
                ].join('\n');
                Share.share({ message: msg });
              }}
              style={[styles.cta, { backgroundColor: '#25D366' }]}
            >
              <Ionicons name="logo-whatsapp" size={18} color="#FFF" />
              <Text style={styles.ctaText}>Share Kit & Stock List</Text>
            </TouchableOpacity>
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
  body: { padding: 16, gap: 8, paddingBottom: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, borderWidth: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cta: { height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 6 },
  ctaText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
});
