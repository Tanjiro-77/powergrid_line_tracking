import { useState } from 'react';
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

import { IosIconTile } from '@/src/components/AppleGlass';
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

function getEarthStatus(ohm: number, isDark: boolean) {
  if (ohm <= 1) {
    return {
      label: '≤1Ω Excellent',
      shortLabel: 'Excellent',
      color: isDark ? '#34D399' : '#34C759',
      bg: isDark ? 'rgba(5, 150, 105, 0.22)' : '#D1FAE5',
      border: isDark ? '#34D399' : '#34C759',
      icon: 'checkmark-circle' as const,
    };
  }
  if (ohm <= 2) {
    return {
      label: '≤2Ω Good',
      shortLabel: 'Good',
      color: isDark ? '#0A84FF' : '#007AFF',
      bg: isDark ? 'rgba(2, 132, 199, 0.24)' : '#E0F2FE',
      border: isDark ? '#0A84FF' : '#007AFF',
      icon: 'thumbs-up' as const,
    };
  }
  return {
    label: '>2Ω Check',
    shortLabel: 'Check',
    color: isDark ? '#FBBF24' : '#B45309',
    bg: isDark ? 'rgba(217, 119, 6, 0.22)' : '#FEF3C7',
    border: isDark ? '#FBBF24' : '#FF9500',
    icon: 'warning' as const,
  };
}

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
  const clearanceOk = clearanceM >= 8.8;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
          borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
          borderTopWidth: 1,
        },
      ]}
    >
      <View style={styles.cardHeaderRow}>
        <IosIconTile icon="trending-down-outline" bg="#007AFF" size={34} iconSize={18} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Sag & Ground Clearance Estimator
          </Text>
          <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
            D = (w × L²) / (8 × T) · Quick field estimate only
          </Text>
        </View>
      </View>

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

      <View
        style={[
          styles.resultBox,
          {
            backgroundColor: colors.isDark ? '#0F1A2E' : '#F2F2F7',
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>EST. SAG</Text>
          <View style={styles.resValueRow}>
            <Text style={[styles.resVal, { color: colors.primary }]}>
              {sagM > 0 ? sagM.toFixed(2) : '—'}
            </Text>
            {sagM > 0 && (
              <View style={[styles.unitPill, { backgroundColor: colors.infoSoft }]}>
                <Text style={[styles.unitPillText, { color: colors.primary }]}>m</Text>
              </View>
            )}
          </View>
        </View>
        <View style={[styles.resDivider, { backgroundColor: colors.border }]} />
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>MID-SPAN CLEARANCE</Text>
          <View style={styles.resValueRow}>
            <Text
              style={[
                styles.resVal,
                { color: clearanceM > 0 ? (clearanceOk ? colors.success : colors.warning) : colors.textMuted },
              ]}
            >
              {clearanceM > 0 ? clearanceM.toFixed(2) : '—'}
            </Text>
            {clearanceM > 0 && (
              <View
                style={[
                  styles.unitPill,
                  { backgroundColor: clearanceOk ? colors.successSoft : colors.warningSoft },
                ]}
              >
                <Text
                  style={[
                    styles.unitPillText,
                    { color: clearanceOk ? colors.success : colors.warning },
                  ]}
                >
                  m
                </Text>
              </View>
            )}
          </View>
          {clearanceM > 0 && (
            <Text
              style={[
                styles.resSubHint,
                { color: clearanceOk ? colors.success : colors.warning },
              ]}
            >
              {clearanceOk ? '≥ 8.8 m Safe' : '< 8.8 m Check'}
            </Text>
          )}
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
  const isZone1 = pctA <= 85;
  const isZone2 = pctA > 85 && pctA <= 120;
  const zoneHint = isZone1
    ? 'Likely Zone-1 (from End-A)'
    : isZone2
      ? 'Likely Zone-2 (from End-A)'
      : 'Check inputs';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
          borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
          borderTopWidth: 1,
        },
      ]}
    >
      <View style={styles.cardHeaderRow}>
        <IosIconTile icon="swap-horizontal-outline" bg="#5856D6" size={34} iconSize={18} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            End-A / End-B Distance & Zone Reach
          </Text>
          <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
            Instant TWFL reference conversion & Zone-1/2 hint
          </Text>
        </View>
      </View>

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

      <View
        style={[
          styles.resultBox,
          {
            backgroundColor: colors.isDark ? '#0F1A2E' : '#F2F2F7',
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>FROM END-B</Text>
          <View style={styles.resValueRow}>
            <Text style={[styles.resVal, { color: colors.text }]}>
              {total > 0 && fromA <= total ? fromB.toFixed(2) : '—'}
            </Text>
            {total > 0 && fromA <= total && (
              <View style={[styles.unitPill, { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[styles.unitPillText, { color: colors.textSecondary }]}>km</Text>
              </View>
            )}
          </View>
        </View>
        <View style={[styles.resDivider, { backgroundColor: colors.border }]} />
        <View style={styles.resCol}>
          <Text style={[styles.resLabel, { color: colors.textMuted }]}>% FROM END-A</Text>
          <View style={styles.resValueRow}>
            <Text style={[styles.resVal, { color: colors.primary }]}>
              {total > 0 ? pctA.toFixed(1) : '—'}
            </Text>
            {total > 0 && (
              <View style={[styles.unitPill, { backgroundColor: colors.infoSoft }]}>
                <Text style={[styles.unitPillText, { color: colors.primary }]}>%</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {total > 0 && fromA >= 0 && (
        <View
          style={[
            styles.zoneBanner,
            {
              backgroundColor: isZone1
                ? colors.successSoft
                : isZone2
                  ? colors.warningSoft
                  : colors.dangerSoft,
              borderColor: isZone1
                ? colors.success
                : isZone2
                  ? colors.warning
                  : colors.danger,
            },
          ]}
        >
          <Ionicons
            name={isZone1 ? 'checkmark-circle-outline' : 'information-circle-outline'}
            size={15}
            color={isZone1 ? colors.success : isZone2 ? colors.warning : colors.danger}
          />
          <Text style={[styles.zoneNote, { color: colors.text }]}>
            {zoneHint} · Typical Zone-1 setting: 80–85%
          </Text>
        </View>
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
  const parsedLiveOhm = Number.parseFloat(ohmText.replace(',', '.'));
  const hasLiveOhm = Number.isFinite(parsedLiveOhm) && parsedLiveOhm >= 0 && ohmText.trim() !== '';
  const liveStatus = hasLiveOhm ? getEarthStatus(parsedLiveOhm, colors.isDark) : null;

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
        {
          backgroundColor: colors.surface,
          borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
          borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
          borderTopWidth: 1,
        },
      ]}
    >
      <View style={styles.rowBetween}>
        <View style={styles.cardHeaderRowInline}>
          <IosIconTile icon="analytics-outline" bg="#34C759" size={34} iconSize={18} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Tower Earth Resistance Log (Ω)
            </Text>
            <Text style={[styles.cardSub, { color: colors.textMuted, marginBottom: 0 }]}>
              ≤1Ω Excellent · ≤2Ω Good · &gt;2Ω Check
            </Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={handleExport}
          accessibilityLabel="Share earth resistance CSV"
          style={[
            styles.shareIconBtn,
            { backgroundColor: colors.bg, borderColor: colors.border },
          ]}
        >
          <Ionicons name="share-outline" size={18} color={colors.primary} />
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
            placeholder="e.g. 1.4"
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

      {liveStatus && (
        <View
          style={[
            styles.livePreviewBox,
            { backgroundColor: liveStatus.bg, borderColor: liveStatus.border },
          ]}
        >
          <View style={styles.resValueRow}>
            <Text style={[styles.livePreviewNum, { color: liveStatus.color }]}>
              {parsedLiveOhm.toFixed(2)}
            </Text>
            <View
              style={[
                styles.unitPill,
                { backgroundColor: colors.isDark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.75)' },
              ]}
            >
              <Text style={[styles.unitPillText, { color: liveStatus.color }]}>Ω</Text>
            </View>
          </View>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: colors.isDark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.85)',
                borderColor: liveStatus.border,
              },
            ]}
          >
            <Ionicons name={liveStatus.icon} size={13} color={liveStatus.color} />
            <Text style={[styles.statusBadgeText, { color: liveStatus.color }]}>
              {liveStatus.label}
            </Text>
          </View>
        </View>
      )}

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
            marginBottom: 10,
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
        const status = getEarthStatus(r.resistanceOhm, colors.isDark);
        const overLimit = r.resistanceOhm > threshold;
        const accentColor = overLimit ? colors.danger : status.color;
        const bgColor = overLimit ? colors.dangerSoft : status.bg;
        const borderColor = overLimit ? colors.danger : status.border;
        return (
          <View
            key={r.id}
            style={[
              styles.readingRow,
              {
                backgroundColor: bgColor,
                borderColor,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <View style={styles.readingTopRow}>
                <Text style={[styles.readingLoc, { color: colors.text }]}>
                  Loc {r.locNo}
                </Text>
                <View style={styles.readingValGroup}>
                  <Text style={[styles.readingOhm, { color: accentColor }]}>
                    {r.resistanceOhm.toFixed(2)}
                  </Text>
                  <View
                    style={[
                      styles.miniUnitPill,
                      {
                        backgroundColor: colors.isDark
                          ? 'rgba(0,0,0,0.28)'
                          : 'rgba(255,255,255,0.75)',
                      },
                    ]}
                  >
                    <Text style={[styles.miniUnitText, { color: accentColor }]}>Ω</Text>
                  </View>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: colors.isDark
                        ? 'rgba(0,0,0,0.28)'
                        : 'rgba(255,255,255,0.85)',
                      borderColor,
                    },
                  ]}
                >
                  <Ionicons
                    name={overLimit ? 'alert-circle' : status.icon}
                    size={12}
                    color={accentColor}
                  />
                  <Text style={[styles.statusBadgeText, { color: accentColor }]}>
                    {overLimit ? `${status.label} · HIGH` : status.label}
                  </Text>
                </View>
              </View>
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
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={`Delete earth reading for Loc ${r.locNo}`}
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
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  cardHeaderRowInline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 8,
  },
  cardIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 11.5,
    marginTop: 2,
    marginBottom: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  shareIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    borderRadius: 18,
    borderCurve: 'continuous',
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
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 11,
    height: 42,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  resultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  resDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginHorizontal: 8,
  },
  resCol: {
    flex: 1,
    alignItems: 'center',
  },
  resLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  resValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  resVal: {
    fontSize: 25,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 28,
  },
  unitPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  unitPillText: {
    fontSize: 12,
    fontWeight: '900',
  },
  resSubHint: {
    fontSize: 11,
    fontWeight: '800',
    marginTop: 4,
  },
  zoneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 10,
  },
  zoneNote: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  livePreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  livePreviewNum: {
    fontSize: 23,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: 14,
    borderCurve: 'continuous',
    marginBottom: 10,
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 10,
    marginTop: 7,
    gap: 8,
  },
  readingTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  readingLoc: {
    fontSize: 14,
    fontWeight: '900',
  },
  readingValGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  readingOhm: {
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  miniUnitPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
  },
  miniUnitText: {
    fontSize: 10.5,
    fontWeight: '900',
  },
  readingSub: {
    fontSize: 11.5,
    marginTop: 3,
  },
});
