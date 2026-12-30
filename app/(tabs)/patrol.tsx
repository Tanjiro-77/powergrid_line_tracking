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

import { BrandLogo } from '@/src/components/BrandLogo';
import { HelpGuideModal } from '@/src/components/HelpGuideModal';
import { PATROL_STATUS_LIST, PATROL_STATUS_META } from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addPatrolLog,
  deletePatrolLog,
  deletePatrolLogsByStatus,
  getPatrolLogs,
  getSetting,
  getTowersForLine,
  setSetting,
  updatePatrolLog,
} from '@/src/db/database';
import { PatrolLog, PatrolStatus, Tower } from '@/src/types/grid';
import { exportPatrolLogsCsv } from '@/src/utils/exporters';
import { formatDD } from '@/src/utils/geo';
import { buildGoogleMapsLink } from '@/src/utils/navigation';

export default function PatrolScreen() {
  const { colors } = useTheme();
  const { settings } = useSettings();
  const { lines, requestMapJump } = useGrid();

  const [allLogs, setAllLogs] = useState<PatrolLog[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PatrolStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [helpVisible, setHelpVisible] = useState(false);
  const [workflowMap, setWorkflowMap] = useState<Record<string, 'Open' | 'In Progress' | 'Resolved'>>({});

  useEffect(() => {
    getSetting('gridtrace_defect_states_v1')
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setWorkflowMap(parsed);
      })
      .catch(() => {});
  }, []);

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
    const count = await exportPatrolLogsCsv();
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
      <View style={styles.header}>
        <View style={styles.headerTitleGroup}>
          <BrandLogo size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              Patrol Logs
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
              {hasActiveFilter
                ? `${filteredLogs.length} of ${stats.total} shown`
                : `${stats.total} offline ${stats.total === 1 ? 'log' : 'logs'}`}
            </Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => setHelpVisible(true)}
            accessibilityLabel="Patrol help guide"
            style={[
              styles.headerBtn,
              {
                width: 36,
                paddingHorizontal: 0,
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="help-circle-outline" size={19} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleExportAllCsv}
            accessibilityLabel="Export patrol logs CSV"
            style={[
              styles.headerBtn,
              {
                width: 36,
                paddingHorizontal: 0,
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="download-outline" size={18} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={openAddModal}
            style={[styles.headerBtn, styles.addHeaderBtn]}
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={[styles.headerBtnText, { color: '#FFFFFF' }]}>Log</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Unified Pro Titanium Patrol KPI Bar */}
      <View
        style={[
          styles.statsStrip,
          { backgroundColor: colors.surface, borderColor: colors.border },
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
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.border, alignSelf: 'stretch' }} />
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => setStatusFilter(statusFilter === 'OK' ? 'ALL' : 'OK')}
          style={{ flex: 1, alignItems: 'center' }}
        >
          <Text style={[styles.statValue, { color: colors.success }]}>{stats.ok}</Text>
          <Text style={[styles.statLabel, { color: colors.textMuted }]}>OK</Text>
        </TouchableOpacity>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.border, alignSelf: 'stretch' }} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.statValue, { color: stats.issues > 0 ? colors.danger : colors.text }]}>
            {stats.issues}
          </Text>
          <Text style={[styles.statLabel, { color: stats.issues > 0 ? colors.danger : colors.textMuted }]}>
            Issues
          </Text>
        </View>
      </View>

      {/* Search Logs Input */}
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons name="search-outline" size={17} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search Loc No., line name, or remark..."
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
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
        {settings.keepScreenSimple && (
          <Text style={[styles.helperHint, { color: colors.textMuted }]}>
            Tap + Add Log to record any issue (Tree, Tripping, OK, etc.) for a tower.
          </Text>
        )}
      </View>

      {/* Status filters + clear button */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        <TouchableOpacity
          onPress={() => setStatusFilter('ALL')}
          style={[
            styles.chip,
            {
              backgroundColor: statusFilter === 'ALL' ? colors.primary : colors.surface,
              borderColor: statusFilter === 'ALL' ? colors.primary : colors.border,
            },
          ]}
        >
          <Ionicons
            name="layers-outline"
            size={13}
            color={statusFilter === 'ALL' ? colors.primaryText : colors.textSecondary}
          />
          <Text
            style={[
              styles.chipText,
              { color: statusFilter === 'ALL' ? colors.primaryText : colors.text },
            ]}
          >
            All
          </Text>
          <View
            style={[
              styles.chipCountPill,
              {
                backgroundColor:
                  statusFilter === 'ALL'
                    ? colors.isDark
                      ? 'rgba(6, 19, 37, 0.22)'
                      : 'rgba(255, 255, 255, 0.24)'
                    : colors.surfaceAlt,
              },
            ]}
          >
            <Text
              style={[
                styles.chipCountText,
                { color: statusFilter === 'ALL' ? colors.primaryText : colors.textSecondary },
              ]}
            >
              {stats.total}
            </Text>
          </View>
        </TouchableOpacity>

        {PATROL_STATUS_LIST.map((st) => {
          const meta = PATROL_STATUS_META[st];
          const active = statusFilter === st;
          const count = stats.counts[st];
          return (
            <TouchableOpacity
              key={st}
              onPress={() => setStatusFilter(st)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? meta.color : colors.surface,
                  borderColor: active ? meta.color : colors.border,
                },
              ]}
            >
              <Ionicons
                name={meta.icon as keyof typeof Ionicons.glyphMap}
                size={13}
                color={active ? '#FFFFFF' : meta.color}
              />
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : meta.color }]}>
                {meta.label}
              </Text>
              <View
                style={[
                  styles.chipCountPill,
                  {
                    backgroundColor: active
                      ? 'rgba(255,255,255,0.24)'
                      : colors.isDark
                        ? meta.bgDark
                        : meta.bgLight,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipCountText,
                    { color: active ? '#FFFFFF' : meta.color },
                  ]}
                >
                  {count}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}

        {clearableCount > 0 && (
          <TouchableOpacity
            onPress={handleClearFiltered}
            style={[
              styles.chip,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}
          >
            <Ionicons name="trash-outline" size={13} color={colors.danger} />
            <Text style={[styles.chipText, { color: colors.danger }]}>
              {statusFilter === 'ALL' ? 'Clear All' : 'Clear Status'}
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <FlatList
        data={filteredLogs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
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
          return (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[styles.stripe, { backgroundColor: meta?.color || colors.primary }]} />
              <View style={styles.cardBody}>
                <View style={styles.topRow}>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: colors.isDark ? meta.bgDark : meta.bgLight },
                    ]}
                  >
                    <Ionicons
                      name={meta.icon as keyof typeof Ionicons.glyphMap}
                      size={12}
                      color={meta.color}
                    />
                    <Text style={[styles.statusText, { color: meta.color }]}>
                      {meta.label}
                    </Text>
                  </View>
                  <Text style={[styles.timeText, { color: colors.textMuted }]}>
                    {new Date(item.createdAt).toLocaleString()}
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
                        backgroundColor: colors.bg,
                        borderLeftColor: meta.color,
                      },
                    ]}
                  >
                    <Text style={[styles.remark, { color: colors.text }]}>{item.remark}</Text>
                  </View>
                ) : null}

                <View style={[styles.footerRow, { borderTopColor: colors.border }]}>
                  {item.status !== 'OK' && (
                    <TouchableOpacity
                      onPress={() => cycleDefectState(item.id)}
                      style={[
                        styles.fBtn,
                        styles.fBtnDivider,
                        { borderRightColor: colors.border },
                      ]}
                    >
                      <Ionicons
                        name={
                          (workflowMap[item.id] || 'Open') === 'Resolved'
                            ? 'checkmark-done'
                            : (workflowMap[item.id] || 'Open') === 'In Progress'
                              ? 'time-outline'
                              : 'alert-circle-outline'
                        }
                        size={15}
                        color={
                          (workflowMap[item.id] || 'Open') === 'Resolved'
                            ? '#059669'
                            : (workflowMap[item.id] || 'Open') === 'In Progress'
                              ? '#D97706'
                              : '#DC2626'
                        }
                      />
                      <Text
                        style={[
                          styles.fBtnText,
                          {
                            color:
                              (workflowMap[item.id] || 'Open') === 'Resolved'
                                ? '#059669'
                                : (workflowMap[item.id] || 'Open') === 'In Progress'
                                  ? '#D97706'
                                  : '#DC2626',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {workflowMap[item.id] === 'In Progress'
                          ? 'Progress'
                          : workflowMap[item.id] || 'Open'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => {
                      requestMapJump({ type: 'tower', towerId: item.towerId, zoom: 17 });
                      router.push('/(tabs)');
                    }}
                    style={[
                      styles.fBtn,
                      styles.fBtnDivider,
                      { borderRightColor: colors.border },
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
                      { borderRightColor: colors.border },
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
                      { borderRightColor: colors.border },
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
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  headerBtnText: { fontSize: 12, fontWeight: '800' },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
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
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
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
    backgroundColor: '#059669',
  },
  modalBtnText: { fontSize: 14.5, fontWeight: '800' },
});
