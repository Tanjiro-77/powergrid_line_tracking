import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import { searchTowersOffline } from '@/src/db/database';
import { LatLng, Tower } from '@/src/types/grid';
import { parseLatLngInput } from '@/src/utils/geo';

interface SearchBarProps {
  onSelectTower: (tower: Tower) => void;
  onJumpCoord: (coord: LatLng, label: string) => void;
  onOpenLayers: () => void;
  visibleLineCount: number;
}

export function SearchBar({
  onSelectTower,
  onJumpCoord,
  onOpenLayers,
  visibleLineCount,
}: SearchBarProps) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Tower[]>([]);
  const [coordHit, setCoordHit] = useState<LatLng | null>(null);
  const [searching, setSearching] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setCoordHit(null);
      setSearching(false);
      return;
    }

    const parsedCoord = parseLatLngInput(trimmed);
    setCoordHit(parsedCoord);

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const hits = await searchTowersOffline(trimmed, 20);
        setResults(hits);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 140);

    return () => clearTimeout(timer);
  }, [query]);

  const showDropdown = focused && query.trim().length > 0;

  const handleSelectTower = (tower: Tower) => {
    Keyboard.dismiss();
    setFocused(false);
    setQuery(tower.locNo ? `Loc ${tower.locNo}` : tower.name);
    onSelectTower(tower);
  };

  const handleSelectCoord = () => {
    if (!coordHit) return;
    Keyboard.dismiss();
    setFocused(false);
    onJumpCoord(coordHit, query.trim());
  };

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.surfaceFloating,
            borderColor: focused ? colors.primary : colors.border,
          },
        ]}
      >
        <Ionicons name="search" size={20} color={colors.primary} style={styles.leadIcon} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 180)}
          placeholder="Loc 42/0, AP-12, line, or lat, lng"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="characters"
        />
        {searching && (
          <ActivityIndicator size="small" color={colors.primary} style={styles.iconPad} />
        )}
        {query.length > 0 && (
          <TouchableOpacity
            onPress={() => {
              setQuery('');
              setResults([]);
              setCoordHit(null);
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.iconPad}
          >
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={onOpenLayers}
          style={[styles.layersBtn, { backgroundColor: colors.surfaceAlt }]}
          accessibilityLabel="Open Layers Sheet"
        >
          <Ionicons name="layers" size={18} color={colors.text} />
          <Text style={[styles.layersCount, { color: colors.text }]}>{visibleLineCount}</Text>
        </TouchableOpacity>
      </View>

      {showDropdown && (
        <View
          style={[
            styles.dropdown,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {coordHit && (
            <TouchableOpacity
              onPress={handleSelectCoord}
              style={[styles.resultRow, { borderBottomColor: colors.border }]}
            >
              <View style={[styles.swatch, { backgroundColor: colors.primary }]}>
                <Ionicons name="navigate" size={14} color={colors.primaryText} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  Jump to Coordinates
                </Text>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  {coordHit.latitude.toFixed(6)}, {coordHit.longitude.toFixed(6)}
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color={colors.primary} />
            </TouchableOpacity>
          )}

          {results.length > 0 ? (
            <FlatList
              data={results}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => handleSelectTower(item)}
                  style={[styles.resultRow, { borderBottomColor: colors.border }]}
                >
                  <View
                    style={[
                      styles.colorDot,
                      { backgroundColor: item.lineColor || colors.primary },
                    ]}
                  />
                  <View style={styles.rowText}>
                    <View style={styles.titleLine}>
                      <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
                        Loc {item.locNo || item.name}
                      </Text>
                      {item.towerType ? (
                        <Text
                          style={[
                            styles.miniTag,
                            { backgroundColor: colors.badgeBg, color: colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {item.towerType.split(' ')[0]}
                        </Text>
                      ) : null}
                      <Text style={[styles.kmText, { color: colors.textMuted }]}>
                        {item.cumulativeKm.toFixed(2)} km
                      </Text>
                    </View>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
                      {item.voltageLabel ? `${item.voltageLabel} · ` : ''}
                      {item.lineName || 'EHV Line'}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          ) : !coordHit && !searching ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No towers match "{query.trim()}".
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    zIndex: 40,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.25,
    paddingLeft: 12,
    paddingRight: 6,
    height: 50,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  leadIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 8,
  },
  iconPad: {
    paddingHorizontal: 6,
  },
  layersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
  },
  layersCount: {
    fontSize: 13,
    fontWeight: '800',
  },
  dropdown: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    maxHeight: 280,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  list: {
    maxHeight: 230,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  miniTag: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
    overflow: 'hidden',
  },
  kmText: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 'auto',
  },
  rowSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  emptyWrap: {
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
});
