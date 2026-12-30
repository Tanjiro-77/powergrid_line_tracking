import { useEffect, useState } from 'react';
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

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addSurveyTowerToLine,
  createEmptyLine,
  getTowersForLine,
  updateTowerFull,
} from '@/src/db/database';
import {
  CircuitType,
  FeatureCategory,
  LatLng,
  MetadataEntry,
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
  { key: 'tower', label: 'Tower Pin', icon: 'radio-button-on', tint: '#007AFF' },
  { key: 'angle_point', label: 'Angle Diamond', icon: 'git-commit', tint: '#AF52DE' },
  { key: 'substation', label: 'Substation Sq', icon: 'business', tint: '#1C1C1E' },
  { key: 'crossing', label: 'Crossing Sign', icon: 'warning', tint: '#FF9500' },
];
const SIMPLE_CATEGORIES: {
  key: FeatureCategory;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
}[] = [
  { key: 'tower', label: 'Tower', icon: 'radio-button-on', tint: '#007AFF' },
  { key: 'angle_point', label: 'Angle', icon: 'git-commit', tint: '#AF52DE' },
  { key: 'substation', label: 'Substation', icon: 'business', tint: '#1C1C1E' },
  { key: 'crossing', label: 'Crossing', icon: 'warning', tint: '#FF9500' },
];
const QUICK_TOWER_TYPES = ['DA', 'DB', 'DC', 'DD'] as const;
const TOWER_TYPES = ['DA', 'DB', 'DC', 'DD', 'DE', 'DDA', 'DDB', 'DDC', 'PA', 'PB', 'Gantry'];
const EXTENSIONS = ['+0 m', '+3 m', '+6 m', '+9 m', '+12 m', '+15 m', '+18 m', '+25 m'];
const FOUNDATIONS = ['Normal Dry', 'Wet', 'PS', 'FS', 'BC', 'Rocky', 'Pile', 'DFR'];
const CROSSING_PRESETS = ['NH/Highway', 'SH/Road', 'Railway', 'River', 'Canal', 'Power Line', 'Forest', 'Village'];
const INSULATOR_TYPES = ['Single I', 'Double I', 'V-String', 'Tension Single', 'Tension Double', 'Polymer', 'Porcelain'];
const EARTHING_TYPES = ['Pipe Earthing', 'Counterpoise', 'Strip/Mat', 'Normal Pit'];

const STANDARD_ATTR_KEYS = new Set([
  'loc no.',
  'tower type',
  'extension',
  'deviation angle',
  'foundation / soil',
  'foundation',
  'crossings',
  'substation end',
  'elevation / rl (m)',
  'notes',
  'insulator / hardware',
  'earthing type',
  'approach / access',
]);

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
  const { settings } = useSettings();
  const isEditing = Boolean(editingTower);

  const [simpleMode, setSimpleMode] = useState<boolean>(settings.simpleAddTower);
  const [showManualCoords, setShowManualCoords] = useState(false);

  const [creatingNewLine, setCreatingNewLine] = useState(false);
  const [newLineName, setNewLineName] = useState('');
  const [newEndA, setNewEndA] = useState('');
  const [newEndB, setNewEndB] = useState('');
  const [voltageIdx, setVoltageIdx] = useState(2);
  const [circuit, setCircuit] = useState<CircuitType>('D/C');

  const [insertPosition, setInsertPosition] = useState<'end' | 'start' | 'after'>('end');
  const [afterTowerId, setAfterTowerId] = useState('');
  const [existingLineTowers, setExistingLineTowers] = useState<Tower[]>([]);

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
  const [customFields, setCustomFields] = useState<MetadataEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [rlLoading, setRlLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSimpleMode(settings.simpleAddTower);
    setShowManualCoords(false);
  }, [visible, settings.simpleAddTower]);

  useEffect(() => {
    if (!visible || isEditing || creatingNewLine || !activeLineId) {
      setExistingLineTowers([]);
      return;
    }
    getTowersForLine(activeLineId)
      .then((list) => {
        setExistingLineTowers(list);
        if (list.length > 0 && !afterTowerId) {
          setAfterTowerId(list[list.length - 1].id);
        }
      })
      .catch(() => setExistingLineTowers([]));
  }, [visible, isEditing, creatingNewLine, activeLineId]);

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
      setCustomFields(
        editingTower.attributes.filter(
          (a) => a.key && !STANDARD_ATTR_KEYS.has(a.key.trim().toLowerCase())
        )
      );
      return;
    }

    setCreatingNewLine(lines.length === 0);
    setInsertPosition('end');
    setAfterTowerId('');
    setNewEndA('');
    setNewEndB('');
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
    setCustomFields([]);
  }, [visible, editingTower?.id, coord?.latitude, coord?.longitude]);

  if (!visible) return null;

  const editingLine = editingTower
    ? lines.find((l) => l.id === editingTower.lineId)
    : undefined;
  const activeLine = lines.find((l) => l.id === activeLineId);
  const afterTower = existingLineTowers.find((t) => t.id === afterTowerId);
  const parsedLat = Number.parseFloat(latText);
  const parsedLng = Number.parseFloat(lngText);
  const hasValidCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const saveLabel = simpleMode
    ? isEditing
      ? `Save Tower (${locNo.trim() || editingTower?.locNo || 'Edit'})`
      : creatingNewLine
        ? 'Create Line & Save Tower'
        : 'Save Tower'
    : isEditing
      ? `Save Changes (${locNo.trim() || editingTower?.locNo || 'Tower'})`
      : creatingNewLine
        ? 'Create Line & Save Tower'
        : insertPosition === 'start'
          ? 'Insert Tower at Start'
          : insertPosition === 'after' && afterTower
            ? `Insert After ${afterTower.locNo || afterTower.name}`
            : 'Add Tower to Line';

  const saveSubLabel = isEditing
    ? 'Updates marker & recalculates adjacent spans'
    : creatingNewLine
      ? 'Starts a new corridor with this first location'
      : insertPosition === 'end'
        ? activeLine
          ? `Appends to ${activeLine.name} & updates chainage`
          : 'Connects to line & recalculates spans'
        : 'Re-sequences line & updates spans automatically';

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
    const extraAttrs: MetadataEntry[] = [
      { key: 'Insulator / Hardware', value: insulatorType.trim() },
      { key: 'Earthing Type', value: earthingType.trim() },
      { key: 'Approach / Access', value: approachNote.trim() },
      ...customFields
        .filter((f) => f.key.trim() && f.value.trim())
        .map((f) => ({ key: f.key.trim(), value: f.value.trim() })),
    ];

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
          extraAttrs,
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
          endAName: newEndA.trim() || undefined,
          endBName: newEndB.trim() || undefined,
        });
        targetLineId = created.id;
        onSelectActiveLine(created.id);
        setNewLineName('');
        setNewEndA('');
        setNewEndB('');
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
        deviationAngle: deviationAngle.trim(),
        foundationType: foundation.trim(),
        crossings: crossings.trim(),
        substationEnd: substationEnd.trim(),
        descriptionClean: notes.trim(),
        extraAttrs,
        category,
        insertPosition: creatingNewLine ? 'end' : insertPosition,
        afterTowerId: insertPosition === 'after' ? afterTowerId : undefined,
      });

      await onSaved(targetLineId, savedTower.id, savedTower.name);
      onClose();
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save tower.');
    } finally {
      setSaving(false);
    }
  };

  const renderSectionCard = (
    step: number,
    title: string,
    hint: string,
    icon: keyof typeof Ionicons.glyphMap,
    accent: string,
    children: React.ReactNode
  ) => (
    <View
      style={[
        styles.sectionCard,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={[styles.sectionHeader, { borderBottomColor: colors.separator }]}>
        <View style={[styles.stepBadge, { backgroundColor: `${accent}20` }]}>
          <Text style={[styles.stepBadgeText, { color: accent }]}>{step}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name={icon} size={14} color={accent} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
          </View>
          <Text style={[styles.sectionHint, { color: colors.textMuted }]}>{hint}</Text>
        </View>
      </View>
      <View style={styles.sectionContent}>{children}</View>
    </View>
  );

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
          <GlassGrabber />
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <BrandLogo size={34} />
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                  {isEditing ? `Edit Tower · ${editingTower?.locNo}` : 'Add Tower / Self-Map'}
                </Text>
                <View
                  style={[
                    styles.modeBadge,
                    { backgroundColor: isEditing ? colors.infoSoft : colors.successSoft },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeBadgeText,
                      { color: isEditing ? colors.primary : colors.success },
                    ]}
                  >
                    {isEditing ? 'EDITING' : creatingNewLine ? 'NEW LINE' : 'ADD / INSERT'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Auto-updates spans, chainage (km) & corridor line
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.segmentedWrap,
              {
                backgroundColor: colors.bg,
                borderBottomColor: colors.separator,
              },
            ]}
          >
            <View
              style={[
                styles.segmentedTrack,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <TouchableOpacity
                onPress={() => setSimpleMode(true)}
                activeOpacity={0.85}
                style={[
                  styles.segmentedPill,
                  simpleMode && { backgroundColor: '#34C759' },
                ]}
              >
                <Ionicons
                  name="flash"
                  size={13.5}
                  color={simpleMode ? '#FFFFFF' : colors.textMuted}
                />
                <Text
                  style={[
                    styles.segmentedText,
                    { color: simpleMode ? '#FFFFFF' : colors.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  Simple (Fast)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setSimpleMode(false)}
                activeOpacity={0.85}
                style={[
                  styles.segmentedPill,
                  !simpleMode && { backgroundColor: colors.primary },
                ]}
              >
                <Ionicons
                  name="options"
                  size={13.5}
                  color={!simpleMode ? colors.primaryText : colors.textMuted}
                />
                <Text
                  style={[
                    styles.segmentedText,
                    { color: !simpleMode ? colors.primaryText : colors.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  All Specs (Pro)
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {simpleMode ? (
              <>
                {/* Step 1 — Line */}
                <View
                  style={[
                    styles.simpleCard,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.simpleStepHeader}>
                    <View style={[styles.stepBadge, { backgroundColor: `${colors.primary}20` }]}>
                      <Text style={[styles.stepBadgeText, { color: colors.primary }]}>1</Text>
                    </View>
                    <Text style={[styles.simpleStepTitle, { color: colors.text }]}>Line</Text>
                    {!isEditing && lines.length > 0 && creatingNewLine && (
                      <TouchableOpacity
                        onPress={() => setCreatingNewLine(false)}
                        style={[styles.inlineBackPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
                      >
                        <Text style={[styles.inlineBackText, { color: colors.primary }]}>
                          Pick Existing
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {isEditing ? (
                    <View
                      style={[
                        styles.lockedLineRow,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <View
                        style={[
                          styles.lineDot,
                          { backgroundColor: editingLine?.color || colors.primary },
                        ]}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.lockedLineName, { color: colors.text }]} numberOfLines={1}>
                          {editingLine ? editingLine.name : 'Assigned Line'}
                        </Text>
                        <Text style={[styles.lockedLineMeta, { color: colors.textMuted }]}>
                          {editingLine
                            ? `${editingLine.voltageLabel} · ${editingLine.towerCount} towers`
                            : 'Editing existing tower'}
                        </Text>
                      </View>
                      <Ionicons name="lock-closed-outline" size={15} color={colors.textMuted} />
                    </View>
                  ) : creatingNewLine ? (
                    <View style={styles.nestedGroup}>
                      <TextInput
                        value={newLineName}
                        onChangeText={setNewLineName}
                        placeholder="Line name (e.g. Meerut - Khatauli)"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.simpleInput,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                      <View style={[styles.chipWrap, { marginTop: 9 }]}>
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
                      <View style={[styles.chipWrap, { marginTop: 7 }]}>
                        {CIRCUITS.map((c) => (
                          <TouchableOpacity
                            key={c}
                            onPress={() => setCircuit(c)}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: circuit === c ? '#34C759' : colors.surface,
                                borderColor: circuit === c ? '#34C759' : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                { color: circuit === c ? '#FFFFFF' : colors.text },
                              ]}
                            >
                              {c}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.simpleLineScroll}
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
                            activeOpacity={0.85}
                            style={[
                              styles.simpleLineChip,
                              {
                                backgroundColor: active ? `${l.color}20` : colors.surface,
                                borderColor: active ? l.color : colors.border,
                              },
                            ]}
                          >
                            <View style={[styles.smallDot, { backgroundColor: l.color }]} />
                            <Text
                              style={[
                                styles.simpleLineChipText,
                                { color: active ? l.color : colors.text },
                              ]}
                              numberOfLines={1}
                            >
                              {l.name}
                            </Text>
                            <Text
                              style={[
                                styles.simpleLineVolt,
                                { color: active ? l.color : colors.textMuted },
                              ]}
                            >
                              {l.voltageLabel}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                      <TouchableOpacity
                        onPress={() => setCreatingNewLine(true)}
                        activeOpacity={0.85}
                        style={[
                          styles.newLinePill,
                          {
                            backgroundColor: colors.infoSoft,
                            borderColor: colors.primary,
                          },
                        ]}
                      >
                        <Ionicons name="add-circle" size={16} color={colors.primary} />
                        <Text style={[styles.newLinePillText, { color: colors.primary }]}>
                          + New Line
                        </Text>
                      </TouchableOpacity>
                    </ScrollView>
                  )}
                </View>

                {/* Step 2 — Tower No. & Sign */}
                <View
                  style={[
                    styles.simpleCard,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.simpleStepHeader}>
                    <View style={[styles.stepBadge, { backgroundColor: '#7C3AED22' }]}>
                      <Text style={[styles.stepBadgeText, { color: '#AF52DE' }]}>2</Text>
                    </View>
                    <Text style={[styles.simpleStepTitle, { color: colors.text }]}>
                      Tower No. & Sign
                    </Text>
                  </View>

                  <TextInput
                    value={locNo}
                    onChangeText={setLocNo}
                    placeholder="Loc No. (e.g. 42/0)"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.bigLocInput,
                      {
                        backgroundColor: colors.surface,
                        borderColor: locNo.trim() ? colors.border : colors.warning,
                        color: colors.text,
                      },
                    ]}
                  />

                  <View style={styles.symbolGrid}>
                    {SIMPLE_CATEGORIES.map((c) => {
                      const active = category === c.key;
                      return (
                        <TouchableOpacity
                          key={c.key}
                          onPress={() => setCategory(c.key)}
                          activeOpacity={0.85}
                          style={[
                            styles.symbolTile,
                            {
                              backgroundColor: active ? c.tint : colors.surface,
                              borderColor: active ? '#FDE047' : colors.border,
                            },
                          ]}
                        >
                          <Ionicons
                            name={c.icon}
                            size={20}
                            color={active ? '#FFFFFF' : c.tint}
                          />
                          <Text
                            style={[
                              styles.symbolTileLabel,
                              { color: active ? '#FFFFFF' : colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {c.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Step 3 — Location */}
                <View
                  style={[
                    styles.simpleCard,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.simpleStepHeader}>
                    <View style={[styles.stepBadge, { backgroundColor: '#05966922' }]}>
                      <Text style={[styles.stepBadgeText, { color: '#34C759' }]}>3</Text>
                    </View>
                    <Text style={[styles.simpleStepTitle, { color: colors.text }]}>Location</Text>
                  </View>

                  <View style={styles.gpsSplitRow}>
                    <TouchableOpacity
                      onPress={handleUseMyGps}
                      disabled={gpsLoading}
                      activeOpacity={0.85}
                      style={[
                        styles.bigGpsBtn,
                        {
                          backgroundColor: colors.successSoft,
                          borderColor: '#34C759',
                        },
                      ]}
                    >
                      {gpsLoading ? (
                        <ActivityIndicator size="small" color="#34C759" />
                      ) : (
                        <Ionicons name="locate" size={22} color="#34C759" />
                      )}
                      <Text style={styles.bigGpsText}>
                        {gpsLoading ? 'Getting GPS...' : 'Use My GPS'}
                      </Text>
                    </TouchableOpacity>

                    <View
                      style={[
                        styles.coordPreviewCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: hasValidCoords ? '#34C759' : colors.border,
                        },
                      ]}
                    >
                      <View style={styles.coordPreviewTop}>
                        <View style={styles.coordStatusRow}>
                          <Ionicons
                            name={hasValidCoords ? 'checkmark-circle' : 'location-outline'}
                            size={13}
                            color={hasValidCoords ? '#34C759' : colors.textMuted}
                          />
                          <Text
                            style={[
                              styles.coordStatusLabel,
                              { color: hasValidCoords ? '#34C759' : colors.textMuted },
                            ]}
                          >
                            {hasValidCoords ? 'Ready' : 'No GPS'}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => setShowManualCoords((prev) => !prev)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          style={[
                            styles.tinyEditPill,
                            {
                              backgroundColor: showManualCoords ? colors.primary : colors.bg,
                              borderColor: showManualCoords ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.tinyEditText,
                              { color: showManualCoords ? colors.primaryText : colors.primary },
                            ]}
                          >
                            {showManualCoords ? 'Done' : 'Edit'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      {hasValidCoords ? (
                        <Text
                          style={[styles.coordPreviewValues, { color: colors.text }]}
                          numberOfLines={2}
                        >
                          {parsedLat.toFixed(6)}{'\n'}
                          {parsedLng.toFixed(6)}
                        </Text>
                      ) : (
                        <Text
                          style={[styles.coordPreviewEmpty, { color: colors.textMuted }]}
                          numberOfLines={2}
                        >
                          Tap GPS or Edit{'\n'}to enter Lat/Lng
                        </Text>
                      )}
                    </View>
                  </View>

                  {showManualCoords && (
                    <View style={[styles.row2, { marginTop: 9 }]}>
                      <TextInput
                        value={latText}
                        onChangeText={setLatText}
                        placeholder="Latitude"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="numbers-and-punctuation"
                        style={[
                          styles.input,
                          {
                            flex: 1,
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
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
                          {
                            flex: 1,
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                    </View>
                  )}

                  <Text style={[styles.simpleSubLabel, { color: colors.textMuted }]}>
                    TOWER TYPE
                  </Text>
                  <View style={styles.quickTypeRow}>
                    {QUICK_TOWER_TYPES.map((tt) => {
                      const active = towerType === tt;
                      return (
                        <TouchableOpacity
                          key={tt}
                          onPress={() => setTowerType(tt)}
                          activeOpacity={0.85}
                          style={[
                            styles.quickTypeChip,
                            {
                              backgroundColor: active ? colors.primary : colors.surface,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.quickTypeText,
                              { color: active ? colors.primaryText : colors.text },
                            ]}
                          >
                            {tt}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => setSimpleMode(false)}
                  activeOpacity={0.75}
                  style={styles.switchProLink}
                >
                  <Ionicons name="options-outline" size={14} color={colors.primary} />
                  <Text style={[styles.switchProText, { color: colors.textMuted }]}>
                    Need more specs (foundation, crossings, RL, insert between)?{' '}
                    <Text style={{ color: colors.primary, fontWeight: '800' }}>
                      Switch to All Specs
                    </Text>
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
            {/* 1. Line & Position */}
            {renderSectionCard(
              1,
              'Line & Position',
              isEditing
                ? 'Assigned line stays fixed while editing this location.'
                : 'Choose an existing corridor or start a brand-new line.',
              'git-branch-outline',
              colors.primary,
              isEditing ? (
                <View
                  style={[
                    styles.lockedLineRow,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View
                    style={[
                      styles.lineDot,
                      { backgroundColor: editingLine?.color || colors.primary },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.lockedLineName, { color: colors.text }]} numberOfLines={1}>
                      {editingLine ? editingLine.name : 'Assigned Line'}
                    </Text>
                    <Text style={[styles.lockedLineMeta, { color: colors.textMuted }]}>
                      {editingLine
                        ? `${editingLine.voltageLabel} · ${editingLine.towerCount} towers · ${editingLine.totalLengthKm.toFixed(1)} km`
                        : 'Editing existing tower record'}
                    </Text>
                  </View>
                  <Ionicons name="lock-closed-outline" size={15} color={colors.textMuted} />
                </View>
              ) : (
                <>
                  <View style={styles.modeRow}>
                    <TouchableOpacity
                      onPress={() => setCreatingNewLine(false)}
                      disabled={lines.length === 0}
                      style={[
                        styles.modeBtn,
                        {
                          backgroundColor: !creatingNewLine ? colors.primary : colors.surface,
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
                        Existing Line
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setCreatingNewLine(true)}
                      style={[
                        styles.modeBtn,
                        {
                          backgroundColor: creatingNewLine ? colors.primary : colors.surface,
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
                    <View style={styles.nestedGroup}>
                      <Text style={[styles.label, { color: colors.textMuted, marginTop: 2 }]}>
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
                      <Text style={[styles.label, { color: colors.textMuted }]}>
                        END-A & END-B SUBSTATION NAMES (OPTIONAL)
                      </Text>
                      <View style={styles.row2}>
                        <TextInput
                          value={newEndA}
                          onChangeText={setNewEndA}
                          placeholder="End-A S/S"
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.input,
                            {
                              flex: 1,
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              color: colors.text,
                            },
                          ]}
                        />
                        <TextInput
                          value={newEndB}
                          onChangeText={setNewEndB}
                          placeholder="End-B S/S"
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.input,
                            {
                              flex: 1,
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              color: colors.text,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ) : (
                    <>
                      <Text style={[styles.label, { color: colors.textMuted, marginTop: 2 }]}>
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
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 6,
                                  backgroundColor: active ? `${l.color}22` : colors.surface,
                                  borderColor: active ? l.color : colors.border,
                                },
                              ]}
                            >
                              <View style={[styles.smallDot, { backgroundColor: l.color }]} />
                              <Text
                                style={[styles.chipText, { color: active ? l.color : colors.text }]}
                              >
                                {l.voltageLabel} · {l.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>

                      {existingLineTowers.length > 0 && (
                        <>
                          <Text style={[styles.label, { color: colors.textMuted }]}>
                            INSERT POSITION
                          </Text>
                          <View style={styles.chipWrap}>
                            {(
                              [
                                { key: 'end', label: 'At End' },
                                { key: 'start', label: 'At Start' },
                                { key: 'after', label: 'After Tower' },
                              ] as const
                            ).map((pos) => (
                              <TouchableOpacity
                                key={pos.key}
                                onPress={() => setInsertPosition(pos.key)}
                                style={[
                                  styles.chip,
                                  {
                                    backgroundColor:
                                      insertPosition === pos.key ? colors.primary : colors.surface,
                                    borderColor:
                                      insertPosition === pos.key ? colors.primary : colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.chipText,
                                    {
                                      color:
                                        insertPosition === pos.key
                                          ? colors.primaryText
                                          : colors.text,
                                    },
                                  ]}
                                >
                                  {pos.label}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                          {insertPosition === 'after' && (
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={[styles.chipRow, { marginTop: 6 }]}
                            >
                              {existingLineTowers.map((t) => {
                                const active = t.id === afterTowerId;
                                return (
                                  <TouchableOpacity
                                    key={t.id}
                                    onPress={() => setAfterTowerId(t.id)}
                                    style={[
                                      styles.chip,
                                      {
                                        backgroundColor: active ? '#34C759' : colors.surface,
                                        borderColor: active ? '#34C759' : colors.border,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.chipText,
                                        { color: active ? '#FFFFFF' : colors.text },
                                      ]}
                                    >
                                      After {t.locNo || t.name}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </ScrollView>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              )
            )}

            {/* 2. Symbol & Identity */}
            {renderSectionCard(
              2,
              'Symbol & Identity',
              'Pick how this point appears on the map and give it a tower number.',
              'pricetag-outline',
              '#AF52DE',
              <>
                <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
                  MARKER SYMBOL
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
                            backgroundColor: active ? c.tint : colors.surface,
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

                <View style={[styles.row2, { marginTop: 4 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.label, { color: colors.textMuted }]}>
                      LOC NO. *
                    </Text>
                    <TextInput
                      value={locNo}
                      onChangeText={setLocNo}
                      placeholder="42/0, 42A, AP-12"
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
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <Text style={[styles.label, { color: colors.textMuted }]}>
                      DISPLAY NAME
                    </Text>
                    <TextInput
                      value={displayName}
                      onChangeText={setDisplayName}
                      placeholder="Optional full label"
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
                  </View>
                </View>
              </>
            )}

            {/* 3. Coordinates & RL */}
            {renderSectionCard(
              3,
              'Coordinates & RL',
              'Use live phone GPS or enter exact Latitude, Longitude & elevation.',
              'locate-outline',
              '#34C759',
              <>
                <View style={styles.rowBetween}>
                  <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
                    LATITUDE & LONGITUDE *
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
                      {
                        flex: 1,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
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
                      {
                        flex: 1,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>

                <View style={[styles.rowBetween, { marginTop: 10 }]}>
                  <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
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
                    <Text style={[styles.miniActionText, { color: colors.warning }]}>
                      Get RL
                    </Text>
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
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
              </>
            )}

            {/* 4. Engineering Specs */}
            {renderSectionCard(
              4,
              'Engineering Specs',
              'Optional tower class, leg extension, foundation soil & angle details.',
              'construct-outline',
              '#007AFF',
              <>
                <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
                  TOWER TYPE
                </Text>
                <View style={styles.chipWrap}>
                  {TOWER_TYPES.map((tt) => (
                    <TouchableOpacity
                      key={tt}
                      onPress={() => setTowerType(tt)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: towerType === tt ? colors.primary : colors.surface,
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
                  placeholder="Or type custom type (e.g. DC Suspension)"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                      marginTop: 7,
                    },
                  ]}
                />

                <Text style={[styles.label, { color: colors.textMuted }]}>
                  BODY EXTENSION
                </Text>
                <View style={styles.chipWrap}>
                  {EXTENSIONS.map((ex) => (
                    <TouchableOpacity
                      key={ex}
                      onPress={() => setExtension(ex)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: extension === ex ? colors.primary : colors.surface,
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

                <Text style={[styles.label, { color: colors.textMuted }]}>
                  FOUNDATION / SOIL
                </Text>
                <View style={styles.chipWrap}>
                  {FOUNDATIONS.map((f) => (
                    <TouchableOpacity
                      key={f}
                      onPress={() => setFoundation(f)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: foundation === f ? colors.primary : colors.surface,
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
                    placeholder="Deviation (e.g. 12° 30')"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                  <TextInput
                    value={substationEnd}
                    onChangeText={setSubstationEnd}
                    placeholder="Substation End"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              </>
            )}

            {/* 5. Hardware & Crossings */}
            {renderSectionCard(
              5,
              'Hardware & Crossings',
              'Tag insulator strings, earthing type & nearby road/rail/river crossings.',
              'warning-outline',
              '#FF9500',
              <>
                <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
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
                          backgroundColor: insulatorType === ins ? colors.primary : colors.surface,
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
                          backgroundColor: earthingType === et ? colors.primary : colors.surface,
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
                  CROSSINGS (TAP TO TOGGLE)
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
                            backgroundColor: active ? '#FF9500' : colors.surface,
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
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                      marginTop: 7,
                    },
                  ]}
                />
              </>
            )}

            {/* 6. Notes & Custom Fields */}
            {renderSectionCard(
              6,
              'Notes & Custom Fields',
              'Record jeep approach directions, remarks or extra key-value tags.',
              'document-text-outline',
              '#636366',
              <>
                <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
                  APPROACH / ACCESS ROAD
                </Text>
                <TextInput
                  value={approachNote}
                  onChangeText={setApproachNote}
                  placeholder="e.g. 200m track from SH-14"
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

                <Text style={[styles.label, { color: colors.textMuted }]}>
                  FIELD NOTES / REMARKS
                </Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Additional field notes or observations"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                      height: 68,
                      textAlignVertical: 'top',
                      paddingTop: 10,
                    },
                  ]}
                />

                <View style={[styles.rowBetween, { marginTop: 12 }]}>
                  <Text style={[styles.label, { color: colors.textMuted, marginTop: 0 }]}>
                    CUSTOM FIELDS ({customFields.length})
                  </Text>
                  <TouchableOpacity
                    onPress={() =>
                      setCustomFields((prev) => [...prev, { key: '', value: '' }])
                    }
                    style={[styles.miniAction, { backgroundColor: colors.infoSoft }]}
                  >
                    <Ionicons name="add" size={14} color={colors.primary} />
                    <Text style={[styles.miniActionText, { color: colors.primary }]}>
                      Add Field
                    </Text>
                  </TouchableOpacity>
                </View>
                {customFields.length === 0 ? (
                  <Text style={[styles.emptyCustomHint, { color: colors.textMuted }]}>
                    No extra fields added yet. Tap &ldquo;+ Add Field&rdquo; for owner name,
                    feeder ID, or pole tag.
                  </Text>
                ) : (
                  customFields.map((field, idx) => (
                    <View key={idx} style={[styles.row2, { marginTop: 7, alignItems: 'center' }]}>
                      <TextInput
                        value={field.key}
                        onChangeText={(txt) =>
                          setCustomFields((prev) =>
                            prev.map((f, i) => (i === idx ? { ...f, key: txt } : f))
                          )
                        }
                        placeholder="Label (e.g. Owner)"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.input,
                          {
                            flex: 0.9,
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                      <TextInput
                        value={field.value}
                        onChangeText={(txt) =>
                          setCustomFields((prev) =>
                            prev.map((f, i) => (i === idx ? { ...f, value: txt } : f))
                          )
                        }
                        placeholder="Value"
                        placeholderTextColor={colors.textMuted}
                        style={[
                          styles.input,
                          {
                            flex: 1.1,
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            color: colors.text,
                          },
                        ]}
                      />
                      <TouchableOpacity
                        onPress={() =>
                          setCustomFields((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={styles.trashBtn}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </>
            )}
              </>
            )}
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
              },
            ]}
          >
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              activeOpacity={0.88}
              style={[
                styles.saveBtn,
                { backgroundColor: isEditing ? colors.primary : '#34C759' },
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={isEditing ? colors.primaryText : '#FFFFFF'} />
              ) : (
                <>
                  <Ionicons
                    name={isEditing ? 'save' : 'checkmark-circle'}
                    size={21}
                    color={isEditing ? colors.primaryText : '#FFFFFF'}
                  />
                  <View style={styles.saveTextWrap}>
                    <Text
                      style={[
                        styles.saveText,
                        { color: isEditing ? colors.primaryText : '#FFFFFF' },
                      ]}
                      numberOfLines={1}
                    >
                      {saveLabel}
                    </Text>
                    <Text
                      style={[
                        styles.saveSubText,
                        {
                          color: isEditing
                            ? colors.primaryText
                            : '#FFFFFF',
                          opacity: 0.85,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {saveSubLabel}
                    </Text>
                  </View>
                </>
              )}
            </TouchableOpacity>
          </View>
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
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: { width: 36, height: 4.5, borderRadius: 3, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17.5, fontWeight: '900', flexShrink: 1 },
  modeBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  modeBadgeText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4 },
  subtitle: { fontSize: 11.5, fontWeight: '600', marginTop: 2 },
  closeBtn: { padding: 6 },
  segmentedWrap: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
  },
  segmentedPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: 999,
    paddingHorizontal: 10,
  },
  segmentedText: { fontSize: 12.5, fontWeight: '800' },
  body: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 18, gap: 12 },
  simpleCard: {
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 13,
  },
  simpleStepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 10,
  },
  simpleStepTitle: { fontSize: 14.5, fontWeight: '900', flex: 1 },
  inlineBackPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  inlineBackText: { fontSize: 11.5, fontWeight: '800' },
  simpleLineScroll: { gap: 8, alignItems: 'center', paddingVertical: 1 },
  simpleLineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  simpleLineChipText: { fontSize: 12.5, fontWeight: '800', maxWidth: 160 },
  simpleLineVolt: { fontSize: 10.5, fontWeight: '700' },
  newLinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  newLinePillText: { fontSize: 12.5, fontWeight: '800' },
  simpleInput: {
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    fontWeight: '700',
  },
  bigLocInput: {
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    height: 52,
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 10,
  },
  symbolGrid: { flexDirection: 'row', gap: 7 },
  symbolTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  symbolTileLabel: { fontSize: 11, fontWeight: '800' },
  gpsSplitRow: { flexDirection: 'row', gap: 9, alignItems: 'stretch' },
  bigGpsBtn: {
    flex: 1.05,
    minHeight: 68,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
  },
  bigGpsText: { fontSize: 14, fontWeight: '900', color: '#34C759' },
  coordPreviewCard: {
    flex: 1.25,
    minHeight: 68,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'space-between',
  },
  coordPreviewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  coordStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coordStatusLabel: { fontSize: 10.5, fontWeight: '800' },
  tinyEditPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tinyEditText: { fontSize: 10.5, fontWeight: '800' },
  coordPreviewValues: {
    fontSize: 11.5,
    fontWeight: '800',
    lineHeight: 15.5,
    marginTop: 4,
  },
  coordPreviewEmpty: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 14.5,
    marginTop: 4,
  },
  simpleSubLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 12,
    marginBottom: 6,
  },
  quickTypeRow: { flexDirection: 'row', gap: 8 },
  quickTypeChip: {
    flex: 1,
    height: 40,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTypeText: { fontSize: 13.5, fontWeight: '900' },
  switchProLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  switchProText: { fontSize: 12, lineHeight: 17, textAlign: 'center', flexShrink: 1 },
  sectionCard: {
    borderWidth: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { fontSize: 12, fontWeight: '900' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sectionTitle: { fontSize: 13.5, fontWeight: '800' },
  sectionHint: { fontSize: 11, marginTop: 1, lineHeight: 14.5 },
  sectionContent: { padding: 12 },
  lockedLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  lineDot: { width: 11, height: 11, borderRadius: 6 },
  smallDot: { width: 8, height: 8, borderRadius: 4 },
  lockedLineName: { fontSize: 13.5, fontWeight: '800' },
  lockedLineMeta: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeBtn: {
    flex: 1,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { fontSize: 12.5, fontWeight: '800' },
  nestedGroup: { paddingTop: 2 },
  label: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginTop: 10, marginBottom: 5 },
  row2: { flexDirection: 'row', gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  miniAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  miniActionText: { fontSize: 11.5, fontWeight: '800' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 11,
    height: 40,
    fontSize: 13.5,
    fontWeight: '600',
  },
  chipRow: { gap: 7, paddingBottom: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 11, paddingVertical: 6.5, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '700' },
  emptyCustomHint: { fontSize: 11.5, fontStyle: 'italic', marginTop: 2, lineHeight: 16 },
  trashBtn: { padding: 6 },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 56,
    borderRadius: 18,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  saveTextWrap: { alignItems: 'center', flexShrink: 1 },
  saveText: { fontSize: 15, fontWeight: '900' },
  saveSubText: { fontSize: 10.5, fontWeight: '700', marginTop: 1 },
});
