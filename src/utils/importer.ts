import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

import { getVoltageClassCounts, saveParsedLine } from '@/src/db/database';
import { parseKmlOrKmzFile } from '@/src/parsers/kmlParser';
import { ImportFileResult, ImportReport } from '@/src/types/grid';

function getLocalGridDirectory(): Directory {
  const dir = new Directory(Paths.document, 'gridtrace_files');
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function cleanDisplayFileName(rawName: string, fallbackUri?: string): string {
  let candidate = rawName || '';
  if (!candidate && fallbackUri) {
    candidate = fallbackUri.split('/').pop() || '';
  }
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // Keep raw string if malformed URI sequence
  }
  // Strip Android SAF prefixes like "primary:Download/Line.kml" or "raw:/storage/..."
  const colonIdx = candidate.lastIndexOf(':');
  if (colonIdx !== -1 && colonIdx < candidate.length - 1) {
    candidate = candidate.slice(colonIdx + 1);
  }
  const slashIdx = candidate.lastIndexOf('/');
  if (slashIdx !== -1 && slashIdx < candidate.length - 1) {
    candidate = candidate.slice(slashIdx + 1);
  }
  return candidate.trim() || 'transmission_line.kml';
}

function isZipBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
  );
}

function decodeUtf8Safe(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {
      // Fall through to manual decoder
    }
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const c = bytes[i++];
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c >= 0xc0 && c < 0xe0 && i < bytes.length) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (c >= 0xe0 && c < 0xf0 && i + 1 < bytes.length) {
      out += String.fromCharCode(
        ((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
      );
    } else if (c >= 0xf0 && i + 2 < bytes.length) {
      const code =
        ((c & 0x07) << 18) |
        ((bytes[i++] & 0x3f) << 12) |
        ((bytes[i++] & 0x3f) << 6) |
        (bytes[i++] & 0x3f);
      const adj = code - 0x10000;
      out += String.fromCharCode(0xd800 + (adj >> 10), 0xdc00 + (adj & 0x3ff));
    }
  }
  return out;
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = (clean.length * 3) / 4 - padding;
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const triple =
      (lookup[clean.charCodeAt(i)] << 18) |
      (lookup[clean.charCodeAt(i + 1)] << 12) |
      (lookup[clean.charCodeAt(i + 2)] << 6) |
      lookup[clean.charCodeAt(i + 3)];
    if (p < outLen) out[p++] = (triple >> 16) & 255;
    if (p < outLen) out[p++] = (triple >> 8) & 255;
    if (p < outLen) out[p++] = triple & 255;
  }
  return out;
}

/**
 * 3-tier resilient Android file reader designed to NEVER hit
 * `Missing 'READ' permission` on Expo Go or scoped Android 11-15 SAF URIs:
 *   1. `File.bytes()` (lossless binary, works on foreign content:// URIs)
 *   2. `File.base64()` (lossless binary fallback)
 *   3. `fetch(uri)` -> `arrayBuffer()` (reads via Android ContentResolver directly)
 */
async function readRawBytesResilient(uri: string, file?: File): Promise<Uint8Array> {
  const errors: string[] = [];
  const f = file ?? new File(uri);

  try {
    const bytes = await f.bytes();
    if (bytes && bytes.length > 0) return new Uint8Array(bytes);
    errors.push('File.bytes() returned empty');
  } catch (err: any) {
    errors.push(err?.message || 'File.bytes() failed');
  }

  try {
    const b64 = await f.base64();
    if (b64 && b64.length > 0) return base64ToBytes(b64);
    errors.push('File.base64() returned empty');
  } catch (err: any) {
    errors.push(err?.message || 'File.base64() failed');
  }

  try {
    const res = await fetch(uri);
    const buf = await res.arrayBuffer();
    if (buf && buf.byteLength > 0) return new Uint8Array(buf);
    errors.push('fetch() returned empty');
  } catch (err: any) {
    errors.push(err?.message || 'fetch() failed');
  }

  throw new Error(
    `Could not read file on this device (${errors[0] || 'access denied'}). Try copying the file into your Download folder and picking it again.`
  );
}

/**
 * Read a picked KML or KMZ file into either `{ text }` or `{ bytes }` using
 * content-sniffing (ZIP magic bytes vs XML) so files work even if Android
 * stripped or renamed the extension.
 */
async function readKmlOrKmzPayload(
  uri: string,
  fileName: string,
  file?: File
): Promise<{
  effectiveFileName: string;
  payload: { text?: string; bytes?: Uint8Array };
  rawBytes: Uint8Array;
}> {
  const lower = fileName.toLowerCase();
  const f = file ?? new File(uri);

  // Fast path: for obvious .kml text files try File.text() directly first
  if (lower.endsWith('.kml')) {
    try {
      const text = await f.text();
      if (text && text.trim().length > 0) {
        return {
          effectiveFileName: fileName,
          payload: { text },
          rawBytes: new Uint8Array(0),
        };
      }
    } catch {
      // Fall through to resilient byte reader
    }
  }

  const rawBytes = await readRawBytesResilient(uri, f);
  const looksLikeZip = isZipBytes(rawBytes) || lower.endsWith('.kmz');

  if (looksLikeZip) {
    const effectiveFileName = lower.endsWith('.kmz') ? fileName : `${fileName}.kmz`;
    return {
      effectiveFileName,
      payload: { bytes: rawBytes },
      rawBytes,
    };
  }

  // Strip BOM and whitespace before sniffing
  const text = decodeUtf8Safe(rawBytes);
  const looksLikeXml =
    lower.endsWith('.kml') ||
    /<\s*(?:\?xml|kml|[a-z0-9]+:kml|Document|Placemark)\b/i.test(text.slice(0, 8000));

  if (!looksLikeXml) {
    throw new Error('Not a valid KML or KMZ file. Please select Google Earth .kml or .kmz survey files.');
  }

  return {
    effectiveFileName: lower.endsWith('.kml') ? fileName : `${fileName}.kml`,
    payload: { text },
    rawBytes,
  };
}

/**
 * Persist a private local backup copy strictly inside the app's own directory
 * by writing the already-read data (avoids re-reading SAF content:// URIs).
 */
async function persistLocalBackup(
  fileName: string,
  payload: { text?: string; bytes?: Uint8Array }
): Promise<string | null> {
  try {
    const dir = getLocalGridDirectory();
    const target = new File(dir, `${Date.now()}_${sanitizeFileName(fileName)}`);
    if (payload.text !== undefined) {
      await target.write(payload.text);
      return target.uri;
    }
    if (payload.bytes && payload.bytes.length > 0) {
      await target.write(payload.bytes);
      return target.uri;
    }
    return null;
  } catch {
    // Non-fatal: parsed geometry is already saved in SQLite
    return null;
  }
}

function collectKmlFilesRecursive(dir: Directory, out: File[], depth = 0): void {
  if (depth > 3 || out.length >= 100) return;
  let entries: (Directory | File)[] = [];
  try {
    entries = dir.list();
  } catch {
    return;
  }
  for (const entry of entries) {
    try {
      if (entry instanceof Directory) {
        collectKmlFilesRecursive(entry, out, depth + 1);
      } else {
        const clean = cleanDisplayFileName(entry.name || '', entry.uri).toLowerCase();
        if (clean.endsWith('.kml') || clean.endsWith('.kmz')) {
          out.push(entry);
        }
      }
    } catch {
      // Skip unreadable entry and continue scanning remaining files
    }
  }
}

async function importFileList(
  items: { uri: string; file?: File; fileName: string }[],
  options?: {
    replaceLineId?: string;
    generateFallbackPolyline?: boolean;
  }
): Promise<ImportReport> {
  const isReplace = Boolean(options?.replaceLineId);
  const voltageCounts = await getVoltageClassCounts();
  const results: ImportFileResult[] = [];
  let totalTowers = 0;
  let totalPolylines = 0;
  let totalPolygons = 0;
  let totalSkipped = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const displayName = cleanDisplayFileName(item.fileName, item.uri);
    const shouldReplaceId = isReplace && i === 0 ? options?.replaceLineId : undefined;

    try {
      const { effectiveFileName, payload } = await readKmlOrKmzPayload(
        item.uri,
        displayName,
        item.file
      );

      const parsed = await parseKmlOrKmzFile(effectiveFileName, payload, {
        existingVoltageCounts: voltageCounts,
        generateFallbackPolyline: options?.generateFallbackPolyline ?? true,
      });

      // Keep local backup copy strictly inside device storage
      await persistLocalBackup(effectiveFileName, payload);

      const saved = await saveParsedLine(parsed, {
        replaceLineId: shouldReplaceId,
      });

      voltageCounts[parsed.voltageClass] = (voltageCounts[parsed.voltageClass] ?? 0) + 1;
      totalTowers += saved.towerCount;
      totalPolylines += saved.polylineCount;
      totalPolygons += saved.polygonCount;
      totalSkipped += parsed.skippedPlacemarks;

      results.push({
        fileName: displayName,
        status: shouldReplaceId ? 'replaced' : 'added',
        lineId: saved.id,
        lineName: saved.name,
        voltageLabel: saved.voltageLabel,
        circuitType: saved.circuitType,
        color: saved.color,
        towers: saved.towerCount,
        polylines: saved.polylineCount,
        polygons: saved.polygonCount,
        skippedPlacemarks: parsed.skippedPlacemarks,
        usedFallbackPolyline: parsed.usedFallbackPolyline,
        hasNativePolyline: parsed.hasNativePolyline,
        warnings: parsed.warnings,
      });
    } catch (err: any) {
      results.push({
        fileName: displayName,
        status: 'error',
        towers: 0,
        polylines: 0,
        polygons: 0,
        skippedPlacemarks: 0,
        usedFallbackPolyline: false,
        hasNativePolyline: false,
        warnings: [],
        error: err?.message || 'Failed to read or parse KML/KMZ file.',
      });
    }
  }

  return {
    timestamp: Date.now(),
    results,
    totalAdded: results.filter((r) => r.status === 'added' || r.status === 'replaced').length,
    totalErrors: results.filter((r) => r.status === 'error').length,
    totalTowers,
    totalPolylines,
    totalPolygons,
    totalSkipped,
  };
}

/**
 * Pick one or 15+ `.kml` / `.kmz` files locally.
 * CRITICAL FIX for Expo Go & Android 11-15:
 *   - Uses `copyToCacheDirectory: false` so Android returns the real SAF `content://`
 *     URI with granted read permission (avoids `expo-file-system` rejecting Expo Go's
 *     unscoped `cacheDir/DocumentPicker/...` path with `Missing 'READ' permission`).
 *   - Uses wildcard MIME type so Android never grays out `.kml` / `.kmz` files.
 */
export async function pickAndImportKmlFiles(options?: {
  replaceLineId?: string;
  generateFallbackPolyline?: boolean;
}): Promise<ImportReport | null> {
  const isReplace = Boolean(options?.replaceLineId);
  const pickerResult = await DocumentPicker.getDocumentAsync({
    multiple: !isReplace,
    copyToCacheDirectory: false,
    type: '*/*',
  });

  if (pickerResult.canceled || !pickerResult.assets?.length) {
    return null;
  }

  const items = pickerResult.assets.map((asset) => ({
    uri: asset.uri,
    file: new File(asset.uri),
    fileName: cleanDisplayFileName(asset.name || '', asset.uri),
  }));

  return importFileList(items, options);
}

/**
 * One-tap folder scan: pick any folder (e.g., Download or WhatsApp Documents)
 * and automatically find & import ALL `.kml` and `.kmz` files inside it.
 */
export async function pickFolderAndImportKmlFiles(): Promise<ImportReport | null> {
  const pickedDir = await Directory.pickDirectoryAsync();
  if (!pickedDir) return null;

  const found: File[] = [];
  collectKmlFilesRecursive(pickedDir, found);

  if (found.length === 0) {
    return {
      timestamp: Date.now(),
      results: [
        {
          fileName: cleanDisplayFileName('', pickedDir.uri),
          status: 'error',
          towers: 0,
          polylines: 0,
          polygons: 0,
          skippedPlacemarks: 0,
          usedFallbackPolyline: false,
          hasNativePolyline: false,
          warnings: [],
          error:
            'No .kml or .kmz files found inside the selected folder (checked up to 3 subfolders).',
        },
      ],
      totalAdded: 0,
      totalErrors: 1,
      totalTowers: 0,
      totalPolylines: 0,
      totalPolygons: 0,
      totalSkipped: 0,
    };
  }

  const items = found.map((file) => ({
    uri: file.uri,
    file,
    fileName: cleanDisplayFileName(file.name || '', file.uri),
  }));

  return importFileList(items, { generateFallbackPolyline: true });
}
