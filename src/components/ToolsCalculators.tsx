import React, { useState } from 'react';
import {
  Alert,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import {
  addEarthReading,
  deleteEarthReading,
  EarthReading,
} from '@/src/db/database';

const CONDUCTOR_PRESETS = [
  { label: 'Moose (765/400kV)', weight: '2.004' },
  { label: 'Bersimis (765kV)', weight: '2.180' },
  { label: 'Zebra (400/220kV)', weight: '1.621' },
  { label: 'Panther (220/132kV)', weight: '0.974' },
];

const SOIL_TYPES = ['Dry', 'Wet', 'Marshy/BC', 'Rocky'];

export function SagCalculatorCard() {
  const { colors } = useTheme();
  const [spanM, setSpanM] = useState('400');
  const [weightKgM, setWeightKgM] = useState('2.004');
  const [tensionKgf, setTensionKgf] = useState('3200');
  const [attachHeightM, setAttachHeightM] = useState('28');

  const L = Number.parseFloat(spanM) || 0;
  const w = Number.parseFloat(weightKgM) || 0;
  const T = Number.parseFloat(tensionKgf) || 0;
  const H = Number.parseFloat(attachHeightM) || 0;
  const sagM = L > 0 && w > 0 && T > 0 ? (w * L * L) / (8 * T) : 0;
  const clearanceM = H > 0 && sagM > 0 ? H - sagM : 0;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.cardTitle, { color: colors.text }]}>
        Sag & Ground Clearance Estimator
      </Text>
      <Text style={[styles.cardSub, { color: colors.textMuted }]}>
        Parabolic approximation: D = (w × L²) / (8 × T) — for quick field estimate only
      </Text>

      <View style={styles.chipWrap}>
        {CONDUCTOR_PRESETS.map((p) => (
          <TouchableOpacity
            key={p.label}
            onPress={() => setWeightKgM(p.weight)}
            style={[
              styles.chip,
              {
                backgroundColor:
                  weightKgM === p.weight ? colors.primary : colors.bg,
                borderColor:
                  weightKgM === p.weight ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: weightKgM === p.weight ? colors.primaryText : colors.text },
              ]}
            >
              {p.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.grid2}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>SPAN L (m)</Text>
          <TextInput
            value={spanM}
            onChangeText={setSpanM}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>UNIT WT w (kg/m)</Text>
          <TextInput
            value={weightKgM}
            onChangeText={setWeightKgM}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>TENSION T (kgf)</Text>
          <TextInput
            value={tensionKgf}
            onChangeText={setTensionKgf}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>BOTTOM X-ARM HT (m)</Text>
          <TextInput
            value={attachHeightM}
            onChangeText={setAttachHeightM}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
      </View>

      <View style={[styles.resultBox, { backgroundColor: colors.infoSoft }]}>
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>EST. SAG</Text>
          <Text style={[styles.resVal, { color: colors.primary }]}>
            {sagM > 0 ? `${sagM.toFixed(2)} m` : '—'}
          </Text>
        </View>
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>MID-SPAN CLEARANCE</Text>
          <Text style={[styles.resVal, { color: clearanceM >= 8.8 ? colors.success : colors.warning }]}>
            {clearanceM > 0 ? `${clearanceM.toFixed(2)} m` : '—'}
          </Text>
        </View>
      </View>
    </View>
  );
}

export function TwflZoneConverterCard() {
  const { colors } = useTheme();
  const [totalKm, setTotalKm] = useState('120');
  const [endAKm, setEndAKm] = useState('42.5');

  const total = Number.parseFloat(totalKm) || 0;
  const fromA = Number.parseFloat(endAKm) || 0;
  const fromB = total >= fromA && total > 0 ? total - fromA : 0;
  const pctA = total > 0 ? (fromA / total) * 100 : 0;
  const zoneHint =
    pctA <= 85 ? 'Likely Zone-1 (from End-A)' : pctA <= 120 ? 'Likely Zone-2 (from End-A)' : 'Check inputs';

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.cardTitle, { color: colors.text }]}>
        End-A / End-B Distance & Zone Reach
      </Text>
      <View style={styles.grid2}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>TOTAL LINE (km)</Text>
          <TextInput
            value={totalKm}
            onChangeText={setTotalKm}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>FROM END-A (km)</Text>
          <TextInput
            value={endAKm}
            onChangeText={setEndAKm}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
      </View>

      <View style={[styles.resultBox, { backgroundColor: colors.bg, borderColor: colors.border, borderWidth: 1 }]}>
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>FROM END-B</Text>
          <Text style={[styles.resVal, { color: colors.text }]}>
            {total > 0 && fromA <= total ? `${fromB.toFixed(2)} km` : '—'}
          </Text>
        </View>
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>% FROM END-A</Text>
          <Text style={[styles.resVal, { color: colors.primary }]}>
            {total > 0 ? `${pctA.toFixed(1)}%` : '—'}
          </Text>
        </View>
      </View>
      {total > 0 && fromA >= 0 && (
        <Text style={[styles.zoneNote, { color: colors.textSecondary }]}>
          {zoneHint} · Typical Zone-1 setting: 80–85% of line length
        </Text>
      )}
    </View>
  );
}

export function EarthResistanceCard({
  readings,
  defaultLineName,
  onChanged,
}: {
  readings: EarthReading[];
  defaultLineName: string;
  onChanged: () => Promise<void>;
}) {
  const { colors } = useTheme();
  const [lineName, setLineName] = useState(defaultLineName);
  const [locNo, setLocNo] = useState('');
  const [ohmText, setOhmText] = useState('');
  const [soil, setSoil] = useState('Dry');
  const [remark, setRemark] = useState('');
  const [limitText, setLimitText] = useState('10');

  const threshold = Number.parseFloat(limitText) || 10;

  const handleAdd = async () => {
    const val = Number.parseFloat(ohmText.replace(',', '.'));
    if (!locNo.trim() || !Number.isFinite(val) || val < 0) {
      Alert.alert('Check Inputs', 'Enter Tower Loc No. and a valid resistance reading (Ω).');
      return;
    }
    await addEarthReading({
      lineName: lineName.trim() || defaultLineName || 'EHV Line',
      locNo: locNo.trim(),
      resistanceOhm: val,
      soilCondition: soil,
      remark: remark.trim(),
    });
    setLocNo('');
    setOhmText('');
    setRemark('');
    await onChanged();
  };

  const handleExport = async () => {
    if (readings.length === 0) {
      Alert.alert('No Readings', 'Save at least one earth resistance reading first.');
      return;
    }
    const header = 'Timestamp,Line,LocNo,ResistanceOhm,SoilCondition,Remark';
    const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = readings.map((r) =>
      [
        esc(new Date(r.createdAt).toISOString()),
        esc(r.lineName),
        esc(r.locNo),
        r.resistanceOhm.toFixed(2),
        esc(r.soilCondition),
        esc(r.remark),
      ].join(',')
    );
    await Share.share({
      title: 'Tower Earth Resistance Readings CSV',
      message: [header, ...rows].join('\n'),
    });
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Tower Earth Resistance Log (Ω)
        </Text>
        <TouchableOpacity onPress={handleExport}>
          <Ionicons name="share-outline" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.grid2}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>LINE NAME</Text>
          <TextInput
            value={lineName}
            onChangeText={setLineName}
            placeholder="400kV D/C Line"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>LOC NO.</Text>
          <TextInput
            value={locNo}
            onChangeText={setLocNo}
            placeholder="e.g. 42/0"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>READING (Ω)</Text>
          <TextInput
            value={ohmText}
            onChangeText={setOhmText}
            placeholder="e.g. 6.4"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textMuted }]}>FLAG LIMIT (Ω)</Text>
          <TextInput
            value={limitText}
            onChangeText={setLimitText}
            keyboardType="decimal-pad"
            style={[
              styles.input,
              { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
            ]}
          />
        </View>
      </View>

      <View style={styles.chipWrap}>
        {SOIL_TYPES.map((s) => (
          <TouchableOpacity
            key={s}
            onPress={() => setSoil(s)}
            style={[
              styles.chip,
              {
                backgroundColor: soil === s ? colors.primary : colors.bg,
                borderColor: soil === s ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: soil === s ? colors.primaryText : colors.text },
              ]}
            >
              {s}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TextInput
        value={remark}
        onChangeText={setRemark}
        placeholder="Remark (pipe earthing / counterpoise / dry pit)"
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          {
            backgroundColor: colors.bg,
            borderColor: colors.border,
            color: colors.text,
            marginBottom: 8,
          },
        ]}
      />

      <TouchableOpacity
        onPress={handleAdd}
        style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
      >
        <Ionicons name="add-circle" size={18} color={colors.primaryText} />
        <Text style={[styles.primaryBtnText, { color: colors.primaryText }]}>
          Save Reading Offline
        </Text>
      </TouchableOpacity>

      {readings.slice(0, 6).map((r) => {
        const high = r.resistanceOhm > threshold;
        return (
          <View
            key={r.id}
            style={[
              styles.readingRow,
              {
                backgroundColor: high ? colors.dangerSoft : colors.successSoft,
                borderColor: high ? colors.danger : colors.success,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.readingTitle, { color: colors.text }]}>
                Loc {r.locNo} — {r.resistanceOhm.toFixed(2)} Ω{' '}
                {high ? '(HIGH)' : '(OK)'}
              </Text>
              <Text style={[styles.readingSub, { color: colors.textSecondary }]}>
                {r.lineName} · {r.soilCondition}
                {r.remark ? ` · ${r.remark}` : ''}
              </Text>
            </View>
            <TouchableOpacity
              onPress={async () => {
                await deleteEarthReading(r.id);
                await onChanged();
              }}
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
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
    marginBottom: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  grid2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  field: {
    width: '48%',
  },
  label: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 14,
    fontWeight: '700',
  },
  resultBox: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 10,
    gap: 10,
  },
  resCol: {
    flex: 1,
    alignItems: 'center',
  },
  resLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  resVal: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  zoneNote: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
    borderRadius: 10,
    marginBottom: 10,
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 6,
    gap: 8,
  },
  readingTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  readingSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
});
