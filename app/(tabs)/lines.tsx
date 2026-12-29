import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ImportReportModal } from '@/src/components/ImportReportModal';
import { PICKER_COLORS } from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  deleteLine,
  recolorLine,
  renameLine,
  updateLineVisibility,
} from '@/src/db/database';
import { TransmissionLine } from '@/src/types/grid';
import { exportSingleLineAsKml } from '@/src/utils/exporters';
import {
  pickAndImportKmlFiles,
  pickFolderAndImportKmlFiles,
} from '@/src/utils/importer';

export default function LinesScreen() {
  const { colors } = useTheme();
  const {
    lines,
    refreshLines,
    loadSampleData,
    requestMapJump,
    lastImportReport,
    setLastImportReport,
  } = useGrid();

  const [importing, setImporting] = useState(false);
  const [editLine, setEditLine] = useState<TransmissionLine | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');

  const totalTowers = lines.reduce((s, l) => s + l.towerCount, 0);
  const totalKm = lines.reduce((s, l) => s + l.totalLengthKm, 0);

  const handleBulkImport = async () => {
    setImporting(true);
    try {
      const report = await pickAndImportKmlFiles({ generateFallbackPolyline: true });
      if (report) {
        await refreshLines();
        setLastImportReport(report);
      }
    } catch (err: any) {
      Alert.alert('Import Error', err?.message || 'Failed to open document picker.');
    } finally {
      setImporting(false);
    }
  };

  const handleReplaceFile = async (line: TransmissionLine) => {
    setImporting(true);
    try {
      const report = await pickAndImportKmlFiles({
        replaceLineId: line.id,
        generateFallbackPolyline: true,
      });
      if (report) {
        await refreshLines();
        setLastImportReport(report);
      }
    } catch (err: any) {
      Alert.alert('Replace Failed', err?.message || 'Could not replace line file.');
    } finally {
      setImporting(false);
    }
  };

  const handleScanFolder = async () => {
    setImporting(true);
    try {
      const report = await pickFolderAndImportKmlFiles();
      if (report) {
        await refreshLines();
        setLastImportReport(report);
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (!msg.toLowerCase().includes('cancel')) {
        Alert.alert('Folder Scan Error', msg || 'Could not scan the selected folder.');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleLoadSamples = async () => {
    setImporting(true);
    try {
      await loadSampleData();
    } catch (err: any) {
      Alert.alert('Sample Load Failed', err?.message || 'Could not load sample lines.');
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteLine = (line: TransmissionLine) => {
    Alert.alert(
      'Delete Line?',
      `Remove "${line.name}" (${line.towerCount} towers) from local storage?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteLine(line.id);
            await refreshLines();
          },
        },
      ]
    );
  };

  const openEditModal = (line: TransmissionLine) => {
    setEditLine(line);
    setEditName(line.name);
    setEditColor(line.color);
  };

  const saveEdit = async () => {
    if (!editLine) return;
    if (!editName.trim()) {
      Alert.alert('Name Required', 'Line name cannot be empty.');
      return;
    }
    await renameLine(editLine.id, editName.trim());
    if (editColor && editColor !== editLine.color) {
      await recolorLine(editLine.id, editColor);
    }
    await refreshLines();
    setEditLine(null);
  };

  const handleFitOnMap = (line: TransmissionLine) => {
    requestMapJump({ type: 'line', lineId: line.id });
    router.push('/(tabs)');
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>Transmission Lines</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {lines.length} lines · {totalTowers} towers · {totalKm.toFixed(1)} km
          </Text>
        </View>
        <View style={[styles.privacyBadge, { backgroundColor: colors.successSoft }]}>
          <Ionicons name="shield-checkmark" size={14} color={colors.success} />
          <Text style={[styles.privacyText, { color: colors.success }]}>100% Local</Text>
        </View>
      </View>

      {/* Action buttons */}
      <View style={styles.actions}>
        <TouchableOpacity
          onPress={handleBulkImport}
          disabled={importing}
          style={[styles.importBtn, { backgroundColor: colors.primary }]}
        >
          {importing ? (
            <ActivityIndicator size="small" color={colors.primaryText} />
          ) : (
            <Ionicons name="folder-open" size={20} color={colors.primaryText} />
          )}
          <Text style={[styles.importBtnText, { color: colors.primaryText }]}>
            Pick .kml / .kmz Files (15+)
          </Text>
        </TouchableOpacity>

        <View style={styles.secondaryRow}>
          <TouchableOpacity
            onPress={handleScanFolder}
            disabled={importing}
            style={[
              styles.sampleBtn,
              { flex: 1, backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="scan-outline" size={18} color={colors.primary} />
            <Text style={[styles.sampleBtnText, { color: colors.text }]}>Scan Folder</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleLoadSamples}
            disabled={importing}
            style={[
              styles.sampleBtn,
              { flex: 1, backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="flask-outline" size={18} color={colors.primary} />
            <Text style={[styles.sampleBtnText, { color: colors.text }]}>Sample Data</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Security reminder */}
      <View
        style={[
          styles.infoBox,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Ionicons name="lock-closed" size={16} color={colors.success} />
        <Text style={[styles.infoText, { color: colors.textSecondary }]}>
          All `.kml` / `.kmz` files and parsed tower coordinates remain strictly inside local
          device storage (SQLite + private app directory). Nothing is uploaded.
        </Text>
      </View>

      <FlatList
        data={lines}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={[styles.emptyCard, { borderColor: colors.border }]}>
            <Ionicons name="cloud-offline-outline" size={40} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No Lines Imported Yet
            </Text>
            <Text style={[styles.emptySub, { color: colors.textMuted }]}>
              Tap "Scan Folder" on your Download or WhatsApp Documents folder to auto-import all
              .kml/.kmz files at once — or tap "Sample Data" to test 2 Indian EHV lines right now.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={[styles.swatchBar, { backgroundColor: item.color }]} />
            <View style={styles.cardBody}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.vBadge,
                        { backgroundColor: `${item.color}22`, borderColor: item.color },
                      ]}
                    >
                      <Text style={[styles.vBadgeText, { color: item.color }]}>
                        {item.voltageLabel}
                        {item.circuitType !== 'UNKNOWN' ? ` ${item.circuitType}` : ''}
                      </Text>
                    </View>
                    {item.isSample && (
                      <View style={[styles.sampleTag, { backgroundColor: colors.warningSoft }]}>
                        <Text style={[styles.sampleTagText, { color: colors.warning }]}>
                          SAMPLE
                        </Text>
                      </View>
                    )}
                    {item.usedFallbackPolyline && (
                      <View style={[styles.sampleTag, { backgroundColor: colors.infoSoft }]}>
                        <Text style={[styles.sampleTagText, { color: colors.info }]}>
                          SEQ PATH
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.lineTitle, { color: colors.text }]} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={[styles.lineMeta, { color: colors.textSecondary }]}>
                    {item.totalLengthKm.toFixed(2)} km · {item.towerCount} towers ·{' '}
                    {item.polylineCount} paths
                    {item.polygonCount > 0 ? ` · ${item.polygonCount} boundaries` : ''}
                  </Text>
                  <Text style={[styles.fileName, { color: colors.textMuted }]} numberOfLines={1}>
                    {item.fileName}
                  </Text>
                </View>

                <Switch
                  value={item.visible}
                  onValueChange={async () => {
                    await updateLineVisibility(item.id, !item.visible);
                    await refreshLines();
                  }}
                  trackColor={{ false: colors.surfaceAlt, true: `${item.color}88` }}
                  thumbColor={item.visible ? item.color : colors.textMuted}
                />
              </View>

              <View style={[styles.btnRow, { borderTopColor: colors.border }]}>
                <TouchableOpacity
                  onPress={() => handleFitOnMap(item)}
                  style={styles.cardAction}
                >
                  <Ionicons name="map-outline" size={16} color={colors.primary} />
                  <Text style={[styles.cardActionText, { color: colors.primary }]}>Map</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => exportSingleLineAsKml(item.id, item.name)}
                  style={styles.cardAction}
                >
                  <Ionicons name="globe-outline" size={16} color="#059669" />
                  <Text style={[styles.cardActionText, { color: '#059669' }]}>Export KML</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => openEditModal(item)}
                  style={styles.cardAction}
                >
                  <Ionicons name="color-palette-outline" size={16} color={colors.textSecondary} />
                  <Text style={[styles.cardActionText, { color: colors.textSecondary }]}>
                    Edit
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleReplaceFile(item)}
                  style={styles.cardAction}
                >
                  <Ionicons name="swap-horizontal-outline" size={16} color={colors.textSecondary} />
                  <Text style={[styles.cardActionText, { color: colors.textSecondary }]}>
                    Replace
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDeleteLine(item)}
                  style={styles.cardAction}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={[styles.cardActionText, { color: colors.danger }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      />

      {/* Rename & Recolor modal */}
      <Modal
        visible={Boolean(editLine)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditLine(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Edit Line Name & Color
            </Text>
            <Text style={[styles.modalLabel, { color: colors.textMuted }]}>LINE NAME</Text>
            <TextInput
              value={editName}
              onChangeText={setEditName}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              placeholder="Line name"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={[styles.modalLabel, { color: colors.textMuted }]}>LINE COLOR</Text>
            <View style={styles.colorGrid}>
              {PICKER_COLORS.map((hex) => {
                const selected = editColor.toUpperCase() === hex.toUpperCase();
                return (
                  <TouchableOpacity
                    key={hex}
                    onPress={() => setEditColor(hex)}
                    style={[
                      styles.colorCircle,
                      {
                        backgroundColor: hex,
                        borderColor: selected ? colors.text : 'transparent',
                        borderWidth: selected ? 3 : 0,
                      },
                    ]}
                  />
                );
              })}
            </View>

            <View style={styles.modalBtns}>
              <TouchableOpacity
                onPress={() => setEditLine(null)}
                style={[styles.modalBtn, { backgroundColor: colors.surfaceAlt }]}
              >
                <Text style={[styles.modalBtnText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveEdit}
                style={[styles.modalBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.modalBtnText, { color: colors.primaryText }]}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <ImportReportModal
        report={lastImportReport}
        onClose={() => setLastImportReport(null)}
        onViewMap={() => {
          const firstAdded = lastImportReport?.results.find(
            (r) => (r.status === 'added' || r.status === 'replaced') && r.lineId
          );
          if (firstAdded?.lineId) {
            requestMapJump({ type: 'line', lineId: firstAdded.lineId });
          }
          router.push('/(tabs)');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  privacyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  privacyText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  actions: {
    paddingHorizontal: 16,
    gap: 8,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    height: 50,
    borderRadius: 13,
  },
  importBtnText: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  sampleBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  infoText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 24,
  },
  card: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 11,
  },
  swatchBar: {
    width: 7,
  },
  cardBody: {
    flex: 1,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
    flexWrap: 'wrap',
  },
  vBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  vBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  sampleTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  sampleTagText: {
    fontSize: 10,
    fontWeight: '800',
  },
  lineTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  lineMeta: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 4,
  },
  fileName: {
    fontSize: 11,
    marginTop: 3,
  },
  btnRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cardAction: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 8,
  },
  cardActionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 12,
  },
  modalLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 6,
    marginTop: 6,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 8,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginVertical: 8,
  },
  colorCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  modalBtn: {
    flex: 1,
    height: 44,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
});
