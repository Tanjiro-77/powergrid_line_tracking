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

  const canViewMap =
    Boolean(onViewMap) &&
    report.results.some((r) => (r.status === 'added' || r.status === 'replaced') && r.lineId);

  const errorCount = report.totalErrors;
  const headerTone =
    errorCount > 0 && report.totalAdded === 0
      ? { bg: colors.dangerSoft, fg: colors.danger, icon: 'alert-circle' as const }
      : errorCount > 0
        ? { bg: colors.warningSoft, fg: colors.warning, icon: 'warning' as const }
        : { bg: colors.successSoft, fg: colors.success, icon: 'checkmark-done-circle' as const };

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
            <View style={[styles.iconBox, { backgroundColor: headerTone.bg }]}>
              <Ionicons name={headerTone.icon} size={24} color={headerTone.fg} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>Import Summary Report</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {report.results.length} file{report.results.length === 1 ? '' : 's'} processed ·
                stored offline on device
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
              accessibilityLabel="Close report"
            >
              <Ionicons name="close" size={18} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* KPI Summary Tiles: Added, Errors, Towers, Paths */}
          <View style={styles.statsGrid}>
            <View
              style={[
                styles.statBox,
                {
                  backgroundColor: colors.successSoft,
                  borderColor: colors.isDark ? 'rgba(52,211,153,0.3)' : '#A7F3D0',
                },
              ]}
            >
              <Ionicons name="checkmark-circle" size={15} color={colors.success} />
              <Text style={[styles.statNum, { color: colors.success }]}>
                {report.totalAdded}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Added</Text>
            </View>

            <View
              style={[
                styles.statBox,
                {
                  backgroundColor: errorCount > 0 ? colors.dangerSoft : colors.bg,
                  borderColor: errorCount > 0 ? colors.danger : colors.border,
                },
              ]}
            >
              <Ionicons
                name={errorCount > 0 ? 'alert-circle' : 'shield-checkmark-outline'}
                size={15}
                color={errorCount > 0 ? colors.danger : colors.textMuted}
              />
              <Text
                style={[
                  styles.statNum,
                  { color: errorCount > 0 ? colors.danger : colors.textMuted },
                ]}
              >
                {errorCount}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Errors</Text>
            </View>

            <View
              style={[
                styles.statBox,
                {
                  backgroundColor: colors.infoSoft,
                  borderColor: colors.isDark ? 'rgba(96,165,250,0.3)' : '#BFDBFE',
                },
              ]}
            >
              <Ionicons name="radio-outline" size={15} color={colors.primary} />
              <Text style={[styles.statNum, { color: colors.primary }]}>
                {report.totalTowers}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Towers</Text>
            </View>

            <View
              style={[
                styles.statBox,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="git-branch-outline" size={15} color={colors.textSecondary} />
              <Text style={[styles.statNum, { color: colors.text }]}>
                {report.totalPolylines}
              </Text>
              <Text style={[styles.statLbl, { color: colors.textSecondary }]}>Paths</Text>
            </View>
          </View>

          {report.totalSkipped > 0 && (
            <View
              style={[
                styles.skippedBanner,
                { backgroundColor: colors.warningSoft, borderColor: colors.warning },
              ]}
            >
              <Ionicons name="information-circle" size={15} color={colors.warning} />
              <Text style={[styles.skippedText, { color: colors.warning }]}>
                {report.totalSkipped} invalid placemark{report.totalSkipped === 1 ? '' : 's'}{' '}
                skipped automatically
              </Text>
            </View>
          )}

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {report.results.map((r, idx) => {
              const isError = r.status === 'error';
              const isReplaced = r.status === 'replaced';
              const hasWarnings = r.warnings.length > 0;

              const accentColor = isError
                ? colors.danger
                : hasWarnings
                  ? colors.warning
                  : isReplaced
                    ? colors.info
                    : colors.success;
              const cardBg = isError
                ? colors.dangerSoft
                : hasWarnings
                  ? colors.warningSoft
                  : isReplaced
                    ? colors.infoSoft
                    : colors.bg;
              const badgeLabel = isError
                ? 'Error'
                : isReplaced
                  ? 'Replaced'
                  : hasWarnings
                    ? 'Imported · Notes'
                    : 'Added';
              const statusIcon = isError
                ? 'alert-circle'
                : isReplaced
                  ? 'swap-horizontal'
                  : hasWarnings
                    ? 'warning'
                    : 'checkmark-circle';

              return (
                <View
                  key={`${r.fileName}_${idx}`}
                  style={[
                    styles.item,
                    {
                      backgroundColor: cardBg,
                      borderColor: `${accentColor}55`,
                    },
                  ]}
                >
                  <View style={[styles.itemAccent, { backgroundColor: accentColor }]} />
                  <View style={styles.itemBody}>
                    <View style={styles.itemHead}>
                      <Ionicons name={statusIcon} size={18} color={accentColor} />
                      <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={2}>
                        {r.lineName || r.fileName}
                      </Text>
                    </View>

                    <View style={styles.badgeRow}>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: `${accentColor}22`,
                            borderColor: `${accentColor}66`,
                          },
                        ]}
                      >
                        <Text style={[styles.statusBadgeText, { color: accentColor }]}>
                          {badgeLabel}
                        </Text>
                      </View>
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
                      {r.circuitType && r.circuitType !== 'UNKNOWN' ? (
                        <View style={[styles.badge, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.badgeText, { color: colors.textSecondary }]}>
                            {r.circuitType}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {isError ? (
                      <Text style={[styles.errorText, { color: colors.danger }]}>
                        {r.error || 'Could not parse this file.'}
                      </Text>
                    ) : (
                      <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                        {r.towers} towers · {r.polylines} paths · {r.polygons} polygons
                        {r.skippedPlacemarks > 0 ? ` · ${r.skippedPlacemarks} skipped` : ''}
                      </Text>
                    )}

                    {r.warnings.map((w, wi) => (
                      <Text key={wi} style={[styles.warnText, { color: colors.warning }]}>
                        • {w}
                      </Text>
                    ))}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.footer}>
            {canViewMap && (
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  onViewMap?.();
                }}
                style={[styles.btn, styles.primaryBtn, { backgroundColor: colors.primary }]}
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
                  flex: canViewMap ? 0.55 : 1,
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
    padding: 16,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    maxHeight: '86%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 14,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17.5,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  statBox: {
    flex: 1,
    borderRadius: 13,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  statNum: {
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 22,
  },
  statLbl: {
    fontSize: 11,
    fontWeight: '700',
  },
  skippedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
  },
  skippedText: {
    fontSize: 11.5,
    fontWeight: '700',
    flex: 1,
  },
  list: {
    maxHeight: 290,
    marginBottom: 14,
  },
  item: {
    flexDirection: 'row',
    borderRadius: 13,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 9,
  },
  itemAccent: {
    width: 5,
  },
  itemBody: {
    flex: 1,
    padding: 11,
    gap: 5,
  },
  itemHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  itemName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginLeft: 25,
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  itemMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 25,
  },
  errorText: {
    fontSize: 12,
    marginLeft: 25,
    fontWeight: '700',
  },
  warnText: {
    fontSize: 11.5,
    marginLeft: 25,
    lineHeight: 15.5,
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
    height: 48,
    borderRadius: 24,
  },
  primaryBtn: {
    flex: 1.25,
  },
  btnText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
});
