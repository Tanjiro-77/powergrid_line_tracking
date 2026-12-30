import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppleLargeHeader,
  GlassIconButton,
  GlassScreenEnter,
} from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import {
  PATROL_STATUS_DARK_TEXT,
  PATROL_STATUS_LIST,
  PATROL_STATUS_META,
} from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { getUiStrings } from '@/src/constants/i18n';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addPatrolLog,
  deletePatrolLog,
  deletePatrolLogsByStatus,
  getPatrolLogs,
  getSetting,
  getTowersForLine,
  getUnpatrolledTowers,
  setSetting,
  updatePatrolLog,
} from '@/src/db/database';
import { PatrolLog, PatrolStatus, Tower } from '@/src/types/grid';
import { exportDefectRegisterCsv } from '@/src/utils/exporters';
import { formatDD } from '@/src/utils/geo';
import { buildGoogleMapsLink } from '@/src/utils/navigation';

export default function PatrolScreen() {
  const { colors } = useTheme();
  const { settings } = useSettings();
  const t = getUiStrings(settings.language);
  const { lines, requestMapJump } = useGrid();

  const [allLogs, setAllLogs] = useState<PatrolLog[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PatrolStatus>('ALL');
  const [showUnpatrolled, setShowUnpatrolled] = useState(false);
  const [unpatrolledTowers, setUnpatrolledTowers] = useState<Tower[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!showUnpatrolled) return;
    getUnpatrolledTowers(undefined, 100)
      .then(setUnpatrolledTowers)
      .catch(() => setUnpatrolledTowers([]));
  }, [showUnpatrolled, allLogs.length]);
  const [helpVisible, setHelpVisible] = useState(false);
  const [workflowMap, setWorkflowMap] = useState<Record<string, 'Open' | 'In Progress' | 'Resolved'>>({});
  const [defectCatMap, setDefectCatMap] = useState<Record<string, 'CAT-I' | 'CAT-II' | 'CAT-III'>>({});

  useEffect(() => {
    getSetting('gridtrace_defect_states_v1')
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setWorkflowMap(parsed);
      })
      .catch(() => {});
    getSetting('gridtrace_defect_categories_v1')
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setDefectCatMap(parsed);
      })
      .catch(() => {});
  }, []);

  const getDefectCat = (log: PatrolLog): 'CAT-I' | 'CAT-II' | 'CAT-III' => {
    const saved = defectCatMap[log.id];
    if (saved) return saved;
    if (log.status === 'Tripping/Flashover') return 'CAT-I';
    if (log.status === 'Insulator/Hardware' || log.status === 'Foundation') return 'CAT-II';
    return 'CAT-III';
  };

  const cycleDefectCat = async (log: PatrolLog) => {
    const cur = getDefectCat(log);
    const next: 'CAT-I' | 'CAT-II' | 'CAT-III' =
      cur === 'CAT-I' ? 'CAT-II' : cur === 'CAT-II' ? 'CAT-III' : 'CAT-I';
    const updated = { ...defectCatMap, [log.id]: next };
    setDefectCatMap(updated);
    await setSetting('gridtrace_defect_categories_v1', JSON.stringify(updated));
  };

  const openCatCounts = useMemo(() => {
    let c1 = 0;
    let c2 = 0;
    let c3 = 0;
    for (const l of allLogs) {
      if (l.status === 'OK' || workflowMap[l.id] === 'Resolved') continue;
      const cat = getDefectCat(l);
      if (cat === 'CAT-I') c1++;
      else if (cat === 'CAT-II') c2++;
      else c3++;
    }
    return { c1, c2, c3 };
  }, [allLogs, workflowMap, defectCatMap]);

  const cycleDefectState = async (logId: string) => {
    const cur = workflowMap[logId] || 'Open';
    const next: 'Open' | 'In Progress' | 'Resolved' =
      cur === 'Open' ? 'In Progress' : cur === 'In Progress' ? 'Resolved' : 'Open';
    const updated = { ...workflowMap, [logId]: next };
    setWorkflowMap(updated);
    await setSetting('gridtrace_defect_states_v1', JSON.stringify(updated));
  };

  // Add / Edit patrol log modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<PatrolLog | null>(null);
  const [formLineId, setFormLineId] = useState('');
  const [formTowers, setFormTowers] = useState<Tower[]>([]);
  const [formTowerId, setFormTowerId] = useState('');
  const [formStatus, setFormStatus] = useState<PatrolStatus>('OK');
  const [formRemark, setFormRemark] = useState('');

  const loadLogs = useCallback(async () => {
    try {
      const rows = await getPatrolLogs({ status: 'ALL', limit: 250 });
      setAllLogs(rows);
    } catch {
      setAllLogs([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadLogs();
    }, [loadLogs])
  );

  useEffect(() => {
    if (!editorOpen || editingLog || !formLineId) {
      setFormTowers([]);
      return;
    }
    getTowersForLine(formLineId)
      .then((list) => {
        setFormTowers(list);
        if (list.length > 0 && !list.some((t) => t.id === formTowerId)) {
          setFormTowerId(list[0].id);
        }
      })
      .catch(() => setFormTowers([]));
  }, [editorOpen, editingLog, formLineId]);

  const stats = useMemo(() => {
    const counts: Record<PatrolStatus, number> = {
      OK: 0,
      'Tripping/Flashover': 0,
      'RoW/Tree': 0,
      Foundation: 0,
      'Insulator/Hardware': 0,
      'Crossing Check': 0,
    };
    for (const log of allLogs) {
      if (log.status in counts) {
        counts[log.status] += 1;
      }
    }
    const total = allLogs.length;
    const ok = counts.OK;
    const issues = total - ok;
    return { total, ok, issues, counts };
  }, [allLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allLogs.filter((log) => {
      if (statusFilter !== 'ALL' && log.status !== statusFilter) return false;
      if (!q) return true;
      return (
        log.towerLocNo.toLowerCase().includes(q) ||
        log.lineName.toLowerCase().includes(q) ||
        (log.remark || '').toLowerCase().includes(q) ||
        (log.voltageLabel || '').toLowerCase().includes(q)
      );
    });
  }, [allLogs, statusFilter, searchQuery]);

  const openAddModal = () => {
    if (lines.length === 0) {
      Alert.alert(
        'No Lines Loaded',
        'Import a line or load sample data on the Lines tab before adding a patrol log.'
      );
      return;
    }
    setEditingLog(null);
    setFormLineId(lines[0].id);
    setFormStatus('OK');
    setFormRemark('');
    setEditorOpen(true);
  };

  const openEditModal = (log: PatrolLog) => {
    setEditingLog(log);
    setFormStatus(log.status);
    setFormRemark(log.remark || '');
    setEditorOpen(true);
  };

  const handleSaveModal = async () => {
    if (editingLog) {
      await updatePatrolLog(editingLog.id, { status: formStatus, remark: formRemark });
      setEditorOpen(false);
      await loadLogs();
      return;
    }
    const tower = formTowers.find((t) => t.id === formTowerId);
    if (!tower) {
      Alert.alert('Select a Tower', 'Choose the inspected tower first.');
      return;
    }
    await addPatrolLog({ tower, status: formStatus, remark: formRemark });
    setEditorOpen(false);
    await loadLogs();
  };

  const handleDelete = (log: PatrolLog) => {
    Alert.alert('Delete Patrol Log?', `Remove patrol entry for Loc ${log.towerLocNo}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deletePatrolLog(log.id);
          await loadLogs();
        },
      },
    ]);
  };

  const handleClearFiltered = () => {
    const targetCount = statusFilter === 'ALL' ? allLogs.length : stats.counts[statusFilter];
    if (targetCount === 0) return;
    const label = statusFilter === 'ALL' ? 'ALL' : `"${statusFilter}"`;
    Alert.alert(
      `Clear ${label} Logs?`,
      `Delete ${targetCount} patrol log record(s) with status ${label}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await deletePatrolLogsByStatus(statusFilter);
            await loadLogs();
          },
        },
      ]
    );
  };

  const handleShareSingle = async (log: PatrolLog) => {
    const linesText = [
      `*POWERGRID Patrol Log*`,
      `Line: ${log.lineName}`,
      `Loc No.: ${log.towerLocNo}`,
      `Status: ${log.status}`,
      log.remark ? `Remark: ${log.remark}` : '',
      `Chainage: ${log.cumulativeKm.toFixed(2)} km`,
      `Time: ${new Date(log.createdAt).toLocaleString()}`,
      `Coords: ${formatDD(log.latitude, log.longitude)}`,
      `Map: ${buildGoogleMapsLink(log.latitude, log.longitude)}`,
    ].filter(Boolean);
    await Share.share({ message: linesText.join('\n') });
  };

  const handleExportAllCsv = async () => {
    const count = await exportDefectRegisterCsv();
    if (count === 0) {
      Alert.alert('No Logs', 'There are no patrol logs to export.');
    }
  };

  const hasActiveFilter = statusFilter !== 'ALL' || searchQuery.trim().length > 0;
  const clearableCount = statusFilter === 'ALL' ? allLogs.length : stats.counts[statusFilter];

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <AppleLargeHeader
        title={t.patrolTitle}
        subtitle={
          hasActiveFilter
            ? `${filteredLogs.length} of ${stats.total} shown`
            : `${stats.total} offline ${stats.total === 1 ? 'log' : 'logs'}`
        }
        leading={<BrandLogo size={36} />}
        trailing={
          <>
            <GlassIconButton
              icon="help-circle-outline"
              onPress={() => setHelpVisible(true)}
              accessibilityLabel="Patrol help guide"
            />
            <GlassIconButton
              icon="download-outline"
              onPress={handleExportAllCsv}
              accessibilityLabel="Export patrol logs CSV"
            />
            <GlassIconButton
              icon="add"
              active
              size={21}
              onPress={openAddModal}
              accessibilityLabel="Add patrol log"
            />
          </>
        }
      />

      <FlatList
        data={filteredLogs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews
        ListHeaderComponent={
          <GlassScreenEnter triggerKey="patrol-hdr">
            {/* Compact Apple Inset Stats Ribbon */}
            <View
              style={[
                styles.statsStrip,
                {
                  marginHorizontal: 0,
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setStatusFilter('ALL')}
                style={{ flex: 1, alignItems: 'center' }}
              >
                <Text style={[styles.statValue, { color: statusFilter === 'ALL' ? colors.primary : colors.text }]}>
                  {stats.total}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Total</Text>
              </TouchableOpacity>
              <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.separator, alignSelf: 'stretch' }} />
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setStatusFilter(statusFilter === 'OK' ? 'ALL' : 'OK')}
                style={{ flex: 1, alignItems: 'center' }}
              >
                <Text style={[styles.statValue, { color: colors.success }]}>{stats.ok}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>OK</Text>
              </TouchableOpacity>
              <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.separator, alignSelf: 'stretch' }} />
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={[styles.statValue, { color: stats.issues > 0 ? colors.danger : colors.text }]}>
                  {stats.issues}
                </Text>
                <Text style={[styles.statLabel, { color: stats.issues > 0 ? colors.danger : colors.textMuted }]}>
                  Issues
                </Text>
              </View>
            </View>

            {/* iOS Spotlight Search Bar */}
            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: colors.glassTrack,
                  borderColor: 'transparent',
                  borderRadius: 13,
                  marginBottom: settings.keepScreenSimple ? 5 : 10,
                },
              ]}
            >
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search Loc No., line or remark..."
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                style={[styles.searchInput, { color: colors.text }]}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
            {settings.keepScreenSimple && (
              <Text style={[styles.helperHint, { color: colors.textMuted, marginTop: 0, marginBottom: 9 }]}>
                Tap + above to log any tower status offline.
              </Text>
            )}

            {/* Open CAT-I / CAT-II / CAT-III Defect Summary */}
            {(openCatCounts.c1 > 0 || openCatCounts.c2 > 0 || openCatCounts.c3 > 0) && (
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                <View style={{ flex: 1, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,59,48,0.14)', alignItems: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#FF3B30' }}>
                    CAT-I: {openCatCounts.c1}
                  </Text>
                </View>
                <View style={{ flex: 1, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(255,149,0,0.14)', alignItems: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#FF9500' }}>
                    CAT-II: {openCatCounts.c2}
                  </Text>
                </View>
                <View style={{ flex: 1, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(52,199,89,0.14)', alignItems: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#34C759' }}>
                    CAT-III: {openCatCounts.c3}
                  </Text>
                </View>
              </View>
            )}

            {/* Status filter chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -16, marginBottom: 10 }}
              contentContainerStyle={styles.filterRow}
            >
              <TouchableOpacity
                onPress={() => {
                  setShowUnpatrolled(false);
                  setStatusFilter('ALL');
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: statusFilter === 'ALL' && !showUnpatrolled ? colors.primary : colors.glassTrack,
                    borderColor: 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: statusFilter === 'ALL' && !showUnpatrolled ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {t.all}
                </Text>
                <View
                  style={[
                    styles.chipCountPill,
                    {
                      backgroundColor:
                        statusFilter === 'ALL' && !showUnpatrolled ? 'rgba(255,255,255,0.24)' : colors.surface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipCountText,
                      { color: statusFilter === 'ALL' && !showUnpatrolled ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {stats.total}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowUnpatrolled((prev) => !prev)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: showUnpatrolled ? '#FF9500' : colors.glassTrack,
                    borderColor: 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: showUnpatrolled ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {t.unpatrolled}
                </Text>
              </TouchableOpacity>

              {PATROL_STATUS_LIST.map((st) => {
                const meta = PATROL_STATUS_META[st];
                const active = statusFilter === st;
                const count = stats.counts[st];
                const fg = active ? '#FFFFFF' : colors.isDark ? PATROL_STATUS_DARK_TEXT[st] : meta.color;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setStatusFilter(st)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? meta.color : colors.glassTrack,
                        borderColor: 'transparent',
                      },
                    ]}
                  >
                    <Ionicons name={meta.icon as keyof typeof Ionicons.glyphMap} size={13} color={fg} />
                    <Text style={[styles.chipText, { color: fg }]}>{meta.label}</Text>
                    <View
                      style={[
                        styles.chipCountPill,
                        { backgroundColor: active ? 'rgba(255,255,255,0.24)' : colors.surface },
                      ]}
                    >
                      <Text style={[styles.chipCountText, { color: fg }]}>{count}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}

              {clearableCount > 0 && (
                <TouchableOpacity
                  onPress={handleClearFiltered}
                  style={[
                    styles.chip,
                    { backgroundColor: colors.dangerSoft, borderColor: 'transparent' },
                  ]}
                >
                  <Ionicons name="trash-outline" size={13} color={colors.danger} />
                  <Text style={[styles.chipText, { color: colors.danger }]}>
                    {statusFilter === 'ALL' ? 'Clear All' : 'Clear'}
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>

            {showUnpatrolled && (
              <View
                style={{
                  marginTop: 6,
                  marginBottom: 10,
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: '#FF9500',
                  gap: 6,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#FF9500' }}>
                  UNPATROLLED TOWERS ({unpatrolledTowers.length})
                </Text>
                {unpatrolledTowers.length === 0 ? (
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    Every loaded tower has at least one patrol log!
                  </Text>
                ) : (
                  unpatrolledTowers.slice(0, 12).map((tw) => (
                    <View
                      key={tw.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: 4,
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.separator,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                          Loc {tw.locNo || tw.name}
                        </Text>
                        <Text style={{ fontSize: 11, color: colors.textMuted }} numberOfLines={1}>
                          {tw.voltageLabel} · {tw.lineName}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => {
                          requestMapJump({
                            type: 'tower',
                            towerId: tw.id,
                            lineId: tw.lineId,
                            latitude: tw.latitude,
                            longitude: tw.longitude,
                            zoom: 17,
                          });
                        }}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 10,
                          backgroundColor: colors.infoSoft,
                        }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primary }}>
                          Map
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>
            )}
          </GlassScreenEnter>
        }
        ListEmptyComponent={
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <BrandLogo size={44} halo style={{ marginBottom: 4 }} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {hasActiveFilter ? 'No Matching Logs' : 'No Patrol Logs Yet'}
            </Text>
            <Text style={[styles.emptySub, { color: colors.textMuted }]}>
              {hasActiveFilter
                ? 'Try clearing your search query or switching to a different status filter.'
                : 'Tap "+ Add Log" above or tap any tower on the Map tab to record offline inspection status (OK, Tripping, RoW/Tree, Foundation, Insulator, Crossing Check).'}
            </Text>
            {hasActiveFilter && (
              <TouchableOpacity
                onPress={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                }}
                style={[styles.emptyResetBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.emptyResetText, { color: colors.primaryText }]}>
                  Reset Filters
                </Text>
              </TouchableOpacity>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const meta = PATROL_STATUS_META[item.status];
          const statusFg = colors.isDark ? PATROL_STATUS_DARK_TEXT[item.status] : meta.color;
          return (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[styles.stripe, { backgroundColor: meta?.color || colors.primary }]} />
              <View style={styles.cardBody}>
                <View style={[styles.topRow, { flexWrap: 'wrap', gap: 6 }]}>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: colors.isDark ? meta.bgDark : meta.bgLight },
                    ]}
                  >
                    <Ionicons
                      name={meta.icon as keyof typeof Ionicons.glyphMap}
                      size={12}
                      color={statusFg}
                    />
                    <Text style={[styles.statusText, { color: statusFg }]}>
                      {meta.label}
                    </Text>
                  </View>
                  {item.status !== 'OK' && (() => {
                    const wf = workflowMap[item.id] || 'Open';
                    const cat = getDefectCat(item);
                    const catColor =
                      cat === 'CAT-I' ? '#FF3B30' : cat === 'CAT-II' ? '#FF9500' : '#34C759';
                    const catBg =
                      cat === 'CAT-I'
                        ? 'rgba(255,59,48,0.16)'
                        : cat === 'CAT-II'
                          ? 'rgba(255,149,0,0.16)'
                          : 'rgba(52,199,89,0.16)';
                    const wfColor =
                      wf === 'Resolved'
                        ? colors.success
                        : wf === 'In Progress'
                          ? colors.warning
                          : colors.danger;
                    const wfBg =
                      wf === 'Resolved'
                        ? colors.successSoft
                        : wf === 'In Progress'
                          ? colors.warningSoft
                          : colors.dangerSoft;
                    return (
                      <>
                        <TouchableOpacity
                          onPress={() => cycleDefectCat(item)}
                          activeOpacity={0.75}
                          style={[styles.statusBadge, { backgroundColor: catBg }]}
                        >
                          <Text style={[styles.statusText, { color: catColor }]}>{cat}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => cycleDefectState(item.id)}
                          activeOpacity={0.75}
                          style={[styles.statusBadge, { backgroundColor: wfBg }]}
                        >
                          <Ionicons
                            name={
                              wf === 'Resolved'
                                ? 'checkmark-done'
                                : wf === 'In Progress'
                                  ? 'time-outline'
                                  : 'alert-circle-outline'
                            }
                            size={12}
                            color={wfColor}
                          />
                          <Text style={[styles.statusText, { color: wfColor }]}>
                            {wf}
                          </Text>
                        </TouchableOpacity>
                      </>
                    );
                  })()}
                  <Text style={[styles.timeText, { color: colors.textMuted, marginLeft: 'auto' }]}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </Text>
                </View>

                <View style={styles.locRow}>
                  <Text style={[styles.locTitle, { color: colors.text }]}>
                    Loc {item.towerLocNo}
                  </Text>
                  {item.voltageLabel ? (
                    <View
                      style={[
                        styles.voltagePill,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.voltagePillText, { color: colors.textSecondary }]}>
                        {item.voltageLabel}
                      </Text>
                    </View>
                  ) : null}
                  <View
                    style={[
                      styles.kmPill,
                      { backgroundColor: colors.infoSoft },
                    ]}
                  >
                    <Text style={[styles.kmPillText, { color: colors.primary }]}>
                      {item.cumulativeKm.toFixed(2)} km
                    </Text>
                  </View>
                </View>

                <Text style={[styles.lineSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.lineName}
                </Text>

                {item.remark ? (
                  <View
                    style={[
                      styles.remarkBox,
                      {
                        backgroundColor: colors.isDark ? '#2C2C2E' : '#F2F2F7',
                        borderLeftColor: meta.color,
                      },
                    ]}
                  >
                    <Text style={[styles.remark, { color: colors.text }]}>{item.remark}</Text>
                  </View>
                ) : null}

                <View style={[styles.footerRow, { borderTopColor: colors.separator }]}>
                  <TouchableOpacity
                    onPress={() => {
                      requestMapJump({ type: 'tower', towerId: item.towerId, zoom: 17 });
                      router.push('/(tabs)');
                    }}
                    style={[
                      styles.fBtn,
                      styles.fBtnDivider,
                      { borderRightColor: colors.separator },
                    ]}
                  >
                    <Ionicons name="locate-outline" size={16} color={colors.primary} />
                    <Text style={[styles.fBtnText, { color: colors.primary }]}>Map</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => openEditModal(item)}
                    style={[
                      styles.fBtn,
                      styles.fBtnDivider,
                      { borderRightColor: colors.separator },
                    ]}
                  >
                    <Ionicons name="create-outline" size={16} color={colors.text} />
                    <Text style={[styles.fBtnText, { color: colors.text }]}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleShareSingle(item)}
                    style={[
                      styles.fBtn,
                      styles.fBtnDivider,
                      { borderRightColor: colors.separator },
                    ]}
                  >
                    <Ionicons name="share-social-outline" size={16} color={colors.textSecondary} />
                    <Text style={[styles.fBtnText, { color: colors.textSecondary }]}>Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => handleDelete(item)} style={styles.fBtn}>
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    <Text style={[styles.fBtnText, { color: colors.danger }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        }}
      />

      {/* Add / Edit Patrol Log Modal */}
      <Modal
        visible={editorOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setEditorOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  {editingLog ? `Edit Log · Loc ${editingLog.towerLocNo}` : 'Add Patrol Log'}
                </Text>
                <Text style={[styles.modalSub, { color: colors.textMuted }]}>
                  {editingLog
                    ? editingLog.lineName
                    : 'Record an offline tower inspection entry'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setEditorOpen(false)}
                accessibilityLabel="Close modal"
                style={[styles.modalCloseBtn, { backgroundColor: colors.surfaceAlt }]}
              >
                <Ionicons name="close" size={18} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollBody}
            >
              {!editingLog && (
                <>
                  <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                    SELECT LINE
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.modalChipScroll}
                  >
                    {lines.map((l) => {
                      const active = l.id === formLineId;
                      return (
                        <TouchableOpacity
                          key={l.id}
                          onPress={() => setFormLineId(l.id)}
                          style={[
                            styles.modalPill,
                            {
                              backgroundColor: active ? `${l.color}22` : colors.bg,
                              borderColor: active ? l.color : colors.border,
                            },
                          ]}
                        >
                          <View
                            style={[styles.lineColorDot, { backgroundColor: l.color }]}
                          />
                          <Text
                            style={[
                              styles.modalPillText,
                              { color: active ? l.color : colors.text },
                            ]}
                          >
                            {l.voltageLabel} · {l.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <Text style={[styles.modalLabel, { color: colors.textMuted }]}>
                    SELECT TOWER ({formTowers.length})
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.modalChipScroll}
                  >
                    {formTowers.map((t) => {
                      const active = t.id === formTowerId;
                      return (
                        <TouchableOpacity
                          key={t.id}
                          onPress={() => setFormTowerId(t.id)}
                          style={[
                            styles.modalPill,
                            {
                              backgroundColor: active ? colors.primary : colors.bg,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.modalPillText,
                              { color: active ? colors.primaryText : colors.text },
                            ]}
                          >
                            {t.locNo || t.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </>
              )}

              <Text style={[styles.modalLabel, { color: colors.textMuted }]}>STATUS</Text>
              <View style={styles.chipWrap}>
                {PATROL_STATUS_LIST.map((st) => {
                  const meta = PATROL_STATUS_META[st];
                  const active = formStatus === st;
                  return (
                    <TouchableOpacity
                      key={st}
                      onPress={() => setFormStatus(st)}
                      style={[
                        styles.modalPill,
                        {
                          backgroundColor: active ? meta.color : colors.bg,
                          borderColor: active ? meta.color : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={meta.icon as keyof typeof Ionicons.glyphMap}
                        size={14}
                        color={active ? '#FFFFFF' : meta.color}
                      />
                      <Text
                        style={[
                          styles.modalPillText,
                          { color: active ? '#FFFFFF' : meta.color },
                        ]}
                      >
                        {meta.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.modalLabel, { color: colors.textMuted }]}>REMARK</Text>
              <TextInput
                value={formRemark}
                onChangeText={setFormRemark}
                placeholder="Observation (e.g. insulator flashover, tree branch near phase)"
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.remarkInput,
                  { backgroundColor: colors.bg, borderColor: colors.border, color: colors.text },
                ]}
              />

              <View style={styles.modalBtns}>
                <TouchableOpacity
                  onPress={() => setEditorOpen(false)}
                  style={[styles.modalBtn, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Text style={[styles.modalBtnText, { color: colors.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSaveModal}
                  style={[styles.modalBtn, styles.modalSaveBtn]}
                >
                  <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                  <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                    {editingLog ? 'Save Changes' : 'Save Log'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <HelpGuideModal
        visible={helpVisible}
        onClose={() => setHelpVisible(false)}
        initialTab="patrol"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
  },
  headerTitleGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerActions: { flexDirection: 'row', gap: 6 },
  title: { fontSize: 22, fontWeight: '900' },
  subtitle: { fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
  },
  addHeaderBtn: {
    backgroundColor: '#34C759',
    borderColor: '#34C759',
  },
  headerBtnText: { fontSize: 12, fontWeight: '800' },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 11,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 20,
  },
  statLabel: { fontSize: 11, fontWeight: '700', marginTop: 1 },
  searchWrap: {
    paddingHorizontal: 16,
    marginBottom: 9,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    paddingVertical: 0,
  },
  helperHint: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 6,
    paddingHorizontal: 2,
  },
  filterScroll: { maxHeight: 46 },
  filterRow: { paddingHorizontal: 16, gap: 7, alignItems: 'center', paddingBottom: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  chipText: { fontSize: 12, fontWeight: '800' },
  chipCountPill: {
    minWidth: 20,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCountText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28 },
  card: {
    flexDirection: 'row',
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  stripe: { width: 5 },
  cardBody: { flex: 1, paddingTop: 11 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: { fontSize: 11.5, fontWeight: '800' },
  timeText: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  locTitle: { fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  voltagePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  voltagePillText: { fontSize: 10.5, fontWeight: '800' },
  kmPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kmPillText: { fontSize: 10.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  lineSub: { fontSize: 12.5, fontWeight: '600', paddingHorizontal: 12, marginTop: 3 },
  remarkBox: {
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderLeftWidth: 3,
  },
  remark: { fontSize: 12.5, lineHeight: 18, fontWeight: '500' },
  footerRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 11,
  },
  fBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
  },
  fBtnDivider: {
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  fBtnText: { fontSize: 12, fontWeight: '800' },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 9,
    marginTop: 20,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800' },
  emptySub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyResetBtn: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  emptyResetText: { fontSize: 12.5, fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 16 },
  modalCard: { borderRadius: 20, borderWidth: 1, maxHeight: '88%', overflow: 'hidden' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: { fontSize: 18, fontWeight: '900' },
  modalSub: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScrollBody: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 20 },
  modalLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginTop: 14,
    marginBottom: 8,
  },
  modalChipScroll: { gap: 8, paddingBottom: 4 },
  modalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  modalPillText: { fontSize: 12.5, fontWeight: '800' },
  lineColorDot: { width: 8, height: 8, borderRadius: 4 },
  remarkInput: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingTop: 11,
    height: 88,
    fontSize: 13.5,
    textAlignVertical: 'top',
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 18 },
  modalBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveBtn: {
    backgroundColor: '#34C759',
  },
  modalBtnText: { fontSize: 14.5, fontWeight: '800' },
});
