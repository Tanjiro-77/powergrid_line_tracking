import { type ComponentRef, useEffect, useRef, useState } from 'react';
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
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';

import type { BlurTargetRef } from '@/src/components/AppleGlass';
import { BrandLogo } from '@/src/components/BrandLogo';
import { useTheme } from '@/src/context/ThemeContext';
import { searchTowersOffline } from '@/src/db/database';
import { LatLng, Tower } from '@/src/types/grid';
import { parseLatLngInput } from '@/src/utils/geo';

interface SearchBarProps {
  onSelectTower: (tower: Tower) => void;
  onJumpCoord: (coord: LatLng, label: string) => void;
  onOpenLayers: () => void;
  visibleLineCount: number;
  blurTarget?: BlurTargetRef;
}

const QUICK_SEARCH_CHIPS: { label: string; query: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Loc 1', query: '1', icon: 'location-outline' },
  { label: '400kV', query: '400kV', icon: 'flash-outline' },
  { label: '765kV', query: '765kV', icon: 'flash' },
  { label: 'Substation', query: 'Substation', icon: 'business-outline' },
];

export function SearchBar({
  onSelectTower,
  onJumpCoord,
  onOpenLayers,
  visibleLineCount,
  blurTarget,
}: SearchBarProps) {
  const { colors } = useTheme();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Tower[]>([]);
  const [coordHit, setCoordHit] = useState<LatLng | null>(null);
  const [searching, setSearching] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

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

  const trimmedQuery = query.trim();
  const showResultsDropdown = focused && trimmedQuery.length > 0;
  const showTipsDropdown = focused && trimmedQuery.length === 0;

  const cancelPendingBlur = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  const handleSelectTower = (tower: Tower) => {
    cancelPendingBlur();
    Keyboard.dismiss();
    setFocused(false);
    setQuery(tower.locNo ? `Loc ${tower.locNo}` : tower.name);
    onSelectTower(tower);
  };

  const handleSelectCoord = () => {
    if (!coordHit) return;
    cancelPendingBlur();
    Keyboard.dismiss();
    setFocused(false);
    onJumpCoord(coordHit, trimmedQuery);
  };

  const handleQuickChip = (chipQuery: string) => {
    cancelPendingBlur();
    setQuery(chipQuery);
    setFocused(true);
    inputRef.current?.focus();
  };

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: blurTarget
              ? colors.isDark
                ? 'rgba(24, 24, 28, 0.56)'
                : 'rgba(255, 255, 255, 0.64)'
              : colors.surfaceFloating,
            borderColor: focused
              ? colors.primary
              : colors.isDark
                ? colors.glassRim
                : colors.glassOuter,
            borderTopColor: focused
              ? colors.primary
              : colors.isDark
                ? colors.glassRimTop
                : colors.glassRim,
            overflow: 'hidden',
          },
        ]}
      >
        {blurTarget && (
          <BlurView
            tint={colors.isDark ? 'systemMaterialDark' : 'systemMaterialLight'}
            intensity={58}
            blurReductionFactor={3.5}
            blurTarget={blurTarget}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={[StyleSheet.absoluteFill, { borderRadius: 26 }]}
          />
        )}
        <View
          style={[
            styles.searchBadge,
            { backgroundColor: focused ? colors.infoSoft : 'transparent' },
          ]}
        >
          <Ionicons name="search" size={18} color={colors.primary} />
        </View>
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          onFocus={() => {
            cancelPendingBlur();
            setFocused(true);
          }}
          onBlur={() => {
            cancelPendingBlur();
            blurTimerRef.current = setTimeout(() => setFocused(false), 180);
          }}
          placeholder="Search Loc No., line, or lat, lng"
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
              cancelPendingBlur();
              setQuery('');
              setResults([]);
              setCoordHit(null);
              inputRef.current?.focus();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.iconPad}
            accessibilityLabel="Clear search"
          >
            <Ionicons name="close-circle" size={19} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        <View
          style={[
            styles.divider,
            {
              backgroundColor: colors.isDark
                ? 'rgba(148, 163, 184, 0.2)'
                : colors.border,
            },
          ]}
        />
        <TouchableOpacity
          onPress={onOpenLayers}
          activeOpacity={0.78}
          style={[
            styles.layersBtn,
            {
              backgroundColor:
                visibleLineCount > 0
                  ? colors.infoSoft
                  : colors.surfaceAlt,
              borderColor:
                visibleLineCount > 0
                  ? colors.isDark
                    ? 'rgba(56, 189, 248, 0.35)'
                    : 'rgba(2, 132, 199, 0.28)'
                  : colors.border,
            },
          ]}
          accessibilityLabel="Open Layers Sheet"
        >
          <Ionicons
            name="layers"
            size={16}
            color={visibleLineCount > 0 ? colors.primary : colors.text}
          />
          <Text
            style={[
              styles.layersLabel,
              { color: visibleLineCount > 0 ? colors.primary : colors.text },
            ]}
          >
            Layers
          </Text>
          <View
            style={[
              styles.countBadge,
              {
                backgroundColor:
                  visibleLineCount > 0 ? colors.primary : colors.textMuted,
              },
            ]}
          >
            <Text style={[styles.countBadgeText, { color: colors.primaryText }]}>
              {visibleLineCount}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {showTipsDropdown && (
        <View
          style={[
            styles.dropdown,
            {
              backgroundColor: colors.surface,
              borderColor: colors.isDark
                ? 'rgba(148, 163, 184, 0.24)'
                : colors.border,
            },
          ]}
        >
          <View style={styles.tipsBody}>
            <View style={styles.tipsHeader}>
              <BrandLogo size={24} radius={7} />
              <Text style={[styles.tipsTitle, { color: colors.text }]}>
                Quick Search Tips
              </Text>
            </View>
            <Text style={[styles.tipsHint, { color: colors.textSecondary }]}>
              Find towers by Loc No. (e.g. 42/0), line name, voltage, or paste{' '}
              <Text style={[styles.tipsMono, { color: colors.text }]}>lat, lng</Text>{' '}
              coordinates to jump directly.
            </Text>
            <View style={styles.chipsRow}>
              {QUICK_SEARCH_CHIPS.map((chip) => (
                <TouchableOpacity
                  key={chip.label}
                  onPress={() => handleQuickChip(chip.query)}
                  activeOpacity={0.75}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: colors.isDark ? colors.surfaceAlt : colors.bg,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons name={chip.icon} size={13} color={colors.primary} />
                  <Text style={[styles.chipText, { color: colors.text }]}>
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      )}

      {showResultsDropdown && (
        <View
          style={[
            styles.dropdown,
            {
              backgroundColor: colors.surface,
              borderColor: colors.isDark
                ? 'rgba(148, 163, 184, 0.24)'
                : colors.border,
            },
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
                      styles.colorDotWrap,
                      { backgroundColor: `${item.lineColor || colors.primary}22` },
                    ]}
                  >
                    <View
                      style={[
                        styles.colorDot,
                        { backgroundColor: item.lineColor || colors.primary },
                      ]}
                    />
                  </View>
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
                  <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            />
          ) : !coordHit && !searching ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="search-outline" size={20} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No towers match "{trimmedQuery}". Try a Loc No., voltage, or lat, lng.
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
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    paddingLeft: 8,
    paddingRight: 6,
    height: 50,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  searchBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    paddingVertical: 8,
  },
  iconPad: {
    paddingHorizontal: 5,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    marginHorizontal: 5,
  },
  layersBtn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 50,
    height: 38,
    paddingHorizontal: 8,
    borderRadius: 19,
    borderWidth: 1,
  },
  layersLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: 1,
  },
  countBadge: {
    position: 'absolute',
    top: -5,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    includeFontPadding: false,
  },
  dropdown: {
    marginTop: 7,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    maxHeight: 290,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  tipsBody: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  tipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tipsTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.15,
  },
  tipsHint: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  tipsMono: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  list: {
    maxHeight: 236,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  colorDotWrap: {
    width: 24,
    height: 24,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 9,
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
    fontSize: 14.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  miniTag: {
    fontSize: 10.5,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  kmText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 'auto',
    fontVariant: ['tabular-nums'],
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  emptyWrap: {
    padding: 16,
    alignItems: 'center',
    gap: 6,
  },
  emptyText: {
    fontSize: 12.5,
    fontWeight: '500',
    textAlign: 'center',
  },
});
