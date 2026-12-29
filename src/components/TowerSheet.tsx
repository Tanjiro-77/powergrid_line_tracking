import React, { useEffect, useMemo, useState } from 'react';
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
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PATROL_STATUS_LIST, PATROL_STATUS_META } from '@/src/constants/theme';
import { useTheme } from '@/src/context/ThemeContext';
import { addPatrolLog, getTowerPatrolLogs } from '@/src/db/database';
import { LatLng, PatrolLog, PatrolStatus, Tower } from '@/src/types/grid';
import {
  fetchFreeElevationM,
  formatDD,
  formatDistance,
  formatDMS,
  haversineMeters,
} from '@/src/utils/geo';
import { launchGoogleMapsNavigation, sharePatrolInfo } from '@/src/utils/navigation';

interface TowerSheetProps {
  tower: Tower | null;
  visible: boolean;
  userLocation: LatLng | null;
  onClose: () => void;
  onNavigateAdjacent: (direction: 'prev' | 'next') => void;
  onPreviewRoute?: (tower: Tower) => Promise<void>;
  hasActiveRoute?: boolean;
  onClearRoute?: () => void;
  routeSummary?: { distanceText: string; durationText: string } | null;
  onEditTower?: (tower: Tower) => void;
  onDeleteTower?: (tower: Tower) => void;
}

export function TowerSheet({
  tower,
  visible,
  userLocation,
  onClose,
  onNavigateAdjacent,
  onPreviewRoute,
  hasActiveRoute,
  onClearRoute,
  routeSummary,
  onEditTower,
  onDeleteTower,
}: TowerSheetProps) {
  const { colors } = useTheme();
  const [selectedStatus, setSelectedStatus] = useState<PatrolStatus>('OK');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const [recentLogs, setRecentLogs] = useState<PatrolLog[]>([]);
  const [copiedKey, setCopiedKey] = useState<'dd' | 'dms' | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [fetchedElevM, setFetchedElevM] = useState<number | null>(null);
  const [elevLoading, setElevLoading] = useState(false);

  useEffect(() => {
    if (!tower || !visible) return;
    setRemark('');
    setCopiedKey(null);
    setFetchedElevM(null);
    getTowerPatrolLogs(tower.id, 4)
      .then((logs) => {
        setRecentLogs(logs);
        if (logs[0]?.status) setSelectedStatus(logs[0].status);
        else setSelectedStatus('OK');
      })
      .catch(() => setRecentLogs([]));
  }, [tower?.id, visible]);

  const gpsDistanceM = useMemo(() => {
    if (!tower || !userLocation) return null;
    return haversineMeters(userLocation, {
      latitude: tower.latitude,
      longitude: tower.longitude,
    });
  }, [tower, userLocation]);

  if (!tower || !visible) return null;

  const ddText = formatDD(tower.latitude, tower.longitude);
  const dmsText = formatDMS(tower.latitude, tower.longitude);
  const accent = tower.lineColor || colors.primary;

  const copyText = async (value: string, key: 'dd' | 'dms') => {
    await Clipboard.setStringAsync(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSavePatrol = async () => {
    setSaving(true);
    try {
      const saved = await addPatrolLog({
        tower,
        status: selectedStatus,
        remark,
      });
      setRecentLogs((prev) => [saved, ...prev.slice(0, 3)]);
      setRemark('');
      Alert.alert(
        'Patrol Log Saved Offline',
        `Loc ${tower.locNo || tower.name} tagged as "${selectedStatus}".`
      );
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save patrol log.');
    } finally {
      setSaving(false);
    }
  };

  const handleRouteToggle = async () => {
    if (hasActiveRoute && onClearRoute) {
      onClearRoute();
      return;
    }
    if (!onPreviewRoute) return;
    setRouteLoading(true);
    try {
      await onPreviewRoute(tower);
    } catch (err: any) {
      Alert.alert('Road Route Preview', err?.message || 'Unable to load driving route.');
    } finally {
      setRouteLoading(false);
    }
  };

  const recognizedFields: { label: string; value: string }[] = [
    { label: 'Tower Type', value: tower.towerType },
    { label: 'Extension', value: tower.extension },
    {
      label: 'Prev / Next Span',
      value:
        tower.spanPrevM !== null || tower.spanNextM !== null
          ? `${tower.spanPrevM ?? '—'} m / ${tower.spanNextM ?? '—'} m`
          : '',
    },
    { label: 'Deviation Angle', value: tower.deviationAngle },
    { label: 'Foundation / Soil', value: tower.foundationType },
    { label: 'Crossings', value: tower.crossings },
    { label: 'Substation End', value: tower.substationEnd },
    {
      label: 'Elevation / RL',
      value:
        tower.elevationM !== null
          ? `${tower.elevationM.toFixed(1)} m`
          : fetchedElevM !== null
            ? `${Math.round(fetchedElevM)} m MSL (DEM)`
            : '',
    },
    { label: 'Folder', value: tower.folder },
  ].filter((f) => f.value && f.value.trim().length > 0);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.28)' }]}>
        <TouchableOpacity style={styles.dismissArea} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.voltageBadge,
                    { backgroundColor: `${accent}22`, borderColor: accent },
                  ]}
                >
                  <Text style={[styles.voltageText, { color: accent }]}>
                    {tower.voltageLabel || 'EHV'}
                    {tower.circuitType && tower.circuitType !== 'UNKNOWN'
                      ? ` ${tower.circuitType}`
                      : ''}
                  </Text>
                </View>
                <View style={[styles.kmBadge, { backgroundColor: colors.surfaceAlt }]}>
                  <Text style={[styles.kmBadgeText, { color: colors.text }]}>
                    {tower.cumulativeKm.toFixed(2)} km
                  </Text>
                </View>
                {tower.category === 'substation' && (
                  <View style={[styles.kmBadge, { backgroundColor: colors.infoSoft }]}>
                    <Text style={[styles.kmBadgeText, { color: colors.info }]}>
                      Substation
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                Loc {tower.locNo || tower.name}
              </Text>
              <Text style={[styles.lineName, { color: colors.textSecondary }]} numberOfLines={1}>
                {tower.lineName || 'POWERGRID Line'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Sequential patrolling controls */}
          <View style={[styles.navRow, { borderColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => onNavigateAdjacent('prev')}
              style={[styles.adjBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
            >
              <Ionicons name="chevron-back" size={18} color={colors.primary} />
              <Text style={[styles.adjText, { color: colors.text }]}>Prev Tower</Text>
            </TouchableOpacity>

            <View style={styles.gpsBox}>
              <Text style={[styles.gpsLabel, { color: colors.textMuted }]}>FROM GPS</Text>
              <Text style={[styles.gpsVal, { color: colors.primary }]}>
                {gpsDistanceM !== null ? formatDistance(gpsDistanceM) : 'No GPS'}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => onNavigateAdjacent('next')}
              style={[styles.adjBtn, { backgroundColor: colors.bg, borderColor: colors.border }]}
            >
              <Text style={[styles.adjText, { color: colors.text }]}>Next Tower</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* Primary CTAs */}
            <TouchableOpacity
              onPress={() =>
                launchGoogleMapsNavigation(
                  tower.latitude,
                  tower.longitude,
                  `Loc ${tower.locNo || tower.name}`
                )
              }
              style={[styles.primaryCta, { backgroundColor: '#059669' }]}
            >
              <Ionicons name="navigate" size={20} color="#FFFFFF" />
              <Text style={styles.primaryCtaText}>Navigate in Google Maps</Text>
            </TouchableOpacity>

            <View style={styles.secondaryCtaRow}>
              <TouchableOpacity
                onPress={() =>
                  sharePatrolInfo(tower, {
                    status: recentLogs[0]?.status ?? selectedStatus,
                    remark: remark || recentLogs[0]?.remark || '',
                  })
                }
                style={[
                  styles.secCta,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Ionicons name="logo-whatsapp" size={18} color="#16A34A" />
                <Text style={[styles.secCtaText, { color: colors.text }]}>Share Info</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={async () => {
                  setElevLoading(true);
                  try {
                    const rl = await fetchFreeElevationM({
                      latitude: tower.latitude,
                      longitude: tower.longitude,
                    });
                    setFetchedElevM(rl);
                  } catch (err: any) {
                    Alert.alert('Elevation Lookup', err?.message || 'Unable to fetch RL offline.');
                  } finally {
                    setElevLoading(false);
                  }
                }}
                disabled={elevLoading}
                style={[
                  styles.secCta,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                {elevLoading ? (
                  <ActivityIndicator size="small" color={colors.warning} />
                ) : (
                  <Ionicons name="trending-up" size={18} color={colors.warning} />
                )}
                <Text style={[styles.secCtaText, { color: colors.text }]}>
                  {fetchedElevM !== null ? `${Math.round(fetchedElevM)} m` : 'Get RL'}
                </Text>
              </TouchableOpacity>

              {onPreviewRoute && (
                <TouchableOpacity
                  onPress={handleRouteToggle}
                  disabled={routeLoading}
                  style={[
                    styles.secCta,
                    {
                      backgroundColor: hasActiveRoute ? colors.infoSoft : colors.surfaceAlt,
                      borderColor: hasActiveRoute ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {routeLoading ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Ionicons
                      name={hasActiveRoute ? 'close-circle' : 'car'}
                      size={18}
                      color={colors.primary}
                    />
                  )}
                  <Text style={[styles.secCtaText, { color: colors.text }]}>
                    {hasActiveRoute ? 'Clear Route' : 'Road Route'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {routeSummary && hasActiveRoute && (
              <View
                style={[
                  styles.routeBanner,
                  { backgroundColor: colors.infoSoft, borderColor: colors.primary },
                ]}
              >
                <Ionicons name="car" size={16} color={colors.primary} />
                <Text style={[styles.routeBannerText, { color: colors.text }]}>
                  Road Preview: {routeSummary.distanceText} · {routeSummary.durationText}
                </Text>
              </View>
            )}

            {/* Edit & Delete tower customization actions */}
            {(onEditTower || onDeleteTower) && (
              <View style={styles.secondaryCtaRow}>
                {onEditTower && (
                  <TouchableOpacity
                    onPress={() => onEditTower(tower)}
                    style={[
                      styles.secCta,
                      { backgroundColor: colors.infoSoft, borderColor: colors.primary },
                    ]}
                  >
                    <Ionicons name="create-outline" size={17} color={colors.primary} />
                    <Text style={[styles.secCtaText, { color: colors.primary }]}>
                      Edit Tower
                    </Text>
                  </TouchableOpacity>
                )}
                {onDeleteTower && (
                  <TouchableOpacity
                    onPress={() => {
                      Alert.alert(
                        'Delete Tower?',
                        `Remove "${tower.name}" (Loc ${tower.locNo}) from this line? Remaining spans & chainage will recalculate automatically.`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () => onDeleteTower(tower),
                          },
                        ]
                      );
                    }}
                    style={[
                      styles.secCta,
                      { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                    ]}
                  >
                    <Ionicons name="trash-outline" size={17} color={colors.danger} />
                    <Text style={[styles.secCtaText, { color: colors.danger }]}>
                      Delete Tower
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Coordinates DD & DMS */}
            <View
              style={[
                styles.coordCard,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <View style={styles.coordRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.coordLabel, { color: colors.textMuted }]}>
                    DECIMAL DEGREES (DD)
                  </Text>
                  <Text style={[styles.coordVal, { color: colors.text }]}>{ddText}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => copyText(ddText, 'dd')}
                  style={[styles.copyBtn, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Ionicons
                    name={copiedKey === 'dd' ? 'checkmark' : 'copy-outline'}
                    size={16}
                    color={copiedKey === 'dd' ? colors.success : colors.primary}
                  />
                  <Text style={[styles.copyText, { color: colors.text }]}>
                    {copiedKey === 'dd' ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.coordRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.coordLabel, { color: colors.textMuted }]}>
                    DEG MIN SEC (DMS)
                  </Text>
                  <Text style={[styles.coordVal, { color: colors.text }]}>{dmsText}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => copyText(dmsText, 'dms')}
                  style={[styles.copyBtn, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Ionicons
                    name={copiedKey === 'dms' ? 'checkmark' : 'copy-outline'}
                    size={16}
                    color={copiedKey === 'dms' ? colors.success : colors.primary}
                  />
                  <Text style={[styles.copyText, { color: colors.text }]}>
                    {copiedKey === 'dms' ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Recognized PGCIL attributes */}
            {recognizedFields.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
                  TOWER SPECIFICATIONS
                </Text>
                <View
                  style={[
                    styles.table,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  {recognizedFields.map((f, i) => (
                    <View
                      key={f.label}
                      style={[
                        styles.tableRow,
                        i < recognizedFields.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.tKey, { color: colors.textMuted }]}>{f.label}</Text>
                      <Text style={[styles.tVal, { color: colors.text }]}>{f.value}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {/* Quick Offline Patrol Tagging */}
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
              QUICK OFFLINE PATROL TAG
            </Text>
            <View
              style={[
                styles.patrolBox,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <View style={styles.tagGrid}>
                {PATROL_STATUS_LIST.map((st) => {
                  const meta = PATROL_STATUS_META[st];
                  const active = selectedStatus === st;
                  return (
                    <TouchableOpacity
                      key={st}
                      onPress={() => setSelectedStatus(st)}
                      style={[
                        styles.statusChip,
                        {
                          backgroundColor: active
                            ? meta.color
                            : colors.isDark
                              ? meta.bgDark
                              : meta.bgLight,
                          borderColor: meta.color,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusChipText,
                          { color: active ? '#FFFFFF' : meta.color },
                        ]}
                      >
                        {meta.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                value={remark}
                onChangeText={setRemark}
                placeholder="Short field remark (e.g. broken disc, bamboo tree under span)..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.remarkInput,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                multiline
              />
              <TouchableOpacity
                onPress={handleSavePatrol}
                disabled={saving}
                style={[styles.saveTagBtn, { backgroundColor: colors.primary }]}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={17} color={colors.primaryText} />
                    <Text style={[styles.saveTagText, { color: colors.primaryText }]}>
                      Save Patrol Log Locally
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* Recent patrol history for this tower */}
            {recentLogs.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
                  RECENT LOGS AT THIS TOWER
                </Text>
                {recentLogs.map((log) => (
                  <View
                    key={log.id}
                    style={[
                      styles.logItem,
                      { backgroundColor: colors.bg, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.logTop}>
                      <Text
                        style={[
                          styles.logStatus,
                          { color: PATROL_STATUS_META[log.status]?.color || colors.primary },
                        ]}
                      >
                        {log.status}
                      </Text>
                      <Text style={[styles.logDate, { color: colors.textMuted }]}>
                        {new Date(log.createdAt).toLocaleString()}
                      </Text>
                    </View>
                    {log.remark ? (
                      <Text style={[styles.logRemark, { color: colors.textSecondary }]}>
                        {log.remark}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </>
            )}

            {/* Full raw-cleaned metadata table */}
            {tower.attributes.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
                  ALL KML ATTRIBUTES ({tower.attributes.length})
                </Text>
                <View
                  style={[
                    styles.table,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  {tower.attributes.map((attr, i) => (
                    <View
                      key={`${attr.key}_${i}`}
                      style={[
                        styles.tableRow,
                        i < tower.attributes.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: colors.border,
                        },
                      ]}
                    >
                      <Text style={[styles.tKey, { color: colors.textMuted }]}>{attr.key}</Text>
                      <Text style={[styles.tVal, { color: colors.text }]}>{attr.value}</Text>
                    </View>
                  ))}
                </View>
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
    maxHeight: '84%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingBottom: 22,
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
    alignItems: 'flex-start',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
    flexWrap: 'wrap',
  },
  voltageBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  voltageText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  kmBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kmBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
  },
  lineName: {
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  adjBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
  },
  adjText: {
    fontSize: 13,
    fontWeight: '700',
  },
  gpsBox: {
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  gpsLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  gpsVal: {
    fontSize: 15,
    fontWeight: '800',
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 13,
    marginBottom: 10,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryCtaRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  secCta: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
  },
  secCtaText: {
    fontSize: 14,
    fontWeight: '700',
  },
  routeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  routeBannerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  coordCard: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 14,
  },
  coordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  coordLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  coordVal: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 9,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  copyText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 4,
    marginBottom: 7,
  },
  table: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 14,
  },
  tableRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 12,
  },
  tKey: {
    width: '38%',
    fontSize: 12.5,
    fontWeight: '700',
  },
  tVal: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  patrolBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 10,
  },
  statusChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  statusChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  remarkInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
    minHeight: 58,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  saveTagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: 10,
  },
  saveTagText: {
    fontSize: 14,
    fontWeight: '800',
  },
  logItem: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 7,
  },
  logTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logStatus: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  logDate: {
    fontSize: 11,
    fontWeight: '600',
  },
  logRemark: {
    fontSize: 12.5,
    marginTop: 4,
  },
});
