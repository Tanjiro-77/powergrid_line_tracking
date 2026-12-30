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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useTheme } from '@/src/context/ThemeContext';
import { getTowersForLine } from '@/src/db/database';
import { FaultEstimate, TransmissionLine } from '@/src/types/grid';
import { estimateFaultLocation } from '@/src/utils/geo';
import { launchGoogleMapsNavigation } from '@/src/utils/navigation';

interface FaultLocatorModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
  onShowFaultOnMap: (estimate: FaultEstimate) => void;
}

export function FaultLocatorModal({
  visible,
  onClose,
  lines,
  onShowFaultOnMap,
}: FaultLocatorModalProps) {
  const { colors } = useTheme();
  const [selectedLineId, setSelectedLineId] = useState<string>('');
  const [referenceEnd, setReferenceEnd] = useState<'A' | 'B'>('A');
  const [distanceInput, setDistanceInput] = useState('');
  const [calculating, setCalculating] = useState(false);
  const [result, setResult] = useState<FaultEstimate | null>(null);

  useEffect(() => {
    if (visible && lines.length > 0 && !selectedLineId) {
      setSelectedLineId(lines[0].id);
    }
    if (visible && selectedLineId && !lines.some((l) => l.id === selectedLineId)) {
      setSelectedLineId(lines[0]?.id || '');
      setResult(null);
    }
  }, [visible, lines, selectedLineId]);

  const selectedLine = lines.find((l) => l.id === selectedLineId) || null;

  const handleCalculate = async () => {
    if (!selectedLine) {
      Alert.alert('Select a Line', 'Please select a transmission line first.');
      return;
    }
    const km = Number.parseFloat(distanceInput.replace(',', '.'));
    if (!Number.isFinite(km) || km < 0) {
      Alert.alert('Invalid Distance', 'Enter a valid TWFL fault distance in km (e.g., 2.45).');
      return;
    }
    setCalculating(true);
    try {
      const towers = await getTowersForLine(selectedLine.id);
      if (towers.length === 0) {
        Alert.alert('No Towers', 'This line does not contain tower point coordinates.');
        return;
      }
      const est = estimateFaultLocation(
        selectedLine.id,
        selectedLine.name,
        towers,
        referenceEnd,
        km
      );
      setResult(est);
    } finally {
      setCalculating(false);
    }
  };

  const renderStepHeader = (num: string, title: string) => (
    <View style={styles.stepHeader}>
      <View style={[styles.stepBadge, { backgroundColor: colors.primary }]}>
        <Text style={[styles.stepBadgeText, { color: colors.primaryText }]}>{num}</Text>
      </View>
      <Text style={[styles.stepTitle, { color: colors.text }]}>{title}</Text>
    </View>
  );

  const rawFaultRatio =
    result && result.spanLengthM > 0
      ? result.distanceFromFromTowerM / result.spanLengthM
      : 0.5;
  const clampedPinPct = Math.max(8, Math.min(92, rawFaultRatio * 100));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismissArea} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <GlassGrabber />
          <View style={styles.header}>
            <View style={[styles.iconBox, { backgroundColor: colors.dangerSoft }]}>
              <Ionicons name="flash" size={22} color={colors.danger} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Fault Locator (TWFL)
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Pinpoint nearest tower span from relay distance
              </Text>
            </View>
            <View style={styles.headerActions}>
              <BrandLogo size={30} />
              <TouchableOpacity
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Close fault locator"
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {lines.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Ionicons name="git-branch-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Import a KML/KMZ line or load sample data first to run TWFL fault estimation.
                </Text>
              </View>
            ) : (
              <>
                {/* Step 1 */}
                {renderStepHeader('1', 'Select Transmission Line')}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.lineChips}
                >
                  {lines.map((line) => {
                    const active = line.id === selectedLineId;
                    return (
                      <TouchableOpacity
                        key={line.id}
                        onPress={() => {
                          setSelectedLineId(line.id);
                          setResult(null);
                        }}
                        activeOpacity={0.75}
                        style={[
                          styles.lineChip,
                          {
                            backgroundColor: active ? `${line.color}22` : colors.bg,
                            borderColor: active ? line.color : colors.border,
                          },
                        ]}
                      >
                        <View style={[styles.dot, { backgroundColor: line.color }]} />
                        <Text
                          style={[
                            styles.lineChipText,
                            { color: active ? line.color : colors.text },
                          ]}
                          numberOfLines={1}
                        >
                          {line.voltageLabel} · {line.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {selectedLine && (
                  <Text style={[styles.hint, { color: colors.textSecondary }]}>
                    Length: {selectedLine.totalLengthKm.toFixed(2)} km ·{' '}
                    {selectedLine.towerCount} towers
                  </Text>
                )}

                {/* Step 2 */}
                {renderStepHeader('2', 'Choose Reference Substation End')}
                <View style={styles.endRow}>
                  <TouchableOpacity
                    onPress={() => {
                      setReferenceEnd('A');
                      setResult(null);
                    }}
                    activeOpacity={0.75}
                    style={[
                      styles.endBtn,
                      {
                        backgroundColor:
                          referenceEnd === 'A' ? colors.primary : colors.bg,
                        borderColor:
                          referenceEnd === 'A' ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.endBtnTag,
                        {
                          color:
                            referenceEnd === 'A'
                              ? colors.primaryText
                              : colors.textMuted,
                        },
                      ]}
                    >
                      END-A
                    </Text>
                    <Text
                      style={[
                        styles.endBtnText,
                        {
                          color:
                            referenceEnd === 'A' ? colors.primaryText : colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedLine?.endAName || 'Start S/S'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      setReferenceEnd('B');
                      setResult(null);
                    }}
                    activeOpacity={0.75}
                    style={[
                      styles.endBtn,
                      {
                        backgroundColor:
                          referenceEnd === 'B' ? colors.primary : colors.bg,
                        borderColor:
                          referenceEnd === 'B' ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.endBtnTag,
                        {
                          color:
                            referenceEnd === 'B'
                              ? colors.primaryText
                              : colors.textMuted,
                        },
                      ]}
                    >
                      END-B
                    </Text>
                    <Text
                      style={[
                        styles.endBtnText,
                        {
                          color:
                            referenceEnd === 'B' ? colors.primaryText : colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedLine?.endBName || 'Remote S/S'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Step 3 */}
                {renderStepHeader('3', 'Enter TWFL Fault Distance (km)')}
                <View style={styles.inputRow}>
                  <TextInput
                    value={distanceInput}
                    onChangeText={setDistanceInput}
                    placeholder="e.g. 2.45"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    onSubmitEditing={handleCalculate}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.bg,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                  <TouchableOpacity
                    onPress={handleCalculate}
                    disabled={calculating}
                    activeOpacity={0.85}
                    style={[styles.calcBtn, { backgroundColor: colors.danger }]}
                  >
                    {calculating ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="locate" size={18} color="#FFFFFF" />
                        <Text style={styles.calcBtnText}>Locate Span</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
                <Text style={[styles.exampleHint, { color: colors.textSecondary }]}>
                  Example: If relay shows 2.45 km from End-A, type 2.45 and tap Locate Span.
                </Text>

                {result && (
                  <View
                    style={[
                      styles.resultCard,
                      {
                        backgroundColor: colors.dangerSoft,
                        borderColor: colors.danger,
                      },
                    ]}
                  >
                    <View style={styles.resHeaderRow}>
                      <Ionicons name="warning" size={15} color={colors.danger} />
                      <Text style={[styles.resHeading, { color: colors.danger }]}>
                        ESTIMATED FAULT SPAN
                      </Text>
                    </View>
                    <Text style={[styles.resSpan, { color: colors.text }]}>
                      Loc {result.fromTower.locNo} ↔ Loc {result.toTower.locNo}
                    </Text>
                    <Text style={[styles.resMeta, { color: colors.textSecondary }]}>
                      {result.fromKm.toFixed(2)} – {result.toKm.toFixed(2)} km from End-
                      {result.referenceEnd} · Span {Math.round(result.spanLengthM)} m
                    </Text>

                    {/* Visual Span Diagram Bar */}
                    <View
                      style={[
                        styles.diagramCard,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.diagramLabelsTop}>
                        <Text style={[styles.diagramTowerLabel, { color: colors.text }]}>
                          Loc {result.fromTower.locNo}
                        </Text>
                        <Text style={[styles.diagramSpanTotal, { color: colors.textMuted }]}>
                          {Math.round(result.spanLengthM)} m span
                        </Text>
                        <Text style={[styles.diagramTowerLabel, { color: colors.text }]}>
                          Loc {result.toTower.locNo}
                        </Text>
                      </View>

                      <View style={styles.trackArea}>
                        {/* Base track */}
                        <View
                          style={[
                            styles.trackLine,
                            { backgroundColor: colors.border },
                          ]}
                        />
                        {/* Filled segment up to fault */}
                        <View
                          style={[
                            styles.trackFill,
                            {
                              width: `${clampedPinPct}%`,
                              backgroundColor: colors.danger,
                            },
                          ]}
                        />
                        {/* Left tower dot */}
                        <View
                          style={[
                            styles.towerDotLeft,
                            {
                              backgroundColor: colors.primary,
                              borderColor: colors.surface,
                            },
                          ]}
                        />
                        {/* Right tower dot */}
                        <View
                          style={[
                            styles.towerDotRight,
                            {
                              backgroundColor: colors.primary,
                              borderColor: colors.surface,
                            },
                          ]}
                        />
                        {/* Proportional lightning pin */}
                        <View
                          style={[
                            styles.faultPinWrap,
                            {
                              left: `${clampedPinPct}%`,
                              backgroundColor: colors.danger,
                              borderColor: colors.surface,
                            },
                          ]}
                        >
                          <Text style={styles.faultPinEmoji}>⚡</Text>
                        </View>
                      </View>

                      <View style={styles.diagramLabelsBottom}>
                        <Text style={[styles.diagramDistText, { color: colors.danger }]}>
                          {Math.round(result.distanceFromFromTowerM)} m from{' '}
                          {result.fromTower.locNo}
                        </Text>
                        <Text
                          style={[
                            styles.diagramDistText,
                            { color: colors.textSecondary, textAlign: 'right' },
                          ]}
                        >
                          {Math.round(result.distanceFromToTowerM)} m from{' '}
                          {result.toTower.locNo}
                        </Text>
                      </View>
                    </View>

                    {result.clamped && (
                      <View
                        style={[
                          styles.clampedBanner,
                          {
                            backgroundColor: colors.warningSoft,
                            borderColor: colors.warning,
                          },
                        ]}
                      >
                        <Text style={[styles.clampedWarn, { color: colors.warning }]}>
                          Input exceeds cumulative tower length (
                          {result.totalLengthKm.toFixed(2)} km) — clamped to nearest end.
                        </Text>
                      </View>
                    )}

                    <TouchableOpacity
                      onPress={() => {
                        onShowFaultOnMap(result);
                        onClose();
                      }}
                      activeOpacity={0.85}
                      style={[styles.showMapBtn, { backgroundColor: colors.primary }]}
                    >
                      <Ionicons name="map" size={18} color={colors.primaryText} />
                      <Text
                        style={[styles.showMapBtnText, { color: colors.primaryText }]}
                      >
                        Fly to Fault Span on Map
                      </Text>
                    </TouchableOpacity>

                    <View style={styles.navPairRow}>
                      <TouchableOpacity
                        onPress={() =>
                          launchGoogleMapsNavigation(
                            result.fromTower.latitude,
                            result.fromTower.longitude,
                            `Loc ${result.fromTower.locNo}`
                          )
                        }
                        activeOpacity={0.85}
                        style={[styles.navMiniBtn, { backgroundColor: '#34C759' }]}
                      >
                        <Ionicons name="navigate" size={15} color="#FFFFFF" />
                        <Text style={styles.navMiniText} numberOfLines={1}>
                          Navigate Loc {result.fromTower.locNo}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() =>
                          launchGoogleMapsNavigation(
                            result.toTower.latitude,
                            result.toTower.longitude,
                            `Loc ${result.toTower.locNo}`
                          )
                        }
                        activeOpacity={0.85}
                        style={[styles.navMiniBtn, { backgroundColor: '#047857' }]}
                      >
                        <Ionicons name="navigate" size={15} color="#FFFFFF" />
                        <Text style={styles.navMiniText} numberOfLines={1}>
                          Navigate Loc {result.toTower.locNo}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    paddingBottom: 20,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    marginBottom: 8,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '900',
  },
  stepTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  lineChips: {
    gap: 8,
    paddingBottom: 4,
  },
  lineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    minHeight: 40,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1.25,
    maxWidth: 270,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  lineChipText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  hint: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 5,
    fontVariant: ['tabular-nums'],
  },
  endRow: {
    flexDirection: 'row',
    gap: 9,
  },
  endBtn: {
    flex: 1,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1.25,
    alignItems: 'center',
    gap: 2,
  },
  endBtnTag: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  endBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
  },
  input: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1.25,
    paddingHorizontal: 14,
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  calcBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    height: 50,
    borderRadius: 16,
    borderCurve: 'continuous',
  },
  exampleHint: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 7,
  },
  calcBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  resultCard: {
    marginTop: 18,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
  },
  resHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  resHeading: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  resSpan: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 3,
    letterSpacing: -0.2,
  },
  resMeta: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  diagramCard: {
    marginTop: 12,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  diagramLabelsTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  diagramTowerLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  diagramSpanTotal: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  trackArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
    marginHorizontal: 6,
  },
  trackLine: {
    height: 5,
    borderRadius: 3,
    width: '100%',
  },
  trackFill: {
    position: 'absolute',
    left: 0,
    height: 5,
    borderRadius: 3,
  },
  towerDotLeft: {
    position: 'absolute',
    left: -6,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
  },
  towerDotRight: {
    position: 'absolute',
    right: -6,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
  },
  faultPinWrap: {
    position: 'absolute',
    marginLeft: -15,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderCurve: 'continuous',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  faultPinEmoji: {
    fontSize: 14,
    lineHeight: 16,
  },
  diagramLabelsBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  diagramDistText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  clampedBanner: {
    marginTop: 10,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  clampedWarn: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  showMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    borderRadius: 14,
    borderCurve: 'continuous',
    marginTop: 12,
  },
  showMapBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  navPairRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  navMiniBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 42,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  navMiniText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 22,
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
});
