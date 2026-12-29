import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/src/context/ThemeContext';
import {
  addSurveyTowerToLine,
  createEmptyLine,
  updateTowerFull,
} from '@/src/db/database';
import {
  CircuitType,
  FeatureCategory,
  LatLng,
  Tower,
  TransmissionLine,
  VoltageClass,
} from '@/src/types/grid';
import { fetchFreeElevationM } from '@/src/utils/geo';

const VOLTAGES: { cls: VoltageClass; label: string }[] = [
  { cls: 'HVDC', label: '±800kV HVDC' },
  { cls: '765kV', label: '765kV' },
  { cls: '400kV', label: '400kV' },
  { cls: '220kV', label: '220kV' },
  { cls: '132kV', label: '132kV' },
];
const CIRCUITS: CircuitType[] = ['S/C', 'D/C', 'M/C', 'LILO', 'HVDC'];
const CATEGORIES: {
  key: FeatureCategory;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
}[] = [
  { key: 'tower', label: 'Tower Pin', icon: 'radio-button-on', tint: '#0284C7' },
  { key: 'angle_point', label: 'Angle Diamond', icon: 'git-commit', tint: '#7C3AED' },
  { key: 'substation', label: 'Substation Sq', icon: 'business', tint: '#0F172A' },
  { key: 'crossing', label: 'Crossing Sign', icon: 'warning', tint: '#D97706' },
];
const TOWER_TYPES = ['DA', 'DB', 'DC', 'DD', 'DE', 'DDA', 'DDB', 'DDC', 'PA', 'PB', 'Gantry'];
const EXTENSIONS = ['+0 m', '+3 m', '+6 m', '+9 m', '+12 m', '+15 m', '+18 m', '+25 m'];
const FOUNDATIONS = ['Normal Dry', 'Wet', 'PS', 'FS', 'BC', 'Rocky', 'Pile', 'DFR'];
const CROSSING_PRESETS = ['NH/Highway', 'SH/Road', 'Railway', 'River', 'Canal', 'Power Line', 'Forest', 'Village'];
const INSULATOR_TYPES = ['Single I', 'Double I', 'V-String', 'Tension Single', 'Tension Double', 'Polymer', 'Porcelain'];
const EARTHING_TYPES = ['Pipe Earthing', 'Counterpoise', 'Strip/Mat', 'Normal Pit'];

interface SurveyModalProps {
  visible: boolean;
  onClose: () => void;
  coord: LatLng | null;
  editingTower?: Tower | null;
  lines: TransmissionLine[];
  activeLineId: string;
  onSelectActiveLine: (lineId: string) => void;
  onSaved: (lineId: string, towerId: string, towerName: string) => Promise<void>;
}

export function SurveyModal({
  visible,
  onClose,
  coord,
  editingTower,
  lines,
  activeLineId,
  onSelectActiveLine,
  onSaved,
}: SurveyModalProps) {
  const { colors } = useTheme();
  const isEditing = Boolean(editingTower);

  const [creatingNewLine, setCreatingNewLine] = useState(false);
  const [newLineName, setNewLineName] = useState('');
  const [voltageIdx, setVoltageIdx] = useState(2);
  const [circuit, setCircuit] = useState<CircuitType>('D/C');

  const [category, setCategory] = useState<FeatureCategory>('tower');
  const [locNo, setLocNo] = useState('1/0');
  const [displayName, setDisplayName] = useState('');
  const [latText, setLatText] = useState('');
  const [lngText, setLngText] = useState('');
  const [elevText, setElevText] = useState('');
  const [towerType, setTowerType] = useState('DA');
  const [extension, setExtension] = useState('+0 m');
  const [deviationAngle, setDeviationAngle] = useState('');
  const [foundation, setFoundation] = useState('');
  const [crossings, setCrossings] = useState('');
  const [substationEnd, setSubstationEnd] = useState('');
  const [insulatorType, setInsulatorType] = useState('');
  const [earthingType, setEarthingType] = useState('');
  const [approachNote, setApproachNote] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [rlLoading, setRlLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (editingTower) {
      setCreatingNewLine(false);
      setCategory(editingTower.category || 'tower');
      setLocNo(editingTower.locNo || '');
      setDisplayName(editingTower.name || '');
      setLatText(editingTower.latitude.toFixed(6));
      setLngText(editingTower.longitude.toFixed(6));
      setElevText(
        editingTower.elevationM !== null ? editingTower.elevationM.toFixed(1) : ''
      );
      setTowerType(editingTower.towerType || '');
      setExtension(editingTower.extension || '');
      setDeviationAngle(editingTower.deviationAngle || '');
      setFoundation(editingTower.foundationType || '');
      setCrossings(editingTower.crossings || '');
      setSubstationEnd(editingTower.substationEnd || '');
      setInsulatorType(
        editingTower.attributes.find((a) => /insulator/i.test(a.key))?.value || ''
      );
      setEarthingType(
        editingTower.attributes.find((a) => /earthing/i.test(a.key))?.value || ''
      );
      setApproachNote(
        editingTower.attributes.find((a) => /approach/i.test(a.key))?.value || ''
      );
      setNotes(editingTower.descriptionClean || '');
      return;
    }

    setCreatingNewLine(lines.length === 0);
    const activeLine = lines.find((l) => l.id === activeLineId) || lines[0];
    if (activeLine) {
      if (!activeLineId) onSelectActiveLine(activeLine.id);
      setLocNo(`${activeLine.towerCount + 1}/0`);
    } else {
      setLocNo('1/0');
    }
    setCategory('tower');
    setDisplayName('');
    setLatText(coord ? coord.latitude.toFixed(6) : '');
    setLngText(coord ? coord.longitude.toFixed(6) : '');
    setElevText('');
    setTowerType('DA');
    setExtension('+0 m');
    setDeviationAngle('');
    setFoundation('');
    setCrossings('');
    setSubstationEnd('');
    setInsulatorType('');
    setEarthingType('');
    setApproachNote('');
    setNotes('');
  }, [visible, editingTower, coord, lines.length, activeLineId]);

  if (!visible) return null;

  const handleUseMyGps = async () => {
    setGpsLoading(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Needed', 'Grant location access to capture GPS coordinates.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setLatText(pos.coords.latitude.toFixed(6));
      setLngText(pos.coords.longitude.toFixed(6));
    } catch {
      Alert.alert('GPS Unavailable', 'Ensure device GPS is turned on.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleFetchRl = async () => {
    const lat = Number.parseFloat(latText);
    const lng = Number.parseFloat(lngText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      Alert.alert('Coordinates Needed', 'Enter valid latitude & longitude first.');
      return;
    }
    setRlLoading(true);
    try {
      const rl = await fetchFreeElevationM({ latitude: lat, longitude: lng });
      setElevText(rl.toFixed(1));
    } catch (err: any) {
      Alert.alert('Elevation Lookup', err?.message || 'Unable to fetch RL offline.');
    } finally {
      setRlLoading(false);
    }
  };

  const handleSave = async () => {
    const lat = Number.parseFloat(latText);
    const lng = Number.parseFloat(lngText);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      Alert.alert('Invalid Coordinates', 'Please enter valid Latitude (-90..90) and Longitude (-180..180).');
      return;
    }
    if (!locNo.trim()) {
      Alert.alert('Tower Number Needed', 'Enter a Tower Loc No. or Substation Name.');
      return;
    }

    const elevParsed = elevText.trim() ? Number.parseFloat(elevText) : Number.NaN;
    const elevVal = Number.isFinite(elevParsed) ? elevParsed : null;

    setSaving(true);
    try {
      if (editingTower) {
        const updated = await updateTowerFull(editingTower.id, {
          locNo: locNo.trim(),
          name: displayName.trim() || (category === 'substation' ? locNo.trim() : `Loc ${locNo.trim()}`),
          category,
          latitude: lat,
          longitude: lng,
          elevationM: elevVal,
          towerType: towerType.trim(),
          extension: extension.trim(),
          deviationAngle: deviationAngle.trim(),
          foundationType: foundation.trim(),
          crossings: crossings.trim(),
          substationEnd: substationEnd.trim(),
          descriptionClean: notes.trim(),
          extraAttrs: [
            { key: 'Insulator / Hardware', value: insulatorType.trim() },
            { key: 'Earthing Type', value: earthingType.trim() },
            { key: 'Approach / Access', value: approachNote.trim() },
          ],
        });
        if (updated) {
          await onSaved(updated.lineId, updated.id, updated.name);
        }
        onClose();
        return;
      }

      let targetLineId = activeLineId;
      if (creatingNewLine || !targetLineId) {
        if (!newLineName.trim()) {
          Alert.alert('Line Name Needed', 'Enter a name for your new transmission line.');
          setSaving(false);
          return;
        }
        const v = VOLTAGES[voltageIdx];
        const created = await createEmptyLine({
          name: newLineName.trim(),
          voltageClass: v.cls,
          voltageLabel: v.label,
          circuitType: circuit,
        });
        targetLineId = created.id;
        onSelectActiveLine(created.id);
        setNewLineName('');
        setCreatingNewLine(false);
      }

      const savedTower = await addSurveyTowerToLine({
        lineId: targetLineId,
        locNo: locNo.trim(),
        name: displayName.trim() || (category === 'substation' ? locNo.trim() : `Loc ${locNo.trim()}`),
        latitude: lat,
        longitude: lng,
        elevationM: elevVal,
        towerType: towerType.trim(),
        extension: extension.trim(),
        foundationType: foundation.trim(),
        crossings: crossings.trim(),
        category,
      });

      // Always persist extra POWERGRID engineering attributes
      if (
        deviationAngle.trim() ||
        substationEnd.trim() ||
        notes.trim() ||
        insulatorType.trim() ||
        earthingType.trim() ||
        approachNote.trim()
      ) {
        await updateTowerFull(savedTower.id, {
          locNo: savedTower.locNo,
          name: savedTower.name,
          category,
          latitude: lat,
          longitude: lng,
          elevationM: elevVal,
          towerType: towerType.trim(),
          extension: extension.trim(),
          deviationAngle: deviationAngle.trim(),
          foundationType: foundation.trim(),
          crossings: crossings.trim(),
          substationEnd: substationEnd.trim(),
          descriptionClean: notes.trim(),
          extraAttrs: [
            { key: 'Insulator / Hardware', value: insulatorType.trim() },
            { key: 'Earthing Type', value: earthingType.trim() },
            { key: 'Approach / Access', value: approachNote.trim() },
          ],
        });
      }

      await onSaved(targetLineId, savedTower.id, savedTower.name);
      onClose();
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save tower.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View
              style={[
                styles.iconBox,
                { backgroundColor: isEditing ? colors.infoSoft : colors.successSoft },
              ]}
            >
              <Ionicons
                name={isEditing ? 'create' : 'add-circle'}
                size={22}
                color={isEditing ? colors.primary : colors.success}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                {isEditing ? `Edit Tower · ${editingTower?.locNo}` : 'Add Tower / Self-Map Line'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Auto-updates spans, chainage (km) & corridor line
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {!isEditing && (
              <>
                <View style={styles.modeRow}>
                  <TouchableOpacity
                    onPress={() => setCreatingNewLine(false)}
                    disabled={lines.length === 0}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: !creatingNewLine ? colors.primary : colors.bg,
                        borderColor: !creatingNewLine ? colors.primary : colors.border,
                        opacity: lines.length === 0 ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        { color: !creatingNewLine ? colors.primaryText : colors.text },
                      ]}
                    >
                      Add to Existing Line
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setCreatingNewLine(true)}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: creatingNewLine ? colors.primary : colors.bg,
                        borderColor: creatingNewLine ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        { color: creatingNewLine ? colors.primaryText : colors.text },
                      ]}
                    >
                      + Create New Line
                    </Text>
                  </TouchableOpacity>
                </View>

                {creatingNewLine ? (
                  <View
                    style={[
                      styles.box,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.label, { color: colors.textMuted }]}>
                      NEW LINE NAME
                    </Text>
                    <TextInput
                      value={newLineName}
                      onChangeText={setNewLineName}
                      placeholder="e.g. Meerut - Khatauli 400kV D/C"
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
                    <Text style={[styles.label, { color: colors.textMuted }]}>VOLTAGE</Text>
                    <View style={styles.chipWrap}>
                      {VOLTAGES.map((v, i) => (
                        <TouchableOpacity
                          key={v.label}
                          onPress={() => setVoltageIdx(i)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: voltageIdx === i ? colors.primary : colors.surface,
                              borderColor: voltageIdx === i ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: voltageIdx === i ? colors.primaryText : colors.text },
                            ]}
                          >
                            {v.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <Text style={[styles.label, { color: colors.textMuted }]}>CIRCUIT</Text>
                    <View style={styles.chipWrap}>
                      {CIRCUITS.map((c) => (
                        <TouchableOpacity
                          key={c}
                          onPress={() => setCircuit(c)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: circuit === c ? colors.primary : colors.surface,
                              borderColor: circuit === c ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: circuit === c ? colors.primaryText : colors.text },
                            ]}
                          >
                            {c}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ) : (
                  <>
                    <Text style={[styles.label, { color: colors.textMuted }]}>
                      SELECT LINE
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRow}
                    >
                      {lines.map((l) => {
                        const active = l.id === activeLineId;
                        return (
                          <TouchableOpacity
                            key={l.id}
                            onPress={() => {
                              onSelectActiveLine(l.id);
                              setLocNo(`${l.towerCount + 1}/0`);
                            }}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: active ? `${l.color}22` : colors.bg,
                                borderColor: active ? l.color : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={[styles.chipText, { color: active ? l.color : colors.text }]}
                            >
                              {l.voltageLabel} · {l.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </>
                )}
              </>
            )}

            <Text style={[styles.label, { color: colors.textMuted }]}>
              MAPPING SIGN / MARKER SYMBOL
            </Text>
            <View style={styles.chipWrap}>
              {CATEGORIES.map((c) => {
                const active = category === c.key;
                return (
                  <TouchableOpacity
                    key={c.key}
                    onPress={() => setCategory(c.key)}
                    style={[
                      styles.chip,
                      {
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        backgroundColor: active ? c.tint : colors.bg,
                        borderColor: active ? '#FDE047' : colors.border,
                      },
                    ]}
                  >
                    <Ionicons name={c.icon} size={14} color={active ? '#FFFFFF' : c.tint} />
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textMuted }]}>
                  LOC NO. / NUMBER
                </Text>
                <TextInput
                  value={locNo}
                  onChangeText={setLocNo}
                  placeholder="42/0, 42A, AP-12"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
              <View style={{ flex: 1.2 }}>
                <Text style={[styles.label, { color: colors.textMuted }]}>
                  FULL DISPLAY NAME
                </Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Optional full label"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.label, { color: colors.textMuted }]}>
                COORDINATES (LAT / LNG)
              </Text>
              <TouchableOpacity
                onPress={handleUseMyGps}
                disabled={gpsLoading}
                style={[styles.miniAction, { backgroundColor: colors.successSoft }]}
              >
                {gpsLoading ? (
                  <ActivityIndicator size="small" color={colors.success} />
                ) : (
                  <Ionicons name="locate" size={14} color={colors.success} />
                )}
                <Text style={[styles.miniActionText, { color: colors.success }]}>
                  Use My GPS
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.row2}>
              <TextInput
                value={latText}
                onChangeText={setLatText}
                placeholder="Latitude"
                placeholderTextColor={colors.textMuted}
                keyboardType="numbers-and-punctuation"
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TextInput
                value={lngText}
                onChangeText={setLngText}
                placeholder="Longitude"
                placeholderTextColor={colors.textMuted}
                keyboardType="numbers-and-punctuation"
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                ]}
              />
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.label, { color: colors.textMuted }]}>
                ELEVATION / RL (m)
              </Text>
              <TouchableOpacity
                onPress={handleFetchRl}
                disabled={rlLoading}
                style={[styles.miniAction, { backgroundColor: colors.warningSoft }]}
              >
                {rlLoading ? (
                  <ActivityIndicator size="small" color={colors.warning} />
                ) : (
                  <Ionicons name="trending-up" size={14} color={colors.warning} />
                )}
                <Text style={[styles.miniActionText, { color: colors.warning }]}>Get RL</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              value={elevText}
              onChangeText={setElevText}
              placeholder="e.g. 226.4"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
              ]}
            />

            <Text style={[styles.label, { color: colors.textMuted }]}>TOWER TYPE</Text>
            <View style={styles.chipWrap}>
              {TOWER_TYPES.map((tt) => (
                <TouchableOpacity
                  key={tt}
                  onPress={() => setTowerType(tt)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: towerType === tt ? colors.primary : colors.bg,
                      borderColor: towerType === tt ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: towerType === tt ? colors.primaryText : colors.text },
                    ]}
                  >
                    {tt}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              value={towerType}
              onChangeText={setTowerType}
              placeholder="Or type custom tower type (e.g. DC Suspension / Transposition)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text, marginTop: 6 },
              ]}
            />

            <Text style={[styles.label, { color: colors.textMuted }]}>BODY EXTENSION</Text>
            <View style={styles.chipWrap}>
              {EXTENSIONS.map((ex) => (
                <TouchableOpacity
                  key={ex}
                  onPress={() => setExtension(ex)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: extension === ex ? colors.primary : colors.bg,
                      borderColor: extension === ex ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: extension === ex ? colors.primaryText : colors.text },
                    ]}
                  >
                    {ex}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textMuted }]}>FOUNDATION / SOIL</Text>
            <View style={styles.chipWrap}>
              {FOUNDATIONS.map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => setFoundation(f)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: foundation === f ? colors.primary : colors.bg,
                      borderColor: foundation === f ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: foundation === f ? colors.primaryText : colors.text },
                    ]}
                  >
                    {f}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={[styles.row2, { marginTop: 10 }]}>
              <TextInput
                value={deviationAngle}
                onChangeText={setDeviationAngle}
                placeholder="Deviation Angle (e.g. 12° 30')"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                ]}
              />
              <TextInput
                value={substationEnd}
                onChangeText={setSubstationEnd}
                placeholder="Substation End"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                ]}
              />
            </View>

            <Text style={[styles.label, { color: colors.textMuted }]}>
              INSULATOR / HARDWARE STRING
            </Text>
            <View style={styles.chipWrap}>
              {INSULATOR_TYPES.map((ins) => (
                <TouchableOpacity
                  key={ins}
                  onPress={() => setInsulatorType(ins)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: insulatorType === ins ? colors.primary : colors.bg,
                      borderColor: insulatorType === ins ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: insulatorType === ins ? colors.primaryText : colors.text },
                    ]}
                  >
                    {ins}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textMuted }]}>EARTHING TYPE</Text>
            <View style={styles.chipWrap}>
              {EARTHING_TYPES.map((et) => (
                <TouchableOpacity
                  key={et}
                  onPress={() => setEarthingType(et)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: earthingType === et ? colors.primary : colors.bg,
                      borderColor: earthingType === et ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: earthingType === et ? colors.primaryText : colors.text },
                    ]}
                  >
                    {et}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textMuted }]}>
              CROSSINGS (TAP TO ADD)
            </Text>
            <View style={styles.chipWrap}>
              {CROSSING_PRESETS.map((cp) => {
                const active = crossings.toLowerCase().includes(cp.toLowerCase());
                return (
                  <TouchableOpacity
                    key={cp}
                    onPress={() => {
                      if (active) {
                        const list = crossings
                          .split(',')
                          .map((s) => s.trim())
                          .filter((s) => s && s.toLowerCase() !== cp.toLowerCase());
                        setCrossings(list.join(', '));
                      } else {
                        setCrossings(crossings.trim() ? `${crossings.trim()}, ${cp}` : cp);
                      }
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? '#D97706' : colors.bg,
                        borderColor: active ? '#FDE047' : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {cp}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              value={crossings}
              onChangeText={setCrossings}
              placeholder="Or type custom crossings"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text, marginTop: 6 },
              ]}
            />
            <TextInput
              value={approachNote}
              onChangeText={setApproachNote}
              placeholder="Approach / Access Road (e.g. 200m track from SH-14)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text, marginTop: 8 },
              ]}
            />
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Additional field notes / remarks"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.input,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.border,
                  color: colors.text,
                  marginTop: 8,
                  height: 64,
                  textAlignVertical: 'top',
                  paddingTop: 10,
                },
              ]}
            />

            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={[
                styles.saveBtn,
                { backgroundColor: isEditing ? colors.primary : '#059669' },
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
                  <Text style={styles.saveText}>
                    {isEditing ? 'Save Changes & Recalculate' : 'Save Tower & Connect Line'}
                  </Text>
                </>
              )}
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
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingBottom: 18,
  },
  handle: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  iconBox: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '900' },
  subtitle: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  closeBtn: { padding: 6 },
  body: { paddingHorizontal: 18, paddingBottom: 20 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { fontSize: 12.5, fontWeight: '800' },
  box: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  label: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginTop: 10, marginBottom: 5 },
  row2: { flexDirection: 'row', gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  miniAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  miniActionText: { fontSize: 11.5, fontWeight: '800' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    height: 40,
    fontSize: 13.5,
    fontWeight: '600',
  },
  chipRow: { gap: 7, paddingBottom: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '700' },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    marginTop: 14,
  },
  saveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
