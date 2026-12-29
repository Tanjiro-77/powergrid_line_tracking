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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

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
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View style={[styles.iconBox, { backgroundColor: colors.dangerSoft }]}>
              <Ionicons name="flash" size={22} color={colors.danger} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Fault Locator (TWFL)
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Estimate nearest tower span from relay distance
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {lines.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Import a KML/KMZ line or load sample data first to run TWFL fault estimation.
                </Text>
              </View>
            ) : (
              <>
                <Text style={[styles.label, { color: colors.textMuted }]}>SELECT LINE</Text>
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
                    Total line length: {selectedLine.totalLengthKm.toFixed(2)} km ·{' '}
                    {selectedLine.towerCount} towers
                  </Text>
                )}

                <Text style={[styles.label, { color: colors.textMuted }]}>
                  REFERENCE SUBSTATION END
                </Text>
                <View style={styles.endRow}>
                  <TouchableOpacity
                    onPress={() => setReferenceEnd('A')}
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
                        styles.endBtnText,
                        {
                          color:
                            referenceEnd === 'A' ? colors.primaryText : colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      End-A: {selectedLine?.endAName || 'Start S/S'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setReferenceEnd('B')}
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
                        styles.endBtnText,
                        {
                          color:
                            referenceEnd === 'B' ? colors.primaryText : colors.text,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      End-B: {selectedLine?.endBName || 'Remote S/S'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.label, { color: colors.textMuted }]}>
                  TWFL FAULT DISTANCE (KM)
                </Text>
                <View style={styles.inputRow}>
                  <TextInput
                    value={distanceInput}
                    onChangeText={setDistanceInput}
                    placeholder="e.g. 2.45"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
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
                    style={[styles.calcBtn, { backgroundColor: colors.danger }]}
                  >
                    {calculating ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="locate" size={18} color="#FFFFFF" />
                        <Text style={styles.calcBtnText}>Locate</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>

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
                    <Text style={[styles.resHeading, { color: colors.danger }]}>
                      ESTIMATED FAULT SPAN
                    </Text>
                    <Text style={[styles.resSpan, { color: colors.text }]}>
                      Between Loc {result.fromTower.locNo} & Loc {result.toTower.locNo}
                    </Text>
                    <Text style={[styles.resMeta, { color: colors.textSecondary }]}>
                      {result.fromKm.toFixed(2)} – {result.toKm.toFixed(2)} km from End-
                      {result.referenceEnd} (span {Math.round(result.spanLengthM)} m)
                    </Text>
                    <Text style={[styles.resMeta, { color: colors.textSecondary }]}>
                      ≈ {Math.round(result.distanceFromFromTowerM)} m from Loc{' '}
                      {result.fromTower.locNo} · ≈ {Math.round(result.distanceFromToTowerM)}{' '}
                      m from Loc {result.toTower.locNo}
                    </Text>
                    {result.clamped && (
                      <Text style={[styles.clampedWarn, { color: colors.warning }]}>
                        ⚠ Input exceeds cumulative tower length (
                        {result.totalLengthKm.toFixed(2)} km) — clamped to nearest end.
                      </Text>
                    )}

                    <TouchableOpacity
                      onPress={() => {
                        onShowFaultOnMap(result);
                        onClose();
                      }}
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
                        style={[styles.navMiniBtn, { backgroundColor: '#059669' }]}
                      >
                        <Ionicons name="navigate" size={15} color="#FFFFFF" />
                        <Text style={styles.navMiniText}>
                          Go Loc {result.fromTower.locNo}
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
                        style={[styles.navMiniBtn, { backgroundColor: '#047857' }]}
                      >
                        <Ionicons name="navigate" size={15} color="#FFFFFF" />
                        <Text style={styles.navMiniText}>
                          Go Loc {result.toTower.locNo}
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
    maxHeight: '85%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingBottom: 24,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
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
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 1,
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 10,
    marginBottom: 7,
  },
  lineChips: {
    gap: 8,
    paddingBottom: 4,
  },
  lineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.25,
    maxWidth: 260,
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
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 4,
  },
  endRow: {
    flexDirection: 'row',
    gap: 8,
  },
  endBtn: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  endBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
  },
  input: {
    flex: 1,
    height: 48,
    borderRadius: 11,
    borderWidth: 1.25,
    paddingHorizontal: 14,
    fontSize: 17,
    fontWeight: '800',
  },
  calcBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    height: 48,
    borderRadius: 11,
  },
  calcBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  resultCard: {
    marginTop: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
  },
  resHeading: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  resSpan: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 4,
  },
  resMeta: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 3,
  },
  clampedWarn: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
  },
  showMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: 10,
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
    height: 40,
    borderRadius: 9,
  },
  navMiniText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
});
