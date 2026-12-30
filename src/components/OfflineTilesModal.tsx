import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber, GlassSegmentedControl, IosIconTile } from '@/src/components/AppleGlass';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { MapLayerType, TransmissionLine } from '@/src/types/grid';
import {
  clearOfflineTileCache,
  createMapLibreOfflinePackIfAvailable,
  downloadAndCacheTile,
  getOfflineTileCacheStats,
} from '@/src/utils/offlineTileCache';

interface OfflineTilesModalProps {
  visible: boolean;
  onClose: () => void;
  lines: TransmissionLine[];
}

const MAX_SAFE_TILES = 220;

function lngToTileX(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function latToTileY(lat: number, z: number): number {
  const safe = Math.max(-85, Math.min(85, lat));
  const rad = (safe * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z)
  );
}

interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export function OfflineTilesModal({ visible, onClose, lines }: OfflineTilesModalProps) {
  const { colors } = useTheme();
  const [selectedLineId, setSelectedLineId] = useState(lines[0]?.id || '');
  const [mapStyle, setMapStyle] = useState<MapLayerType>('SATELLITE');
  const [maxZoom, setMaxZoom] = useState(15);
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [cacheStats, setCacheStats] = useState({ count: 0, bytes: 0 });
  const cancelRef = useRef(false);

  const refreshStats = () => {
    setCacheStats(getOfflineTileCacheStats());
  };

  useEffect(() => {
    if (visible) refreshStats();
  }, [visible]);

  const activeLine = lines.find((l) => l.id === selectedLineId) || lines[0] || null;

  const tileCoords = useMemo(() => {
    if (!activeLine?.bounds) return [];
    const { minLat, maxLat, minLng, maxLng } = activeLine.bounds;
    const minZ = Math.max(12, maxZoom - 1);
    const out: TileCoord[] = [];
    for (let z = minZ; z <= maxZoom; z++) {
      const x1 = lngToTileX(minLng, z);
      const x2 = lngToTileX(maxLng, z);
      const y1 = latToTileY(maxLat, z);
      const y2 = latToTileY(minLat, z);
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
          out.push({ z, x, y });
          if (out.length >= MAX_SAFE_TILES) return out;
        }
      }
    }
    return out;
  }, [activeLine, maxZoom]);

  const handleDownload = async () => {
    if (!activeLine || tileCoords.length === 0) {
      Alert.alert('Select Line', 'Import a line with valid coordinates first.');
      return;
    }
    cancelRef.current = false;
    setRunning(true);
    setDoneCount(0);
    setTotalCount(tileCoords.length);

    let savedOk = 0;
    let failed = 0;
    const batch = 5;
    for (let i = 0; i < tileCoords.length; i += batch) {
      if (cancelRef.current) break;
      const chunk = tileCoords.slice(i, i + batch);
      const results = await Promise.all(
        chunk.map((tc) => downloadAndCacheTile(mapStyle, tc.z, tc.x, tc.y))
      );
      for (const r of results) {
        if (r === 'downloaded' || r === 'cached') savedOk++;
        else failed++;
      }
      setDoneCount(Math.min(tileCoords.length, i + chunk.length));
    }

    // Also register a native MapLibre offline pack when running as standalone APK
    const nativePackOk = !cancelRef.current
      ? await createMapLibreOfflinePackIfAvailable(
          activeLine,
          mapStyle,
          Math.max(12, maxZoom - 1),
          maxZoom
        )
      : false;

    setRunning(false);
    refreshStats();
    if (cancelRef.current) {
      showGridToast(`Saved ${savedOk} offline tiles (cancelled)`, 'warning');
    } else if (savedOk === 0 && failed > 0) {
      showGridToast('Download failed — check internet connection', 'danger');
    } else {
      showGridToast(
        `Saved ${savedOk} offline tiles${nativePackOk ? ' + MapLibre pack' : ''} for "${activeLine.name}"!`,
        'success'
      );
    }
  };

  const handleClearCache = () => {
    Alert.alert(
      'Clear Offline Tiles',
      `Delete ${cacheStats.count} cached map tile(s) (${(cacheStats.bytes / (1024 * 1024)).toFixed(1)} MB) from device storage?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            clearOfflineTileCache();
            refreshStats();
            showGridToast('Offline tile cache cleared', 'success');
          },
        },
      ]
    );
  };

  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bg,
              borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
            },
          ]}
        >
          <GlassGrabber />
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <IosIconTile icon="cloud-download" bg="#30B0C7" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Offline Corridor Tiles
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Pre-save free tiles for zero-signal areas
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closePill, { backgroundColor: colors.surfaceAlt }]}
            >
              <Text style={[styles.closePillText, { color: colors.text }]}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={[styles.label, { color: colors.textMuted }]}>1. SELECT LINE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
              {lines.map((l) => {
                const active = l.id === activeLine?.id;
                return (
                  <TouchableOpacity
                    key={l.id}
                    onPress={() => setSelectedLineId(l.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? `${l.color}22` : colors.bg,
                        borderColor: active ? l.color : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: active ? l.color : colors.text }}>
                      {l.voltageLabel} · {l.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={[styles.label, { color: colors.textMuted }]}>2. MAP LAYER</Text>
            <GlassSegmentedControl
              value={mapStyle}
              onChange={setMapStyle}
              options={[
                { key: 'SATELLITE', label: 'Satellite', icon: 'planet-outline' },
                { key: 'NORMAL', label: 'Street', icon: 'map-outline' },
                { key: 'TERRAIN', label: 'Terrain', icon: 'trail-sign-outline' },
              ]}
              style={{ marginHorizontal: 0, marginBottom: 4 }}
            />

            <Text style={[styles.label, { color: colors.textMuted }]}>3. DETAIL LEVEL (ZOOM)</Text>
            <GlassSegmentedControl
              value={String(maxZoom)}
              onChange={(z) => setMaxZoom(Number(z))}
              options={[
                { key: '14', label: 'Zoom 14' },
                { key: '15', label: 'Zoom 15' },
                { key: '16', label: 'Zoom 16' },
              ]}
              style={{ marginHorizontal: 0, marginBottom: 4 }}
            />

            <View
              style={[
                styles.summaryBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                },
              ]}
            >
              <Text style={[styles.summaryTitle, { color: colors.text }]}>
                {tileCoords.length} tiles (≈ {Math.max(1, Math.round((tileCoords.length * 24) / 1024))} MB)
              </Text>
              <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                Stored directly on disk for offline Leaflet & MapLibre use (max {MAX_SAFE_TILES} tiles per corridor).
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: colors.textSecondary }}>
                  Cached on device: {cacheStats.count} tiles ({(cacheStats.bytes / (1024 * 1024)).toFixed(1)} MB)
                </Text>
                {cacheStats.count > 0 && !running && (
                  <TouchableOpacity onPress={handleClearCache}>
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.danger }}>
                      Clear
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              {running && (
                <View style={{ marginTop: 8, gap: 4 }}>
                  <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${pct}%`, backgroundColor: '#34C759' },
                      ]}
                    />
                  </View>
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.success }}>
                    Downloading {doneCount} / {totalCount} ({pct}%)
                  </Text>
                </View>
              )}
            </View>

            {running ? (
              <TouchableOpacity
                onPress={() => {
                  cancelRef.current = true;
                }}
                style={[styles.cta, { backgroundColor: colors.danger }]}
              >
                <Ionicons name="close-circle-outline" size={19} color="#FFFFFF" />
                <Text style={styles.ctaText}>Cancel Caching</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleDownload}
                style={[styles.cta, { backgroundColor: '#34C759' }]}
              >
                <Ionicons name="cloud-download-outline" size={19} color="#FFFFFF" />
                <Text style={styles.ctaText}>Cache Tiles for Offline Use</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    paddingBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closePill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderCurve: 'continuous' },
  closePillText: { fontSize: 13, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, marginTop: 4, marginLeft: 4 },
  chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  summaryBox: { borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderTopWidth: 1, padding: 14, marginTop: 4 },
  summaryTitle: { fontSize: 14.5, fontWeight: '900' },
  summarySub: { fontSize: 11.5, marginTop: 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 16,
    borderCurve: 'continuous',
    marginTop: 4,
  },
  ctaText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '900' },
});
