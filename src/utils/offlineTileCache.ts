import { Directory, File, Paths } from 'expo-file-system';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import { getFreeMapStyle } from '@/src/constants/mapStyles';
import { MapLayerType, TransmissionLine } from '@/src/types/grid';

const TILE_ROOT_NAME = 'gridtrace_tiles';

function getStyleKey(style: MapLayerType): string {
  if (style === 'NORMAL') return 'NORMAL';
  if (style === 'TERRAIN') return 'TERRAIN';
  return 'SATELLITE';
}

export function buildEsriTileUrl(style: MapLayerType, z: number, x: number, y: number): string {
  if (style === 'NORMAL') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  }
  if (style === 'TERRAIN') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

function getTileFile(style: MapLayerType, z: number, x: number, y: number): File {
  const key = getStyleKey(style);
  const dir = new Directory(Paths.document, TILE_ROOT_NAME, key, String(z), String(x));
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return new File(dir, `${y}.jpg`);
}

function getTileFileReadOnly(style: MapLayerType, z: number, x: number, y: number): File {
  const key = getStyleKey(style);
  return new File(Paths.document, TILE_ROOT_NAME, key, String(z), String(x), `${y}.jpg`);
}

/**
 * Download an Esri map tile directly into private persistent disk storage
 * (`Paths.document/gridtrace_tiles/...`) so both online cache and offline WebView
 * fallback serve real pixels with zero network.
 */
export async function downloadAndCacheTile(
  style: MapLayerType,
  z: number,
  x: number,
  y: number
): Promise<'downloaded' | 'cached' | 'failed'> {
  try {
    const dest = getTileFileReadOnly(style, z, x, y);
    if (dest.exists && (dest.size ?? 0) > 100) {
      return 'cached';
    }
    const url = buildEsriTileUrl(style, z, x, y);
    const res = await fetch(url);
    if (!res.ok) return 'failed';
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 100) return 'failed';
    const target = getTileFile(style, z, x, y);
    target.write(new Uint8Array(buf));
    return 'downloaded';
  } catch {
    return 'failed';
  }
}

/**
 * Return a `data:image/jpeg;base64,...` URI for a cached tile, or `null` if absent.
 * Used by LeafletMap's WebView offline tile fallback bridge.
 */
export async function readCachedTileDataUrl(
  style: MapLayerType,
  z: number,
  x: number,
  y: number
): Promise<string | null> {
  try {
    const f = getTileFileReadOnly(style, z, x, y);
    if (!f.exists) return null;
    const b64 = await f.base64();
    if (!b64 || b64.length < 64) return null;
    return `data:image/jpeg;base64,${b64}`;
  } catch {
    return null;
  }
}

function walkTileStats(dir: Directory): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  if (!dir.exists) return { count, bytes };
  let items: Array<Directory | File> = [];
  try {
    items = dir.list();
  } catch {
    return { count, bytes };
  }
  for (const item of items) {
    if (item instanceof Directory) {
      const sub = walkTileStats(item);
      count += sub.count;
      bytes += sub.bytes;
    } else if (item instanceof File) {
      count += 1;
      bytes += item.size ?? 0;
    }
  }
  return { count, bytes };
}

export function getOfflineTileCacheStats(): { count: number; bytes: number } {
  try {
    const root = new Directory(Paths.document, TILE_ROOT_NAME);
    return walkTileStats(root);
  } catch {
    return { count: 0, bytes: 0 };
  }
}

export function clearOfflineTileCache(): boolean {
  try {
    const root = new Directory(Paths.document, TILE_ROOT_NAME);
    if (root.exists) {
      root.delete();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * On standalone Android APK builds with `@maplibre/maplibre-react-native`, also
 * register a real native MapLibre offline pack for zero-network 60-FPS pan/zoom.
 * Safely no-ops inside Expo Go where MapLibre native modules are unavailable.
 */
export async function createMapLibreOfflinePackIfAvailable(
  line: TransmissionLine,
  style: MapLayerType,
  minZoom: number,
  maxZoom: number
): Promise<boolean> {
  const isExpoGo =
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === 'expo';
  if (isExpoGo || Platform.OS !== 'android' || !line.bounds) return false;

  try {
    const MapLibre = require('@maplibre/maplibre-react-native');
    const manager = MapLibre?.offlineManager;
    if (!manager?.createPack) return false;
    const styleUrl = getFreeMapStyle(style, true);
    const { minLat, maxLat, minLng, maxLng } = line.bounds;
    const packName = `gridtrace_${line.id}_${getStyleKey(style)}_z${maxZoom}`;
    await manager.createPack(
      {
        name: packName,
        styleURL: JSON.stringify(styleUrl),
        minZoom,
        maxZoom,
        bounds: [
          [maxLng, maxLat],
          [minLng, minLat],
        ],
      },
      () => {},
      () => {}
    );
    return true;
  } catch {
    return false;
  }
}
