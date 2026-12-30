import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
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
import {
  deleteTowerById,
  deleteTowersBulk,
  getTowersForLine,
  moveTowerInSequence,
  reverseLineSequence,
  sortLineTowersNaturally,
} from '@/src/db/database';
import { FeatureCategory, Tower, TransmissionLine } from '@/src/types/grid';

interface TowerManagerModalProps {
  visible: boolean;
  line: TransmissionLine | null;
  onClose: () => void;
  onAddTower: (line: TransmissionLine) => void;
  onEditTower: (tower: Tower) => void;
  onLocateTower: (tower: Tower) => void;
  onChanged: () => Promise<void>;
}

const CAT_FILTERS: { key: 'ALL' | FeatureCategory; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'tower', label: 'Towers' },
  { key: 'angle_point', label: 'Angle' },
  { key: 'substation', label: 'S/S' },
  { key: 'crossing', label: 'Crossings' },
];

export function TowerManagerModal({
  visible,
  line,
  onClose,
  onAddTower,
  onEditTower,
  onLocateTower,
  onChanged,
}: TowerManagerModalProps) {
  const { colors } = useTheme();
  const [towers, setTowers] = useState<Tower[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | FeatureCategory>('ALL');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const reload = useCallback(async () => {
    if (!line) return;
    setLoading(true);
    try {
      const list = await getTowersForLine(line.id);
      setTowers(list);
    } finally {
      setLoading(false);
    }
  }, [line?.id]);

  useEffect(() => {
    if (visible && line) {
      setSearch('');
      setCatFilter('ALL');
      setSelectMode(false);
      setSelectedIds([]);
      reload();
    }
  }, [visible, line?.id, line?.updatedAt, reload]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return towers.filter((t) => {
      if (catFilter !== 'ALL' && t.category !== catFilter) return false;
      if (!q) return true;
      return (
        t.locNo.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.towerType.toLowerCase().includes(q) ||
        t.crossings.toLowerCase().includes(q)
      );
    });
  }, [towers, search, catFilter]);

  if (!line) return null;

  const isFiltering = search.trim().length > 0 || catFilter !== 'ALL';

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    Alert.alert(
      `Delete ${selectedIds.length} Towers?`,
      `This permanently removes ${selectedIds.length} selected tower(s) from "${line.name}" and recalculates all remaining spans & chainage.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Selected',
          style: 'destructive',
          onPress: async () => {
            await deleteTowersBulk(selectedIds);
            setSelectedIds([]);
            setSelectMode(false);
            await onChanged();
            await reload();
          },
        },
      ]
    );
  };

  const handleSingleDelete = (t: Tower) => {
    Alert.alert(
      'Delete Tower?',
      `Remove Loc ${t.locNo || t.name} from "${line.name}"? Spans & chainage will recalculate automatically.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteTowerById(t.id);
            await onChanged();
            await reload();
          },
        },
      ]
    );
  };

  const handleMove = async (tower: Tower, dir: 'up' | 'down') => {
    const moved = await moveTowerInSequence(tower.id, dir);
    if (moved) {
      await onChanged();
      await reload();
    }
  };

  const handleReverse = () => {
    Alert.alert(
      'Reverse Line Direction?',
      `Swap End-A ("${line.endAName}") ↔ End-B ("${line.endBName}") and reverse tower sequence & chainage?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reverse',
          onPress: async () => {
            await reverseLineSequence(line.id);
            await onChanged();
            await reload();
          },
        },
      ]
    );
  };

  const handleNaturalSort = () => {
    Alert.alert(
      'Auto-Sort Towers?',
      'Sort all towers by natural Loc No. (e.g. 1/0, 2/0, 10/0, 10A/0) and recalculate spans & chainage?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sort',
          onPress: async () => {
            await sortLineTowersNaturally(line.id);
            await onChanged();
            await reload();
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <GlassGrabber />
          <View style={styles.header}>
            <View style={[styles.colorDot, { backgroundColor: line.color }]} />
            <BrandLogo size={30} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                Manage Towers · {line.name}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {towers.length} items · {line.totalLengthKm.toFixed(2)} km · {line.endAName} →{' '}
                {line.endBName}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Action toolbar */}
          <View style={styles.toolbar}>
            <TouchableOpacity
              onPress={() => onAddTower(line)}
              style={[styles.toolBtn, { backgroundColor: colors.success }]}
            >
              <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
              <Text style={styles.toolBtnTextLight}>Add</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleNaturalSort}
              style={[
                styles.toolBtn,
                { backgroundColor: colors.bg, borderColor: colors.border, borderWidth: 1 },
              ]}
            >
              <Ionicons name="swap-vertical" size={15} color={colors.primary} />
              <Text style={[styles.toolBtnText, { color: colors.text }]}>Sort</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleReverse}
              style={[
                styles.toolBtn,
                { backgroundColor: colors.bg, borderColor: colors.border, borderWidth: 1 },
              ]}
            >
              <Ionicons name="repeat" size={15} color={colors.warning} />
              <Text style={[styles.toolBtnText, { color: colors.text }]}>Reverse</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setSelectMode((v) => !v);
                setSelectedIds([]);
              }}
              style={[
                styles.toolBtn,
                {
                  backgroundColor: selectMode ? colors.danger : colors.bg,
                  borderColor: selectMode ? colors.danger : colors.border,
                  borderWidth: 1,
                },
              ]}
            >
              <Ionicons
                name={selectMode ? 'close-circle-outline' : 'checkbox-outline'}
                size={15}
                color={selectMode ? '#FFFFFF' : colors.danger}
              />
              <Text
                style={[
                  styles.toolBtnText,
                  { color: selectMode ? '#FFFFFF' : colors.danger },
                ]}
              >
                {selectMode ? 'Cancel' : 'Select'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Subtle 1-line helper hint */}
          <Text style={[styles.helperHint, { color: colors.textMuted }]} numberOfLines={1}>
            Sort = Natural Loc order · Reverse = Swap End-A/B · Select = Bulk delete
          </Text>

          {/* Search + category filter */}
          <View style={styles.filterWrap}>
            <View
              style={[
                styles.searchBar,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search Loc No., type, crossing..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')}>
                  <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.catRow}>
              {CAT_FILTERS.map((cf) => {
                const active = catFilter === cf.key;
                return (
                  <TouchableOpacity
                    key={cf.key}
                    onPress={() => setCatFilter(cf.key)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: active ? colors.primary : colors.bg,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.catText,
                        { color: active ? colors.primaryText : colors.textSecondary },
                      ]}
                    >
                      {cf.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Bulk action bar */}
          {selectMode && (
            <View
              style={[
                styles.bulkBar,
                { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
              ]}
            >
              <Text style={[styles.bulkText, { color: colors.text }]}>
                {selectedIds.length} selected
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <TouchableOpacity onPress={() => setSelectedIds(filtered.map((t) => t.id))}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>
                    Select All
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleBulkDelete}
                  disabled={selectedIds.length === 0}
                  style={[
                    styles.bulkDelBtn,
                    {
                      backgroundColor: colors.danger,
                      opacity: selectedIds.length === 0 ? 0.45 : 1,
                    },
                  ]}
                >
                  <Ionicons name="trash-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.bulkDelText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    No towers match. Tap "+ Add" to add a tower to this line.
                  </Text>
                </View>
              }
              renderItem={({ item, index }) => {
                const selected = selectedIds.includes(item.id);
                const catStyle =
                  item.category === 'substation'
                    ? {
                        label: 'S/S',
                        fg: colors.isDark ? '#E5E5EA' : '#1C1C1E',
                        bg: colors.isDark ? 'rgba(255, 255, 255, 0.14)' : '#E5E5EA',
                        border: colors.isDark ? 'rgba(148,163,184,0.4)' : '#D1D1D6',
                      }
                    : item.category === 'crossing'
                      ? {
                          label: 'Crossing',
                          fg: colors.isDark ? '#FCD34D' : '#B45309',
                          bg: colors.isDark ? 'rgba(217,119,6,0.24)' : '#FEF3C7',
                          border: colors.isDark ? 'rgba(252,211,77,0.38)' : '#FCD34D',
                        }
                      : item.category === 'angle_point'
                        ? {
                            label: 'Angle',
                            fg: colors.isDark ? '#C4B5FD' : '#6D28D9',
                            bg: colors.isDark ? 'rgba(124,58,237,0.26)' : '#EDE9FE',
                            border: colors.isDark ? 'rgba(196,181,253,0.4)' : '#C4B5FD',
                          }
                        : {
                            label: 'Tower',
                            fg: line.color,
                            bg: `${line.color}1E`,
                            border: `${line.color}4D`,
                          };

                return (
                  <TouchableOpacity
                    activeOpacity={selectMode ? 0.7 : 1}
                    onPress={() => {
                      if (selectMode) toggleSelect(item.id);
                    }}
                    style={[
                      styles.rowCard,
                      {
                        backgroundColor: selected ? colors.dangerSoft : colors.bg,
                        borderColor: selected ? colors.danger : colors.border,
                      },
                    ]}
                  >
                    <View style={styles.rowTop}>
                      {selectMode && (
                        <Ionicons
                          name={selected ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={selected ? colors.danger : colors.textMuted}
                        />
                      )}
                      <View
                        style={[
                          styles.seqBadge,
                          { backgroundColor: catStyle.bg, borderColor: catStyle.border },
                        ]}
                      >
                        <Text style={[styles.seqText, { color: catStyle.fg }]}>
                          #{item.seqIndex + 1}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.twrTitle, { color: colors.text }]} numberOfLines={1}>
                          Loc {item.locNo || item.name}
                          {item.towerType ? ` · ${item.towerType.split(' ')[0]}` : ''}
                          {item.extension ? ` ${item.extension}` : ''}
                        </Text>
                        <Text
                          style={[styles.twrMeta, { color: colors.textSecondary }]}
                          numberOfLines={1}
                        >
                          {item.cumulativeKm.toFixed(2)} km
                          {item.spanPrevM !== null ? ` · Prev ${item.spanPrevM} m` : ''}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.catBadge,
                          { backgroundColor: catStyle.bg, borderColor: catStyle.border },
                        ]}
                      >
                        <Text style={[styles.catBadgeText, { color: catStyle.fg }]}>
                          {catStyle.label}
                        </Text>
                      </View>
                    </View>

                    {!selectMode && (
                      <View style={[styles.rowActionsBar, { borderTopColor: colors.border }]}>
                        <View style={styles.moveGroup}>
                          {!isFiltering ? (
                            <>
                              <TouchableOpacity
                                onPress={() => handleMove(item, 'up')}
                                disabled={index === 0}
                                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                style={[
                                  styles.circleBtn,
                                  {
                                    backgroundColor: colors.surface,
                                    borderColor: colors.border,
                                    opacity: index === 0 ? 0.35 : 1,
                                  },
                                ]}
                                accessibilityLabel="Move tower up"
                              >
                                <Ionicons
                                  name="arrow-up"
                                  size={17}
                                  color={colors.textSecondary}
                                />
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => handleMove(item, 'down')}
                                disabled={index === filtered.length - 1}
                                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                style={[
                                  styles.circleBtn,
                                  {
                                    backgroundColor: colors.surface,
                                    borderColor: colors.border,
                                    opacity: index === filtered.length - 1 ? 0.35 : 1,
                                  },
                                ]}
                                accessibilityLabel="Move tower down"
                              >
                                <Ionicons
                                  name="arrow-down"
                                  size={17}
                                  color={colors.textSecondary}
                                />
                              </TouchableOpacity>
                            </>
                          ) : (
                            <Text style={[styles.filterReorderHint, { color: colors.textMuted }]}>
                              Clear filter to reorder
                            </Text>
                          )}
                        </View>

                        <View style={styles.editGroup}>
                          <TouchableOpacity
                            onPress={() => onLocateTower(item)}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                            style={[
                              styles.circleBtn,
                              {
                                backgroundColor: colors.infoSoft,
                                borderColor: colors.isDark ? 'rgba(96,165,250,0.3)' : '#BFDBFE',
                              },
                            ]}
                            accessibilityLabel="Locate tower on map"
                          >
                            <Ionicons name="locate-outline" size={18} color={colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => onEditTower(item)}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                            style={[
                              styles.circleBtn,
                              {
                                backgroundColor: colors.surfaceAlt,
                                borderColor: colors.border,
                              },
                            ]}
                            accessibilityLabel="Edit tower"
                          >
                            <Ionicons name="create-outline" size={18} color={colors.text} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handleSingleDelete(item)}
                            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                            style={[
                              styles.circleBtn,
                              {
                                backgroundColor: colors.dangerSoft,
                                borderColor: colors.isDark ? 'rgba(248,113,113,0.35)' : '#FECACA',
                              },
                            ]}
                            accessibilityLabel="Delete tower"
                          >
                            <Ionicons name="trash-outline" size={18} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    height: '88%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: { width: 36, height: 4.5, borderRadius: 3, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  colorDot: { width: 12, height: 34, borderRadius: 6 },
  title: { fontSize: 16.5, fontWeight: '900' },
  subtitle: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  closeBtn: { padding: 5 },
  toolbar: {
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 16,
    marginBottom: 5,
  },
  toolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 38,
    borderRadius: 19,
    borderCurve: 'continuous',
  },
  toolBtnTextLight: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  toolBtnText: { fontSize: 12, fontWeight: '800' },
  helperHint: {
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  filterWrap: { paddingHorizontal: 16, gap: 7, marginBottom: 8 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 39,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 13.5, fontWeight: '600', paddingVertical: 4 },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catChip: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1 },
  catText: { fontSize: 11.5, fontWeight: '800' },
  bulkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  bulkText: { fontSize: 12.5, fontWeight: '800' },
  bulkDelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  bulkDelText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: 16, paddingBottom: 26, gap: 8 },
  emptyWrap: { padding: 30, alignItems: 'center' },
  emptyText: { fontSize: 13.5, textAlign: 'center' },
  rowCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  seqBadge: {
    minWidth: 38,
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
  },
  seqText: { fontSize: 11, fontWeight: '900' },
  twrTitle: { fontSize: 14, fontWeight: '800' },
  twrMeta: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  catBadgeText: { fontSize: 10.5, fontWeight: '800' },
  rowActionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  moveGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  filterReorderHint: { fontSize: 11, fontWeight: '600', fontStyle: 'italic' },
  circleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
