import React, { useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/src/context/ThemeContext';
import { addSavedPlace, deleteSavedPlace } from '@/src/db/database';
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
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState<PlaceCategory>('Approach Road');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Name Required', 'Enter a short name (e.g. "Loc 42 Jeep Entry").');
      return;
    }
    setSaving(true);
    try {
      let elev: number | null = null;
      try {
        elev = await fetchFreeElevationM(targetCoord);
      } catch {
        // Offline safe — elevation is optional
      }
      await addSavedPlace({
        name: trimmed,
        category,
        note: note.trim(),
        latitude: targetCoord.latitude,
        longitude: targetCoord.longitude,
        elevationM: elev,
      });
      setName('');
      setNote('');
      await onPlacesChanged();
      Alert.alert('Place Saved Offline', `"${trimmed}" pinned to My Places.`);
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
          await deleteSavedPlace(place.id);
          await onPlacesChanged();
        },
      },
    ]);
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
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View style={[styles.iconBox, { backgroundColor: colors.warningSoft }]}>
              <Ionicons name="bookmark" size={20} color={colors.warning} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>My Places</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Offline bookmarks · Current pin {formatDD(targetCoord.latitude, targetCoord.longitude, 4)}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* Add current map center */}
            <View
              style={[
                styles.addCard,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.secLabel, { color: colors.textMuted }]}>
                PIN CURRENT MAP CENTER
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.catRow}
              >
                {CATEGORIES.map((cat) => {
                  const active = cat === category;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: active ? colors.primary : colors.surface,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={CAT_ICONS[cat]}
                        size={13}
                        color={active ? colors.primaryText : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.catText,
                          { color: active ? colors.primaryText : colors.text },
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
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.primaryText} />
                ) : (
                  <>
                    <Ionicons name="add-circle" size={18} color={colors.primaryText} />
                    <Text style={[styles.saveBtnText, { color: colors.primaryText }]}>
                      Save Pin Offline
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* Saved places list */}
            <Text style={[styles.secLabel, { color: colors.textMuted, marginTop: 14 }]}>
              SAVED PLACES ({places.length})
            </Text>

            {places.length === 0 ? (
              <View style={[styles.emptyCard, { borderColor: colors.border }]}>
                <Ionicons name="bookmarks-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Pan the map (or toggle Crosshair) to any gate, approach road, or fault spot
                  and save it here for instant offline reuse.
                </Text>
              </View>
            ) : (
              places.map((p) => (
                <View
                  key={p.id}
                  style={[
                    styles.placeCard,
                    { backgroundColor: colors.bg, borderColor: colors.border },
                  ]}
                >
                  <TouchableOpacity
                    onPress={() => {
                      onFlyToPlace(p);
                      onClose();
                    }}
                    style={styles.placeTop}
                  >
                    <View style={[styles.placeIcon, { backgroundColor: colors.warningSoft }]}>
                      <Ionicons
                        name={CAT_ICONS[p.category] || 'bookmark'}
                        size={17}
                        color={colors.warning}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.placeName, { color: colors.text }]}>{p.name}</Text>
                      <Text style={[styles.placeMeta, { color: colors.textSecondary }]}>
                        {p.category} · {formatDD(p.latitude, p.longitude, 5)}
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
                      <Ionicons name="navigate" size={15} color="#059669" />
                      <Text style={[styles.pBtnText, { color: '#059669' }]}>Navigate</Text>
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
              ))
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
    paddingBottom: 16,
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
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 1,
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  addCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  secLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  catRow: {
    gap: 6,
    paddingBottom: 2,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  catText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: 10,
    marginTop: 2,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  placeCard: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 8,
  },
  placeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
  },
  placeIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeName: {
    fontSize: 15,
    fontWeight: '800',
  },
  placeMeta: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  placeNote: {
    fontSize: 12,
    marginTop: 2,
  },
  pActions: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
  },
  pBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  emptyText: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
});
