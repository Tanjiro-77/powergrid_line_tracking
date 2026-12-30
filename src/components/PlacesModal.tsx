import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useTheme } from '@/src/context/ThemeContext';
import {
  addSavedPlace,
  clearAllSavedPlaces,
  deleteSavedPlace,
  updateSavedPlace,
} from '@/src/db/database';
import { LatLng, PlaceCategory, SavedPlace } from '@/src/types/grid';
import { fetchFreeElevationM, formatDD, formatDMS } from '@/src/utils/geo';
import { buildGoogleMapsLink, launchGoogleMapsNavigation } from '@/src/utils/navigation';

const CATEGORIES: PlaceCategory[] = [
  'Approach Road',
  'Fault Spot',
  'Substation Gate',
  'Material Yard',
  'Crossing',
  'Custom',
];

const CAT_ICONS: Record<PlaceCategory, keyof typeof Ionicons.glyphMap> = {
  'Approach Road': 'car',
  'Fault Spot': 'flash',
  'Substation Gate': 'business',
  'Material Yard': 'cube',
  Crossing: 'warning',
  Custom: 'bookmark',
};

const CAT_TINTS: Record<PlaceCategory, string> = {
  'Approach Road': '#007AFF',
  'Fault Spot': '#FF3B30',
  'Substation Gate': '#636366',
  'Material Yard': '#AF52DE',
  Crossing: '#FF9500',
  Custom: '#FF9500',
};

interface PlacesModalProps {
  visible: boolean;
  onClose: () => void;
  places: SavedPlace[];
  targetCoord: LatLng;
  onPlacesChanged: () => Promise<void>;
  onFlyToPlace: (place: SavedPlace) => void;
}

export function PlacesModal({
  visible,
  onClose,
  places,
  targetCoord,
  onPlacesChanged,
  onFlyToPlace,
}: PlacesModalProps) {
  const { colors } = useTheme();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [latText, setLatText] = useState('');
  const [lngText, setLngText] = useState('');
  const [category, setCategory] = useState<PlaceCategory>('Approach Road');
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [filterCategory, setFilterCategory] = useState<'ALL' | PlaceCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (visible && !editingId) {
      setLatText(targetCoord.latitude.toFixed(6));
      setLngText(targetCoord.longitude.toFixed(6));
    }
  }, [visible, targetCoord.latitude, targetCoord.longitude, editingId]);

  const filteredPlaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return places.filter((p) => {
      if (filterCategory !== 'ALL' && p.category !== filterCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.note || '').toLowerCase().includes(q)
      );
    });
  }, [places, filterCategory, searchQuery]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNote('');
    setCategory('Approach Road');
    setLatText(targetCoord.latitude.toFixed(6));
    setLngText(targetCoord.longitude.toFixed(6));
  };

  const handleUseGps = async () => {
    setGpsLoading(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Needed', 'Grant location permission to use your GPS.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLatText(pos.coords.latitude.toFixed(6));
      setLngText(pos.coords.longitude.toFixed(6));
    } catch {
      Alert.alert('GPS Unavailable', 'Ensure device GPS is turned on.');
    } finally {
      setGpsLoading(false);
    }
  };

  const startEdit = (place: SavedPlace) => {
    setEditingId(place.id);
    setName(place.name);
    setNote(place.note || '');
    setCategory(place.category);
    setLatText(place.latitude.toFixed(6));
    setLngText(place.longitude.toFixed(6));
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Name Required', 'Enter a short name (e.g. "Loc 42 Jeep Entry").');
      return;
    }
    const lat = Number.parseFloat(latText);
    const lng = Number.parseFloat(lngText);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      Alert.alert('Invalid Coordinates', 'Enter valid Latitude and Longitude values.');
      return;
    }

    setSaving(true);
    try {
      let elev: number | null = null;
      try {
        elev = await fetchFreeElevationM({ latitude: lat, longitude: lng });
      } catch {
        // Offline safe
      }
      if (editingId) {
        await updateSavedPlace(editingId, {
          name: trimmed,
          category,
          note: note.trim(),
          latitude: lat,
          longitude: lng,
          elevationM: elev,
        });
        resetForm();
        await onPlacesChanged();
        Alert.alert('Updated', `"${trimmed}" updated.`);
      } else {
        await addSavedPlace({
          name: trimmed,
          category,
          note: note.trim(),
          latitude: lat,
          longitude: lng,
          elevationM: elev,
        });
        resetForm();
        await onPlacesChanged();
        Alert.alert('Place Saved Offline', `"${trimmed}" pinned to My Places.`);
      }
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save place.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (place: SavedPlace) => {
    Alert.alert('Delete Place?', `Remove "${place.name}" from My Places?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (editingId === place.id) resetForm();
          await deleteSavedPlace(place.id);
          await onPlacesChanged();
        },
      },
    ]);
  };

  const handleClearAll = () => {
    Alert.alert(
      'Clear All Saved Places?',
      `Delete all ${places.length} saved bookmark(s) permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            await clearAllSavedPlaces();
            resetForm();
            await onPlacesChanged();
          },
        },
      ]
    );
  };

  const handleShare = async (place: SavedPlace) => {
    const msg = [
      `*${place.name}* (${place.category})`,
      place.note ? `Note: ${place.note}` : '',
      place.elevationM !== null ? `RL: ${Math.round(place.elevationM)} m MSL` : '',
      `DD: ${formatDD(place.latitude, place.longitude)}`,
      `DMS: ${formatDMS(place.latitude, place.longitude)}`,
      `Map: ${buildGoogleMapsLink(place.latitude, place.longitude)}`,
    ]
      .filter(Boolean)
      .join('\n');
    await Share.share({ message: msg });
  };

  const isFiltering = filterCategory !== 'ALL' || searchQuery.trim().length > 0;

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
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <BrandLogo size={34} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>My Places</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Offline bookmarks for gates, yards, approach roads & fault spots
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* Polished Add / Edit Card */}
            <View
              style={[
                styles.addCard,
                {
                  backgroundColor: colors.bg,
                  borderColor: editingId ? colors.primary : colors.border,
                  borderWidth: editingId ? 2 : 1.5,
                },
              ]}
            >
              <View style={styles.addCardHeader}>
                <View style={styles.addCardTitleRow}>
                  <View
                    style={[
                      styles.addModeDot,
                      { backgroundColor: editingId ? colors.primary : colors.warning },
                    ]}
                  />
                  <Text
                    style={[
                      styles.secLabel,
                      { color: editingId ? colors.primary : colors.text, marginBottom: 0 },
                    ]}
                  >
                    {editingId ? 'EDIT SAVED PLACE' : 'ADD NEW BOOKMARK PIN'}
                  </Text>
                </View>
                {editingId && (
                  <TouchableOpacity
                    onPress={resetForm}
                    style={[styles.cancelPill, { backgroundColor: colors.dangerSoft }]}
                  >
                    <Ionicons name="close" size={12} color={colors.danger} />
                    <Text style={[styles.cancelPillText, { color: colors.danger }]}>
                      Cancel Edit
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.catRow}
              >
                {CATEGORIES.map((cat) => {
                  const active = cat === category;
                  const tint = CAT_TINTS[cat];
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: active ? tint : colors.surface,
                          borderColor: active ? tint : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={CAT_ICONS[cat]}
                        size={13}
                        color={active ? '#FFFFFF' : tint}
                      />
                      <Text
                        style={[
                          styles.catText,
                          { color: active ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Place name (e.g. Loc 42 Approach Turn)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <View style={styles.coordInputsRow}>
                <TextInput
                  value={latText}
                  onChangeText={setLatText}
                  placeholder="Latitude"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numbers-and-punctuation"
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                <TextInput
                  value={lngText}
                  onChangeText={setLngText}
                  placeholder="Longitude"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numbers-and-punctuation"
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
              </View>

              <View style={styles.miniRow}>
                <TouchableOpacity
                  onPress={() => {
                    setLatText(targetCoord.latitude.toFixed(6));
                    setLngText(targetCoord.longitude.toFixed(6));
                  }}
                  style={[
                    styles.miniBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons name="add-circle-outline" size={14} color={colors.text} />
                  <Text style={[styles.miniBtnText, { color: colors.text }]}>
                    Use Map Center
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleUseGps}
                  disabled={gpsLoading}
                  style={[
                    styles.miniBtn,
                    {
                      backgroundColor: colors.successSoft,
                      borderColor: `${colors.success}55`,
                    },
                  ]}
                >
                  {gpsLoading ? (
                    <ActivityIndicator size="small" color={colors.success} />
                  ) : (
                    <Ionicons name="locate" size={14} color={colors.success} />
                  )}
                  <Text style={[styles.miniBtnText, { color: colors.success }]}>
                    Use My GPS
                  </Text>
                </TouchableOpacity>
              </View>

              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Optional note (road condition, gate contact, etc.)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <TouchableOpacity
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.88}
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <>
                    <Ionicons
                      name={editingId ? 'save-outline' : 'bookmark'}
                      size={17}
                      color={colors.primaryText}
                    />
                    <Text style={[styles.saveBtnText, { color: colors.primaryText }]}>
                      {editingId ? 'Save Place Changes' : 'Save Pin Offline'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* List Header + Search + Category Filter Strip */}
            <View style={[styles.rowBetween, { marginTop: 16, marginBottom: 8 }]}>
              <Text style={[styles.secLabel, { color: colors.textMuted, marginBottom: 0 }]}>
                {isFiltering
                  ? `SAVED PLACES (${filteredPlaces.length} OF ${places.length})`
                  : `SAVED PLACES (${places.length})`}
              </Text>
              {places.length > 0 && (
                <TouchableOpacity onPress={handleClearAll}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: colors.danger }}>
                    Clear All
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {places.length > 0 && (
              <View style={styles.filterBlock}>
                <View
                  style={[
                    styles.searchBox,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="search" size={16} color={colors.textMuted} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search saved places, notes or category..."
                    placeholderTextColor={colors.textMuted}
                    style={[styles.searchInput, { color: colors.text }]}
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setSearchQuery('')}>
                      <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterRow}
                >
                  <TouchableOpacity
                    onPress={() => setFilterCategory('ALL')}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor:
                          filterCategory === 'ALL' ? colors.primary : colors.bg,
                        borderColor:
                          filterCategory === 'ALL' ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        {
                          color:
                            filterCategory === 'ALL' ? colors.primaryText : colors.text,
                        },
                      ]}
                    >
                      All ({places.length})
                    </Text>
                  </TouchableOpacity>
                  {CATEGORIES.map((cat) => {
                    const count = places.filter((p) => p.category === cat).length;
                    const active = filterCategory === cat;
                    const tint = CAT_TINTS[cat];
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => setFilterCategory(cat)}
                        style={[
                          styles.filterPill,
                          {
                            backgroundColor: active ? tint : colors.bg,
                            borderColor: active ? tint : colors.border,
                            opacity: count === 0 && !active ? 0.55 : 1,
                          },
                        ]}
                      >
                        <Ionicons
                          name={CAT_ICONS[cat]}
                          size={12}
                          color={active ? '#FFFFFF' : tint}
                        />
                        <Text
                          style={[
                            styles.filterPillText,
                            { color: active ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {cat}
                          {count > 0 ? ` (${count})` : ''}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {places.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Ionicons name="bookmarks-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Pan the map (or enter coordinates / tap GPS) to bookmark any gate, approach
                  road, or fault spot for offline reuse.
                </Text>
              </View>
            ) : filteredPlaces.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Ionicons name="search-outline" size={26} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No saved places match your current search or category filter.
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setFilterCategory('ALL');
                    setSearchQuery('');
                  }}
                  style={[styles.resetFilterBtn, { backgroundColor: colors.infoSoft }]}
                >
                  <Text style={[styles.resetFilterText, { color: colors.primary }]}>
                    Reset Filter
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              filteredPlaces.map((p) => {
                const tint = CAT_TINTS[p.category] || colors.warning;
                return (
                  <View
                    key={p.id}
                    style={[
                      styles.placeCard,
                      {
                        backgroundColor: colors.bg,
                        borderColor: editingId === p.id ? colors.primary : colors.border,
                        borderWidth: editingId === p.id ? 1.5 : 1,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() => {
                        onFlyToPlace(p);
                        onClose();
                      }}
                      style={styles.placeTop}
                    >
                      <View style={[styles.placeIcon, { backgroundColor: `${tint}22` }]}>
                        <Ionicons
                          name={CAT_ICONS[p.category] || 'bookmark'}
                          size={17}
                          color={tint}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.placeTitleRow}>
                          <Text
                            style={[styles.placeName, { color: colors.text }]}
                            numberOfLines={1}
                          >
                            {p.name}
                          </Text>
                          <View style={[styles.catBadge, { backgroundColor: `${tint}1A` }]}>
                            <Text style={[styles.catBadgeText, { color: tint }]}>
                              {p.category}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.placeMeta, { color: colors.textSecondary }]}>
                          {formatDD(p.latitude, p.longitude, 5)}
                          {p.elevationM !== null ? ` · RL ${Math.round(p.elevationM)} m` : ''}
                        </Text>
                        {p.note ? (
                          <Text style={[styles.placeNote, { color: colors.textMuted }]}>
                            {p.note}
                          </Text>
                        ) : null}
                      </View>
                    </TouchableOpacity>

                    <View style={[styles.pActions, { borderTopColor: colors.border }]}>
                      <TouchableOpacity
                        onPress={() =>
                          launchGoogleMapsNavigation(p.latitude, p.longitude, p.name)
                        }
                        style={styles.pBtn}
                      >
                        <Ionicons name="navigate" size={15} color="#34C759" />
                        <Text style={[styles.pBtnText, { color: '#34C759' }]}>Go</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => startEdit(p)} style={styles.pBtn}>
                        <Ionicons name="create-outline" size={15} color={colors.text} />
                        <Text style={[styles.pBtnText, { color: colors.text }]}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleShare(p)} style={styles.pBtn}>
                        <Ionicons name="share-social-outline" size={15} color={colors.primary} />
                        <Text style={[styles.pBtnText, { color: colors.primary }]}>Share</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDelete(p)} style={styles.pBtn}>
                        <Ionicons name="trash-outline" size={15} color={colors.danger} />
                        <Text style={[styles.pBtnText, { color: colors.danger }]}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismissArea: { flex: 1 },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    paddingBottom: 16,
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
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 19, fontWeight: '900' },
  subtitle: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
  closeBtn: { padding: 6 },
  body: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 18 },
  addCard: { borderRadius: 16, borderCurve: 'continuous', padding: 13, gap: 9 },
  addCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addCardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  addModeDot: { width: 8, height: 8, borderRadius: 4 },
  cancelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  cancelPillText: { fontSize: 11, fontWeight: '800' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  secLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 2 },
  catRow: { gap: 6, paddingBottom: 2 },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  catText: { fontSize: 11.5, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    height: 41,
    fontSize: 13.5,
    fontWeight: '600',
  },
  coordInputsRow: { flexDirection: 'row', gap: 8 },
  miniRow: { flexDirection: 'row', gap: 8 },
  miniBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniBtnText: { fontSize: 11.5, fontWeight: '800' },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 45,
    borderRadius: 999,
    borderCurve: 'continuous',
    marginTop: 2,
  },
  saveBtnText: { fontSize: 14, fontWeight: '900' },
  filterBlock: { gap: 8, marginBottom: 4 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 0,
  },
  filterRow: { gap: 6, paddingBottom: 2 },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterPillText: { fontSize: 11.5, fontWeight: '800' },
  placeCard: { borderRadius: 18,
    borderCurve: 'continuous', overflow: 'hidden', marginTop: 8 },
  placeTop: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  placeIcon: { width: 38, height: 38, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  placeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  placeName: { fontSize: 14.5, fontWeight: '800', flexShrink: 1 },
  catBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  catBadgeText: { fontSize: 9.5, fontWeight: '800' },
  placeMeta: { fontSize: 11.5, fontWeight: '600', marginTop: 2 },
  placeNote: { fontSize: 12, fontStyle: 'italic', marginTop: 2 },
  pActions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  pBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9.5,
  },
  pBtnText: { fontSize: 12, fontWeight: '700' },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 20,
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  emptyText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  resetFilterBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, marginTop: 2 },
  resetFilterText: { fontSize: 12, fontWeight: '800' },
});
