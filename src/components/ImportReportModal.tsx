import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import { ImportReport } from '@/src/types/grid';

interface ImportReportModalProps {
  report: ImportReport | null;
  onClose: () => void;
  onViewMap?: () => void;
}

export function ImportReportModal({
  report,
  onClose,
  onViewMap,
}: ImportReportModalProps) {
  const { colors } = useTheme();
  if (!report) return null;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.header}>
            <View style={[styles.iconBox, { backgroundColor: colors.infoSoft }]}>
              <Ionicons name="document-text" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Import Summary Report</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Stored locally on device — zero cloud uploads
              </Text>
            </View>
          </View>

          <View style={styles.statsGrid}>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <Text style={[styles.statNum, { color: colors.success }]}>
                {report.totalAdded}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textMuted }]}>Added</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <Text style={[styles.statNum, { color: colors.primary }]}>
                {report.totalTowers}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textMuted }]}>Towers</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <Text style={[styles.statNum, { color: colors.text }]}>
                {report.totalPolylines}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textMuted }]}>Paths</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.bg }]}>
              <Text
                style={[
                  styles.statNum,
                  { color: report.totalSkipped > 0 ? colors.warning : colors.textMuted },
                ]}
              >
                {report.totalSkipped}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textMuted }]}>Skipped</Text>
            </View>
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {report.results.map((r, idx) => (
              <View
                key={`${r.fileName}_${idx}`}
                style={[
                  styles.item,
                  { backgroundColor: colors.bg, borderColor: colors.border },
                ]}
              >
                <View style={styles.itemHead}>
                  <Ionicons
                    name={r.status === 'error' ? 'alert-circle' : 'checkmark-circle'}
                    size={18}
                    color={r.status === 'error' ? colors.danger : colors.success}
                  />
                  <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>
                    {r.lineName || r.fileName}
                  </Text>
                  {r.voltageLabel ? (
                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: `${r.color || colors.primary}22` },
                      ]}
                    >
                      <Text
                        style={[styles.badgeText, { color: r.color || colors.primary }]}
                      >
                        {r.voltageLabel}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {r.status === 'error' ? (
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {r.error}
                  </Text>
                ) : (
                  <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                    {r.towers} towers · {r.polylines} polylines · {r.polygons} polygons
                    {r.skippedPlacemarks > 0 ? ` · ${r.skippedPlacemarks} invalid skipped` : ''}
                  </Text>
                )}

                {r.warnings.map((w, wi) => (
                  <Text key={wi} style={[styles.warnText, { color: colors.warning }]}>
                    ⚠ {w}
                  </Text>
                ))}
              </View>
            ))}
          </ScrollView>

          <View style={styles.footer}>
            {onViewMap && report.totalAdded > 0 && (
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  onViewMap();
                }}
                style={[styles.btn, { backgroundColor: colors.primary, flex: 1 }]}
              >
                <Ionicons name="map" size={18} color={colors.primaryText} />
                <Text style={[styles.btnText, { color: colors.primaryText }]}>View on Map</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.btn,
                {
                  backgroundColor: colors.surfaceAlt,
                  flex: onViewMap && report.totalAdded > 0 ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: colors.text }]}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  statBox: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statNum: {
    fontSize: 20,
    fontWeight: '800',
  },
  statLbl: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  list: {
    maxHeight: 280,
    marginBottom: 14,
  },
  item: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 11,
    marginBottom: 8,
  },
  itemHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  itemMeta: {
    fontSize: 12,
    marginTop: 5,
    marginLeft: 26,
  },
  errorText: {
    fontSize: 12.5,
    marginTop: 5,
    marginLeft: 26,
    fontWeight: '600',
  },
  warnText: {
    fontSize: 11.5,
    marginTop: 4,
    marginLeft: 26,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    borderRadius: 12,
  },
  btnText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
});
