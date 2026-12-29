import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PATROL_STATUS_LIST, PATROL_STATUS_META } from '@/src/constants/theme';
import { useGrid } from '@/src/context/GridContext';
import { useTheme } from '@/src/context/ThemeContext';
import { deletePatrolLog, getPatrolLogs } from '@/src/db/database';
import { PatrolLog, PatrolStatus } from '@/src/types/grid';
import { formatDD } from '@/src/utils/geo';
import { buildGoogleMapsLink } from '@/src/utils/navigation';

export default function PatrolScreen() {
  const { colors } = useTheme();
  const { requestMapJump } = useGrid();

  const [logs, setLogs] = useState<PatrolLog[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PatrolStatus>('ALL');

  const loadLogs = useCallback(async () => {
    try {
      const rows = await getPatrolLogs({ status: statusFilter, limit: 250 });
      setLogs(rows);
    } catch {
      setLogs([]);
    }
  }, [statusFilter]);

  useFocusEffect(
    useCallback(() => {
      loadLogs();
    }, [loadLogs])
  );

  const handleDelete = (log: PatrolLog) => {
    Alert.alert(
      'Delete Patrol Log?',
      `Remove patrol entry for Loc ${log.towerLocNo}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deletePatrolLog(log.id);
            await loadLogs();
          },
        },
      ]
    );
  };

  const handleShareSingle = async (log: PatrolLog) => {
    const lines = [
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
    await Share.share({ message: lines.join('\n') });
  };

  const handleExportAllCsv = async () => {
    if (logs.length === 0) {
      Alert.alert('No Logs', 'There are no patrol logs to export.');
      return;
    }
    const header = 'Timestamp,Line,Voltage,LocNo,Status,ChainageKm,Lat,Lng,Remark';
    const csvRows = logs.map((l) => {
      const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
      return [
        esc(new Date(l.createdAt).toISOString()),
        esc(l.lineName),
        esc(l.voltageLabel),
        esc(l.towerLocNo),
        esc(l.status),
        l.cumulativeKm.toFixed(3),
        l.latitude.toFixed(6),
        l.longitude.toFixed(6),
        esc(l.remark),
      ].join(',');
    });
    await Share.share({
      title: 'GridTrace Patrol Logs CSV',
      message: [header, ...csvRows].join('\n'),
    });
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.bg }]}
    >
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>Patrol Logs</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {logs.length} local field {logs.length === 1 ? 'record' : 'records'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={handleExportAllCsv}
          style={[
            styles.exportBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons name="share-outline" size={17} color={colors.primary} />
          <Text style={[styles.exportBtnText, { color: colors.text }]}>Export CSV</Text>
        </TouchableOpacity>
      </View>

      {/* Status filters */}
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
              backgroundColor:
                statusFilter === 'ALL' ? colors.primary : colors.surface,
              borderColor: statusFilter === 'ALL' ? colors.primary : colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.chipText,
              { color: statusFilter === 'ALL' ? colors.primaryText : colors.text },
            ]}
          >
            All
          </Text>
        </TouchableOpacity>

        {PATROL_STATUS_LIST.map((st) => {
          const meta = PATROL_STATUS_META[st];
          const active = statusFilter === st;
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
              <Text
                style={[styles.chipText, { color: active ? '#FFFFFF' : meta.color }]}
              >
                {meta.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={logs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={[styles.emptyCard, { borderColor: colors.border }]}>
            <Ionicons name="clipboard-outline" size={38} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Patrol Logs</Text>
            <Text style={[styles.emptySub, { color: colors.textMuted }]}>
              Tap any tower on the Map tab to record offline inspection status (OK, Tripping,
              RoW/Tree, Foundation, Insulator, Crossing Check).
            </Text>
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
                      {
                        backgroundColor: colors.isDark ? meta.bgDark : meta.bgLight,
                      },
                    ]}
                  >
                    <Text style={[styles.statusText, { color: meta.color }]}>
                      {meta.label}
                    </Text>
                  </View>
                  <Text style={[styles.timeText, { color: colors.textMuted }]}>
                    {new Date(item.createdAt).toLocaleString()}
                  </Text>
                </View>

                <Text style={[styles.locTitle, { color: colors.text }]}>
                  Loc {item.towerLocNo}
                  {item.voltageLabel ? ` · ${item.voltageLabel}` : ''}
                </Text>
                <Text style={[styles.lineSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.lineName} ({item.cumulativeKm.toFixed(2)} km)
                </Text>

                {item.remark ? (
                  <Text style={[styles.remark, { color: colors.text }]}>
                    "{item.remark}"
                  </Text>
                ) : null}

                <View style={[styles.footerRow, { borderTopColor: colors.border }]}>
                  <TouchableOpacity
                    onPress={() => {
                      requestMapJump({ type: 'tower', towerId: item.towerId, zoom: 17 });
                      router.push('/(tabs)');
                    }}
                    style={styles.fBtn}
                  >
                    <Ionicons name="locate-outline" size={16} color={colors.primary} />
                    <Text style={[styles.fBtnText, { color: colors.primary }]}>
                      Locate on Map
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleShareSingle(item)}
                    style={styles.fBtn}
                  >
                    <Ionicons name="share-social-outline" size={16} color={colors.textSecondary} />
                    <Text style={[styles.fBtnText, { color: colors.textSecondary }]}>Share</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    style={styles.fBtn}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    <Text style={[styles.fBtnText, { color: colors.danger }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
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
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
  },
  exportBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterScroll: {
    maxHeight: 46,
  },
  filterRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
    paddingBottom: 6,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  card: {
    flexDirection: 'row',
    borderRadius: 13,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 10,
  },
  stripe: {
    width: 6,
  },
  cardBody: {
    flex: 1,
    paddingTop: 11,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  locTitle: {
    fontSize: 16,
    fontWeight: '800',
    paddingHorizontal: 12,
    marginTop: 6,
  },
  lineSub: {
    fontSize: 12.5,
    fontWeight: '600',
    paddingHorizontal: 12,
    marginTop: 2,
  },
  remark: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingHorizontal: 12,
    marginTop: 6,
  },
  footerRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
  },
  fBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
  },
  fBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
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
});
