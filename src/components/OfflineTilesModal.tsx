import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/src/components/BrandLogo';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { MapLayerType, TransmissionLine } from '@/src/types/grid';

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

function buildTileUrl(style: MapLayerType, z: number, x: number, y: number): string {
  if (style === 'NORMAL') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  }
  if (style === 'TERRAIN') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

export function OfflineTilesModal({ visible, onClose, lines }: OfflineTilesModalProps) {
  const { colors } = useTheme();
  const [selectedLineId, setSelectedLineId] = useState(lines[0]?.id || '');
  const [mapStyle, setMapStyle] = useState<MapLayerType>('SATELLITE');
  const [maxZoom, setMaxZoom] = useState(15);
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const cancelRef = useRef(false);

  const activeLine = lines.find((l) => l.id === selectedLineId) || lines[0] || null;

  const tileUrls = useMemo(() => {
    if (!activeLine?.bounds) return [];
    const { minLat, maxLat, minLng, maxLng } = activeLine.bounds;
    const minZ = Math.max(12, maxZoom - 1);
    const urls: string[] = [];
    for (let z = minZ; z <= maxZoom; z++) {
      const x1 = lngToTileX(minLng, z);
      const x2 = lngToTileX(maxLng, z);
      const y1 = latToTileY(maxLat, z);
      const y2 = latToTileY(minLat, z);
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
          urls.push(buildTileUrl(mapStyle, z, x, y));
          if (urls.length >= MAX_SAFE_TILES) return urls;
        }
      }
    }
    return urls;
  }, [activeLine, mapStyle, maxZoom]);

  const handleDownload = async () => {
    if (!activeLine || tileUrls.length === 0) {
      Alert.alert('Select Line', 'Import a line with valid coordinates first.');
      return;
    }
    cancelRef.current = false;
    setRunning(true);
    setDoneCount(0);
    setTotalCount(tileUrls.length);

    let ok = 0;
    const batch = 6;
    for (let i = 0; i < tileUrls.length; i += batch) {
      if (cancelRef.current) break;
      const chunk = tileUrls.slice(i, i + batch);
      await Promise.all(
        chunk.map((url) => Image.prefetch(url, 'disk').catch(() => false))
      );
      ok += chunk.length;
      setDoneCount(Math.min(tileUrls.length, ok));
    }

    setRunning(false);
    if (cancelRef.current) {
      showGridToast(`Cached ${ok} tiles (cancelled)`, 'warning');
    } else {
      showGridToast(`Cached ${ok} offline tiles for "${activeLine.name}"!`, 'success');
    }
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
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <BrandLogo size={34} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                Offline Corridor Tile Cache
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Pre-save free map tiles before heading to zero-signal areas
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.text} />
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
            <View style={styles.row}>
              {(['SATELLITE', 'NORMAL', 'TERRAIN'] as MapLayerType[]).map((s) => (
                <TouchableOpacity
                  key={s}
                  onPress={() => setMapStyle(s)}
                  style={[
                    styles.seg,
                    {
                      backgroundColor: mapStyle === s ? colors.primary : colors.bg,
                      borderColor: mapStyle === s ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color: mapStyle === s ? colors.primaryText : colors.text,
                    }}
                  >
                    {s === 'SATELLITE' ? 'Satellite' : s === 'NORMAL' ? 'Street' : 'Terrain'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textMuted }]}>3. DETAIL LEVEL (ZOOM)</Text>
            <View style={styles.row}>
              {[14, 15, 16].map((z) => (
                <TouchableOpacity
                  key={z}
                  onPress={() => setMaxZoom(z)}
                  style={[
                    styles.seg,
                    {
                      backgroundColor: maxZoom === z ? colors.primary : colors.bg,
                      borderColor: maxZoom === z ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color: maxZoom === z ? colors.primaryText : colors.text,
                    }}
                  >
                    Zoom {z}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View
              style={[
                styles.summaryBox,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.summaryTitle, { color: colors.text }]}>
                {tileUrls.length} tiles (≈ {Math.max(1, Math.round((tileUrls.length * 24) / 1024))} MB)
              </Text>
              <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                Safely capped at {MAX_SAFE_TILES} tiles per corridor to keep your phone fast.
              </Text>
              {running && (
                <View style={{ marginTop: 8, gap: 4 }}>
                  <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${pct}%`, backgroundColor: '#059669' },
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
                style={[styles.cta, { backgroundColor: '#059669' }]}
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
  handle: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 16, fontWeight: '900' },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closeBtn: { padding: 6 },
  body: { padding: 16, gap: 10 },
  label: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7, marginTop: 4 },
  chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
  row: { flexDirection: 'row', gap: 8 },
  seg: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBox: { borderRadius: 16, borderWidth: 1, padding: 12, marginTop: 4 },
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
    marginTop: 4,
  },
  ctaText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '900' },
});
