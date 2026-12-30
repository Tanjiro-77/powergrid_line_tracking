import { useEffect, useMemo, useState } from 'react';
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
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { showGridToast } from '@/src/components/GridToast';
import {
  getReadableOnColor,
  PATROL_STATUS_DARK_TEXT,
  PATROL_STATUS_LIST,
  PATROL_STATUS_META,
} from '@/src/constants/theme';
import { useTheme } from '@/src/context/ThemeContext';
import { addPatrolLog, getTowerPatrolLogs, getTowerPhotos } from '@/src/db/database';
import { LatLng, PatrolLog, PatrolStatus, Tower, TowerPhoto } from '@/src/types/grid';
import { pickAndAttachTowerPhoto, removeTowerPhoto } from '@/src/utils/photoAttachments';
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
  onEditTower?: (tower: Tower) => void;
  onDeleteTower?: (tower: Tower) => void;
}

export function TowerSheet({
  tower,
  visible,
  userLocation,
  onClose,
  onNavigateAdjacent,
  onEditTower,
  onDeleteTower,
}: TowerSheetProps) {
  const { colors } = useTheme();
  const [selectedStatus, setSelectedStatus] = useState<PatrolStatus>('OK');
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  const [recentLogs, setRecentLogs] = useState<PatrolLog[]>([]);
  const [copiedKey, setCopiedKey] = useState<'dd' | 'dms' | null>(null);
  const [fetchedElevM, setFetchedElevM] = useState<number | null>(null);
  const [elevLoading, setElevLoading] = useState(false);
  const [showAllAttrs, setShowAllAttrs] = useState(false);
  const [photos, setPhotos] = useState<TowerPhoto[]>([]);
  const [attachingPhoto, setAttachingPhoto] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<TowerPhoto | null>(null);

  useEffect(() => {
    if (!tower || !visible) return;
    setRemark('');
    setCopiedKey(null);
    setFetchedElevM(null);
    setShowAllAttrs(false);
    setPreviewPhoto(null);
    getTowerPatrolLogs(tower.id, 4)
      .then((logs) => {
        setRecentLogs(logs);
        if (logs[0]?.status) setSelectedStatus(logs[0].status);
        else setSelectedStatus('OK');
      })
      .catch(() => setRecentLogs([]));
    getTowerPhotos(tower.id)
      .then(setPhotos)
      .catch(() => setPhotos([]));
  }, [tower?.id, visible]);

  const handleAttachPhoto = async () => {
    if (!tower || attachingPhoto) return;
    setAttachingPhoto(true);
    try {
      const saved = await pickAndAttachTowerPhoto(tower, {
        caption: remark.trim() || `${tower.voltageLabel || ''} Loc ${tower.locNo || tower.name}`,
      });
      if (saved) {
        setPhotos((prev) => [saved, ...prev]);
        showGridToast('Photo attached offline', 'success');
      }
    } catch (err: any) {
      Alert.alert('Photo Error', err?.message || 'Could not attach image.');
    } finally {
      setAttachingPhoto(false);
    }
  };

  const handleDeletePhoto = (photo: TowerPhoto) => {
    Alert.alert('Delete Photo', 'Remove this photo from local device storage?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await removeTowerPhoto(photo);
          setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
          setPreviewPhoto(null);
        },
      },
    ]);
  };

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
  const badgeFg = getReadableOnColor(accent);
  const innerCardBg = colors.isDark ? '#2C2C2E' : '#F2F2F7';
  const innerBorder = colors.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(60, 60, 67, 0.12)';
  const labelInk = colors.isDark ? 'rgba(235, 235, 245, 0.78)' : '#48484A';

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

  const handleGetElevation = async () => {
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
  };

  const typeExtValue = [tower.towerType?.trim(), tower.extension?.trim()]
    .filter(Boolean)
    .join(' / ');

  const kpiItems: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    {
      label: 'Distance',
      value: `${tower.cumulativeKm.toFixed(2)} km`,
      icon: 'analytics-outline',
    },
  ];
  if (tower.spanPrevM !== null && Number.isFinite(tower.spanPrevM)) {
    kpiItems.push({
      label: 'Prev Span',
      value: `${Math.round(tower.spanPrevM)} m`,
      icon: 'arrow-back-outline',
    });
  }
  if (tower.spanNextM !== null && Number.isFinite(tower.spanNextM)) {
    kpiItems.push({
      label: 'Next Span',
      value: `${Math.round(tower.spanNextM)} m`,
      icon: 'arrow-forward-outline',
    });
  }
  if (typeExtValue) {
    kpiItems.push({
      label: 'Type',
      value: typeExtValue,
      icon: 'construct-outline',
    });
  }

  const recognizedFields: { label: string; value: string }[] = [
    { label: 'Tower Type', value: tower.towerType },
    { label: 'Extension', value: tower.extension },
    {
      label: 'Prev / Next Span',
      value:
        tower.spanPrevM !== null || tower.spanNextM !== null
          ? `${tower.spanPrevM !== null ? Math.round(tower.spanPrevM) : '—'} m / ${
              tower.spanNextM !== null ? Math.round(tower.spanNextM) : '—'
            } m`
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

          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={styles.badgeRow}>
                <View
                  style={[
                    styles.voltageBadge,
                    { backgroundColor: accent, borderColor: accent },
                  ]}
                >
                  <Text style={[styles.voltageText, { color: badgeFg }]}>
                    {tower.voltageLabel || 'EHV'}
                    {tower.circuitType && tower.circuitType !== 'UNKNOWN'
                      ? ` ${tower.circuitType}`
                      : ''}
                  </Text>
                </View>
                {tower.category === 'substation' && (
                  <View style={[styles.categoryBadge, { backgroundColor: colors.infoSoft }]}>
                    <Ionicons name="business" size={11} color={colors.info} />
                    <Text style={[styles.categoryBadgeText, { color: colors.info }]}>
                      Substation
                    </Text>
                  </View>
                )}
                {tower.category === 'crossing' && (
                  <View style={[styles.categoryBadge, { backgroundColor: colors.warningSoft }]}>
                    <Ionicons name="warning" size={11} color={colors.warning} />
                    <Text style={[styles.categoryBadgeText, { color: colors.warning }]}>
                      Crossing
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
            <View style={styles.headerActions}>
              <BrandLogo size={28} radius={8} />
              <TouchableOpacity
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Close tower sheet"
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Responsive 2x2 Apple Glass KPI grid — zero horizontal clipping or hidden stats */}
          <View style={styles.kpiGrid}>
            {kpiItems.map((item) => (
              <View
                key={item.label}
                style={[
                  styles.kpiPill,
                  {
                    backgroundColor: innerCardBg,
                    borderColor: innerBorder,
                  },
                ]}
              >
                <View style={styles.kpiLabelRow}>
                  <Ionicons name={item.icon} size={12} color={colors.primary} />
                  <Text style={[styles.kpiLabel, { color: labelInk }]} numberOfLines={1}>
                    {item.label}
                  </Text>
                </View>
                <Text
                  style={[styles.kpiValue, { color: colors.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                >
                  {item.value}
                </Text>
              </View>
            ))}
          </View>

          {/* Sequential patrolling controls */}
          <View style={[styles.navRow, { borderColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => onNavigateAdjacent('prev')}
              style={[styles.adjBtn, { backgroundColor: innerCardBg, borderColor: innerBorder }]}
              activeOpacity={0.75}
            >
              <Ionicons name="chevron-back" size={18} color={colors.primary} />
              <Text style={[styles.adjText, { color: colors.text }]}>Prev</Text>
            </TouchableOpacity>

            <View style={styles.gpsBox}>
              <Text style={[styles.gpsLabel, { color: labelInk }]}>FROM GPS</Text>
              <Text style={[styles.gpsVal, { color: colors.primary }]}>
                {gpsDistanceM !== null ? formatDistance(gpsDistanceM) : 'No GPS'}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => onNavigateAdjacent('next')}
              style={[styles.adjBtn, { backgroundColor: innerCardBg, borderColor: innerBorder }]}
              activeOpacity={0.75}
            >
              <Text style={[styles.adjText, { color: colors.text }]}>Next</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {/* Primary CTA: Open direct turn-by-turn navigation in Google Maps */}
            <TouchableOpacity
              onPress={() =>
                launchGoogleMapsNavigation(
                  tower.latitude,
                  tower.longitude,
                  `Loc ${tower.locNo || tower.name}`
                )
              }
              style={[styles.primaryCta, { backgroundColor: '#34C759' }]}
              activeOpacity={0.85}
            >
              <Ionicons name="navigate" size={20} color="#FFFFFF" />
              <Text style={styles.primaryCtaText}>Navigate in Google Maps</Text>
            </TouchableOpacity>

            {/* 2-line Secondary Action Tiles */}
            <View style={styles.actionTileRow}>
              <TouchableOpacity
                onPress={() =>
                  sharePatrolInfo(tower, {
                    status: recentLogs[0]?.status ?? selectedStatus,
                    remark: remark || recentLogs[0]?.remark || '',
                  })
                }
                style={[
                  styles.actionTile,
                  { backgroundColor: innerCardBg, borderColor: innerBorder },
                ]}
                activeOpacity={0.75}
              >
                <View style={[styles.tileIconWrap, { backgroundColor: 'rgba(22, 163, 74, 0.14)' }]}>
                  <Ionicons name="logo-whatsapp" size={18} color="#248A3D" />
                </View>
                <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={1}>
                  Share
                </Text>
                <Text style={[styles.tileSub, { color: labelInk }]} numberOfLines={1}>
                  WhatsApp
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleGetElevation}
                disabled={elevLoading}
                style={[
                  styles.actionTile,
                  { backgroundColor: innerCardBg, borderColor: innerBorder },
                ]}
                activeOpacity={0.75}
              >
                <View style={[styles.tileIconWrap, { backgroundColor: colors.warningSoft }]}>
                  {elevLoading ? (
                    <ActivityIndicator size="small" color={colors.warning} />
                  ) : (
                    <Ionicons name="trending-up" size={18} color={colors.warning} />
                  )}
                </View>
                <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={1}>
                  {fetchedElevM !== null ? `${Math.round(fetchedElevM)} m` : 'Height RL'}
                </Text>
                <Text style={[styles.tileSub, { color: labelInk }]} numberOfLines={1}>
                  {fetchedElevM !== null ? 'MSL (DEM)' : 'Check'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => copyText(ddText, 'dd')}
                style={[
                  styles.actionTile,
                  { backgroundColor: innerCardBg, borderColor: innerBorder },
                ]}
                activeOpacity={0.75}
              >
                <View style={[styles.tileIconWrap, { backgroundColor: colors.infoSoft }]}>
                  <Ionicons name={copiedKey === 'dd' ? 'checkmark' : 'copy-outline'} size={18} color={colors.primary} />
                </View>
                <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={1}>
                  {copiedKey === 'dd' ? 'Copied!' : 'Copy GPS'}
                </Text>
                <Text style={[styles.tileSub, { color: labelInk }]} numberOfLines={1}>
                  DD Format
                </Text>
              </TouchableOpacity>
            </View>

            {/* Distinct Edit & Delete Management Row */}
            {(onEditTower || onDeleteTower) && (
              <View
                style={[
                  styles.manageCard,
                  { backgroundColor: innerCardBg, borderColor: innerBorder },
                ]}
              >
                {onEditTower && (
                  <TouchableOpacity
                    onPress={() => onEditTower(tower)}
                    style={[styles.manageBtn, { backgroundColor: colors.infoSoft }]}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="create-outline" size={17} color={colors.primary} />
                    <Text style={[styles.manageBtnText, { color: colors.primary }]}>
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
                    style={[styles.manageBtn, { backgroundColor: colors.dangerSoft }]}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="trash-outline" size={17} color={colors.danger} />
                    <Text style={[styles.manageBtnText, { color: colors.danger }]}>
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
                { backgroundColor: innerCardBg, borderColor: innerBorder },
              ]}
            >
              <View style={styles.coordRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.coordLabel, { color: labelInk }]}>
                    DECIMAL DEGREES (DD)
                  </Text>
                  <Text style={[styles.coordVal, { color: colors.text }]}>{ddText}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => copyText(ddText, 'dd')}
                  style={[styles.copyBtn, { backgroundColor: colors.surface }]}
                >
                  <Ionicons
                    name={copiedKey === 'dd' ? 'checkmark' : 'copy-outline'}
                    size={16}
                    color={copiedKey === 'dd' ? colors.success : colors.primary}
                  />
                  <Text
                    style={[
                      styles.copyText,
                      { color: copiedKey === 'dd' ? colors.success : colors.text },
                    ]}
                  >
                    {copiedKey === 'dd' ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={[styles.divider, { backgroundColor: colors.separator }]} />
              <View style={styles.coordRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.coordLabel, { color: labelInk }]}>
                    DEG MIN SEC (DMS)
                  </Text>
                  <Text style={[styles.coordVal, { color: colors.text }]}>{dmsText}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => copyText(dmsText, 'dms')}
                  style={[styles.copyBtn, { backgroundColor: colors.surface }]}
                >
                  <Ionicons
                    name={copiedKey === 'dms' ? 'checkmark' : 'copy-outline'}
                    size={16}
                    color={copiedKey === 'dms' ? colors.success : colors.primary}
                  />
                  <Text
                    style={[
                      styles.copyText,
                      { color: copiedKey === 'dms' ? colors.success : colors.text },
                    ]}
                  >
                    {copiedKey === 'dms' ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Recognized PGCIL attributes */}
            {recognizedFields.length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { color: labelInk }]}>
                  TOWER SPECIFICATIONS
                </Text>
                <View
                  style={[
                    styles.table,
                    { backgroundColor: innerCardBg, borderColor: innerBorder },
                  ]}
                >
                  {recognizedFields.map((f, i) => (
                    <View
                      key={f.label}
                      style={[
                        styles.tableRow,
                        i < recognizedFields.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: colors.separator,
                        },
                      ]}
                    >
                      <Text style={[styles.tKey, { color: labelInk }]}>{f.label}</Text>
                      <Text style={[styles.tVal, { color: colors.text }]}>{f.value}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {/* Geotagged Offline Photos */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 6 }}>
              <Text style={[styles.sectionTitle, { color: labelInk, marginTop: 0, marginBottom: 0 }]}>
                OFFLINE PHOTOS ({photos.length})
              </Text>
              <TouchableOpacity
                onPress={handleAttachPhoto}
                disabled={attachingPhoto}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 12,
                  backgroundColor: colors.infoSoft,
                }}
              >
                <Ionicons name="image-outline" size={14} color={colors.primary} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                  {attachingPhoto ? 'Saving…' : 'Attach Photo'}
                </Text>
              </TouchableOpacity>
            </View>
            {photos.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
              >
                {photos.map((ph) => (
                  <TouchableOpacity
                    key={ph.id}
                    onPress={() => setPreviewPhoto(ph)}
                    activeOpacity={0.85}
                    style={{
                      width: 84,
                      height: 84,
                      borderRadius: 12,
                      overflow: 'hidden',
                      borderWidth: 1,
                      borderColor: innerBorder,
                    }}
                  >
                    <Image
                      source={{ uri: ph.fileUri }}
                      style={{ width: '100%', height: '100%' }}
                      contentFit="cover"
                    />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            {previewPhoto && (
              <Modal
                visible
                transparent
                animationType="fade"
                onRequestClose={() => setPreviewPhoto(null)}
              >
                <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', padding: 16 }}>
                  <Image
                    source={{ uri: previewPhoto.fileUri }}
                    style={{ width: '100%', height: '65%', borderRadius: 14 }}
                    contentFit="contain"
                  />
                  <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: 'rgba(28,28,30,0.9)' }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>
                      {previewPhoto.voltageLabel} · Loc {previewPhoto.locNo}
                    </Text>
                    <Text style={{ color: '#D1D5DB', fontSize: 12, marginTop: 2 }}>
                      {previewPhoto.latitude !== null && previewPhoto.longitude !== null
                        ? formatDD(previewPhoto.latitude, previewPhoto.longitude, 5)
                        : 'No GPS'}{' '}
                      · {new Date(previewPhoto.createdAt).toLocaleString()}
                    </Text>
                    {previewPhoto.caption ? (
                      <Text style={{ color: '#93C5FD', fontSize: 12, marginTop: 4 }}>
                        {previewPhoto.caption}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                    <TouchableOpacity
                      onPress={() => handleDeletePhoto(previewPhoto)}
                      style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: '#FF3B30', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: '#FFF', fontWeight: '800' }}>Delete</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setPreviewPhoto(null)}
                      style={{ flex: 2, height: 44, borderRadius: 12, backgroundColor: '#2C2C2E', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ color: '#FFF', fontWeight: '800' }}>Close</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </Modal>
            )}

            {/* Quick Offline Patrol Tagging */}
            <Text style={[styles.sectionTitle, { color: labelInk }]}>
              QUICK OFFLINE PATROL TAG
            </Text>
            <Text style={[styles.patrolHelper, { color: colors.textSecondary }]}>
              Tap a status below, add a short note, and save offline.
            </Text>
            <View
              style={[
                styles.patrolBox,
                { backgroundColor: innerCardBg, borderColor: innerBorder },
              ]}
            >
              <View style={styles.tagGrid}>
                {PATROL_STATUS_LIST.map((st) => {
                  const meta = PATROL_STATUS_META[st];
                  const active = selectedStatus === st;
                  const chipFg = active
                    ? '#FFFFFF'
                    : colors.isDark
                      ? PATROL_STATUS_DARK_TEXT[st]
                      : meta.color;
                  return (
                    <TouchableOpacity
                      key={st}
                      onPress={() => setSelectedStatus(st)}
                      activeOpacity={0.75}
                      style={[
                        styles.statusChip,
                        {
                          backgroundColor: active
                            ? meta.color
                            : colors.isDark
                              ? meta.bgDark
                              : meta.bgLight,
                          borderColor: active
                            ? meta.color
                            : colors.isDark
                              ? PATROL_STATUS_DARK_TEXT[st]
                              : `${meta.color}99`,
                          borderWidth: active ? 1.5 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          (active
                            ? 'checkmark-circle'
                            : meta.icon) as keyof typeof Ionicons.glyphMap
                        }
                        size={14}
                        color={chipFg}
                      />
                      <Text style={[styles.statusChipText, { color: chipFg }]}>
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
                    backgroundColor: colors.isDark ? '#1C1C1E' : '#FFFFFF',
                    borderColor: innerBorder,
                    color: colors.text,
                  },
                ]}
                multiline
              />
              <TouchableOpacity
                onPress={handleSavePatrol}
                disabled={saving}
                style={[styles.saveTagBtn, { backgroundColor: colors.primary }]}
                activeOpacity={0.85}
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
                <Text style={[styles.sectionTitle, { color: labelInk }]}>
                  RECENT LOGS AT THIS TOWER
                </Text>
                {recentLogs.map((log) => {
                  const statusColor = colors.isDark
                    ? PATROL_STATUS_DARK_TEXT[log.status] || colors.primary
                    : PATROL_STATUS_META[log.status]?.color || colors.primary;
                  return (
                    <View
                      key={log.id}
                      style={[
                        styles.logItem,
                        { backgroundColor: innerCardBg, borderColor: innerBorder },
                      ]}
                    >
                      <View style={[styles.logTop, { flexWrap: 'wrap', gap: 4 }]}>
                        <View style={styles.logStatusRow}>
                          <View style={[styles.logDot, { backgroundColor: statusColor }]} />
                          <Text style={[styles.logStatus, { color: statusColor }]}>
                            {log.status}
                          </Text>
                        </View>
                        <Text style={[styles.logDate, { color: labelInk }]}>
                          {new Date(log.createdAt).toLocaleString()}
                        </Text>
                      </View>
                      {log.remark ? (
                        <Text style={[styles.logRemark, { color: colors.text }]}>
                          {log.remark}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </>
            )}

            {/* Collapsible full raw-cleaned KML metadata table */}
            {tower.attributes.length > 0 && (
              <View style={styles.attrSection}>
                <TouchableOpacity
                  onPress={() => setShowAllAttrs((prev) => !prev)}
                  style={[
                    styles.attrToggleBtn,
                    {
                      backgroundColor: innerCardBg,
                      borderColor: innerBorder,
                      borderBottomLeftRadius: showAllAttrs ? 0 : 12,
                      borderBottomRightRadius: showAllAttrs ? 0 : 12,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <View style={styles.attrToggleLeft}>
                    <Ionicons name="list-outline" size={16} color={colors.primary} />
                    <Text style={[styles.attrToggleText, { color: colors.text }]}>
                      {showAllAttrs
                        ? `Hide All ${tower.attributes.length} Attributes`
                        : `Show All ${tower.attributes.length} Attributes`}
                    </Text>
                  </View>
                  <Text style={[styles.attrChevron, { color: colors.textSecondary }]}>
                    {showAllAttrs ? '▴' : '▾'}
                  </Text>
                </TouchableOpacity>
                {showAllAttrs && (
                  <View
                    style={[
                      styles.attrTable,
                      { backgroundColor: innerCardBg, borderColor: innerBorder },
                    ]}
                  >
                    {tower.attributes.map((attr, i) => (
                      <View
                        key={`${attr.key}_${i}`}
                        style={[
                          styles.tableRow,
                          i < tower.attributes.length - 1 && {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: colors.separator,
                          },
                        ]}
                      >
                        <Text style={[styles.tKey, { color: labelInk }]}>{attr.key}</Text>
                        <Text style={[styles.tVal, { color: colors.text }]}>{attr.value}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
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
    paddingBottom: 18,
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
    alignItems: 'flex-start',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  voltageBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  voltageText: {
    fontSize: 11,
    fontWeight: '800',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  lineName: {
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 18,
    gap: 8,
    marginTop: 6,
    marginBottom: 10,
  },
  kpiPill: {
    flexBasis: '47%',
    flexGrow: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  kpiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  kpiLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.45,
  },
  kpiValue: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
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
    borderCurve: 'continuous',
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
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  gpsVal: {
    fontSize: 14.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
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
    borderRadius: 16,
    borderCurve: 'continuous',
    marginBottom: 10,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
  },
  actionTileRow: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 12,
  },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    gap: 3,
  },
  tileIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tileTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  tileSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  routeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    marginBottom: 12,
  },
  routeBannerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  manageCard: {
    flexDirection: 'row',
    gap: 8,
    padding: 6,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    marginBottom: 12,
  },
  manageBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 9,
  },
  manageBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  coordCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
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
    fontSize: 10,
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
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 8,
  },
  copyText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 4,
    marginBottom: 7,
  },
  table: {
    borderRadius: 16,
    borderCurve: 'continuous',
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
  patrolHelper: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: -3,
    marginBottom: 8,
  },
  patrolBox: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    minHeight: 38,
    paddingVertical: 7,
    borderRadius: 999,
  },
  statusChipText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  remarkInput: {
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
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
    height: 45,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  saveTagText: {
    fontSize: 14,
    fontWeight: '800',
  },
  logItem: {
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 11,
    marginBottom: 7,
  },
  logTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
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
    lineHeight: 18,
  },
  attrSection: {
    marginTop: 6,
    marginBottom: 4,
  },
  attrToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  attrToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  attrToggleText: {
    fontSize: 13,
    fontWeight: '800',
  },
  attrChevron: {
    fontSize: 15,
    fontWeight: '800',
  },
  attrTable: {
    borderWidth: 1,
    borderTopWidth: 0,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    overflow: 'hidden',
  },
});
