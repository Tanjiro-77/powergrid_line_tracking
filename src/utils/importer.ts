import { DOMParser } from '@xmldom/xmldom';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Alert } from 'react-native';

import { pickVoltageColor } from '@/src/constants/theme';
import {
  getExistingTowerCoords,
  getVoltageClassCounts,
  RestoreBackupCounts,
  restoreFullBackupJson,
  saveParsedLine,
} from '@/src/db/database';
import { computeBackupDiff } from '@/src/utils/backupDiff';
import {
  detectCircuitType,
  detectVoltage,
  extractDescriptionAttributes,
  parseKmlOrKmzFile,
} from '@/src/parsers/kmlParser';
import {
  FeatureCategory,
  ImportFileResult,
  ImportReport,
  LatLng,
  LinePolygon,
  LinePolyline,
  MetadataEntry,
  ParsedLineData,
  Tower,
  VoltageClass,
} from '@/src/types/grid';
import {
  computeBounds,
  findProximityDuplicates,
  haversineMeters,
  isValidLatLng,
  polylineLengthKm,
} from '@/src/utils/geo';
import {
  compareTowerLoc,
  extractLocNoFromName,
  normalizeTowerKey,
} from '@/src/utils/naturalSort';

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

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(2, 132, 199, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function makeUid(prefix: string, idx: number): string {
  return `${prefix}_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 7)}`;
}

function parseOptionalNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const m = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    if (m) {
      const n = Number.parseFloat(m[0]);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim());
}

function classifyGisFeature(
  name: string,
  hintType: string,
  crossings: string
): FeatureCategory {
  const hint = hintType.trim().toLowerCase();
  if (hint === 'substation' || hint === 'crossing' || hint === 'angle_point' || hint === 'tower') {
    return hint;
  }
  const combined = `${name} ${hintType}`.toLowerCase();
  if (
    /\b(sub[\s-]*station|s\/s|substation|gantry|switchyard|bay)\b/.test(combined) &&
    !/\btower\b/.test(name.toLowerCase())
  ) {
    return 'substation';
  }
  if (
    /\b(crossing|xing|railway|river|canal|nh[\s-]?\d|sh[\s-]?\d|power\s*line|forest)\b/.test(
      combined
    ) &&
    !/^(loc|t[-_]?\d|ap[-_]?\d)/i.test(name.trim())
  ) {
    return 'crossing';
  }
  if (/\b(ap[-_\s]?\d|angle\s*point)\b/i.test(combined)) {
    return 'angle_point';
  }
  if (crossings && crossings.toLowerCase().includes('crossing')) {
    return 'crossing';
  }
  return 'tower';
}

function inferLineEnds(name: string): { endA: string; endB: string } {
  const cleaned = name
    .replace(/\.(kml|kmz|geojson|json|gpx)$/i, '')
    .replace(/(±?\s*\d+\s*kV|HVDC|S\/C|D\/C|M\/C|LILO|CKT|LINE|FINAL|SURVEY)/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = cleaned
    .split(/\s*(?:[-–—]|to)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return { endA: `${parts[0]} S/S`, endB: `${parts[1]} S/S` };
  }
  return { endA: 'End-A S/S', endB: 'End-B S/S' };
}

function finalizeImportedLineData(params: {
  displayName: string;
  fileName: string;
  rawTowers: Omit<Tower, 'lineId'>[];
  rawPolylines: Omit<LinePolyline, 'lineId'>[];
  rawPolygons: Omit<LinePolygon, 'lineId'>[];
  detectedColor: string | null;
  skippedPlacemarks: number;
  warnings: string[];
  existingVoltageCounts?: Partial<Record<VoltageClass, number>>;
  generateFallbackPolyline?: boolean;
}): ParsedLineData {
  const {
    displayName,
    fileName,
    rawTowers,
    rawPolylines,
    rawPolygons,
    detectedColor,
    skippedPlacemarks,
    warnings,
    existingVoltageCounts,
    generateFallbackPolyline,
  } = params;

  const detectionText = `${fileName} ${displayName}`;
  const { voltageClass, voltageLabel } = detectVoltage(detectionText);
  const circuitType = detectCircuitType(detectionText, voltageClass);
  const existingCount = existingVoltageCounts?.[voltageClass] ?? 0;
  const paletteColor = pickVoltageColor(voltageClass, existingCount);
  const suggestedColor = detectedColor || paletteColor;

  for (const ply of rawPolylines) {
    if (!ply.color) ply.color = suggestedColor;
  }
  for (const pgn of rawPolygons) {
    if (!pgn.strokeColor) pgn.strokeColor = suggestedColor;
    if (!pgn.fillColor) pgn.fillColor = hexWithAlpha(pgn.strokeColor, 0.22);
  }

  rawTowers.sort((a, b) => compareTowerLoc(a.locNo || a.name, b.locNo || b.name));

  let cumulativeKm = 0;
  const lineTowers = rawTowers.filter((t) => t.category !== 'crossing');
  const crossingSet = new Set(rawTowers.filter((t) => t.category === 'crossing').map((t) => t.id));

  for (let i = 0; i < lineTowers.length; i++) {
    const cur = lineTowers[i];
    if (i > 0) {
      const prev = lineTowers[i - 1];
      const computedSpanM = haversineMeters(prev, cur);
      if (cur.spanPrevM === null) cur.spanPrevM = Math.round(computedSpanM);
      if (prev.spanNextM === null) prev.spanNextM = Math.round(computedSpanM);
      cumulativeKm += computedSpanM / 1000;
    }
    cur.cumulativeKm = Number(cumulativeKm.toFixed(3));
  }

  for (const t of rawTowers) {
    if (crossingSet.has(t.id) && lineTowers.length > 0) {
      let best = lineTowers[0];
      let bestD = haversineMeters(t, best);
      for (let i = 1; i < lineTowers.length; i++) {
        const d = haversineMeters(t, lineTowers[i]);
        if (d < bestD) {
          bestD = d;
          best = lineTowers[i];
        }
      }
      t.cumulativeKm = best.cumulativeKm;
    }
  }

  rawTowers.forEach((t, idx) => {
    t.seqIndex = idx;
  });

  const hasNativePolyline = rawPolylines.length > 0;
  let usedFallbackPolyline = false;
  if (!hasNativePolyline && lineTowers.length >= 2 && generateFallbackPolyline !== false) {
    const coords = lineTowers.map((t) => ({ latitude: t.latitude, longitude: t.longitude }));
    rawPolylines.push({
      id: makeUid('ply_fb', 0),
      name: `${displayName} (Sequential Path)`,
      folder: 'Generated Path',
      color: suggestedColor,
      width: 4,
      isFallback: true,
      coordinates: coords,
      lengthKm: polylineLengthKm(coords),
    });
    usedFallbackPolyline = true;
    warnings.push('No path geometry found — towers were connected sequentially to draw the line.');
  }

  const nativeLenKm = rawPolylines.reduce((sum, p) => sum + p.lengthKm, 0);
  const totalLengthKm = Number((nativeLenKm > 0 ? nativeLenKm : cumulativeKm).toFixed(2));

  const ends = inferLineEnds(displayName);
  const firstSub = lineTowers.find((t) => t.substationEnd);
  const endAName = firstSub?.substationEnd || ends.endA;
  const endBName = ends.endB;

  const allCoords: LatLng[] = [];
  for (const t of rawTowers) allCoords.push({ latitude: t.latitude, longitude: t.longitude });
  for (const p of rawPolylines) allCoords.push(...p.coordinates);
  for (const pg of rawPolygons) allCoords.push(...pg.coordinates);

  if (rawTowers.length === 0 && rawPolylines.length === 0 && rawPolygons.length === 0) {
    warnings.push('No valid Point, LineString, or Polygon features were found.');
  }

  return {
    name: displayName,
    fileName,
    voltageClass,
    voltageLabel,
    circuitType,
    detectedColor,
    suggestedColor,
    endAName,
    endBName,
    towers: rawTowers,
    polylines: rawPolylines,
    polygons: rawPolygons,
    totalLengthKm,
    usedFallbackPolyline,
    hasNativePolyline,
    skippedPlacemarks,
    warnings,
    bounds: computeBounds(allCoords),
  };
}

/**
 * Read a UTF-8 text file cleanly using File.text() fast path + 3-tier resilient
 * binary fallback for scoped Android 11-15 SAF URIs.
 */
async function readTextResilient(uri: string, file?: File): Promise<string> {
  const f = file ?? new File(uri);
  try {
    const text = await f.text();
    if (text && text.trim().length > 0) {
      return text;
    }
  } catch {
    // Fall through to 3-tier resilient byte reader
  }
  const bytes = await readRawBytesResilient(uri, f);
  return decodeUtf8Safe(bytes);
}

function geoJsonCoordToLatLng(coord: unknown): { coord: LatLng; elev: number | null } | null {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const lon = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!isValidLatLng(lat, lon)) return null;
  const elevRaw = coord.length >= 3 ? Number(coord[2]) : Number.NaN;
  return {
    coord: { latitude: lat, longitude: lon },
    elev: Number.isFinite(elevRaw) ? elevRaw : null,
  };
}

function parseGeoJsonToLineData(
  rawText: string,
  fileName: string,
  options: {
    existingVoltageCounts?: Partial<Record<VoltageClass, number>>;
    generateFallbackPolyline?: boolean;
  }
): ParsedLineData {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  let json: any;
  try {
    json = JSON.parse(cleaned);
  } catch {
    throw new Error('Invalid JSON/GeoJSON file. Could not parse JSON content.');
  }

  if (!json || typeof json !== 'object') {
    throw new Error('Invalid GeoJSON file: expected a JSON object.');
  }

  if (Array.isArray(json.lines) && json.type !== 'FeatureCollection' && json.type !== 'Feature') {
    throw new Error(
      'This is a GridTrace full backup JSON file. Use "Restore Backup" instead of Line Importer.'
    );
  }

  let features: any[] = [];
  if (json.type === 'FeatureCollection' && Array.isArray(json.features)) {
    features = json.features;
  } else if (json.type === 'Feature') {
    features = [json];
  } else {
    throw new Error(
      'Not a valid GeoJSON FeatureCollection. Expected {"type": "FeatureCollection", "features": [...]}.'
    );
  }

  const displayName = (
    (typeof json.name === 'string' && json.name.trim()) ||
    fileName.replace(/\.(geojson|json)$/i, '')
  )
    .replace(/[_]+/g, ' ')
    .trim();

  const rawTowers: Omit<Tower, 'lineId'>[] = [];
  const rawPolylines: Omit<LinePolyline, 'lineId'>[] = [];
  const rawPolygons: Omit<LinePolygon, 'lineId'>[] = [];
  const warnings: string[] = [];
  let detectedColor: string | null = null;
  let skippedPlacemarks = 0;

  const pushPointFeature = (
    ptCoord: unknown,
    props: Record<string, any>,
    fallbackIdx: number
  ) => {
    const parsed = geoJsonCoordToLatLng(ptCoord);
    if (!parsed) {
      skippedPlacemarks++;
      return;
    }
    const name =
      (typeof props.name === 'string' && props.name.trim()) ||
      (typeof props.title === 'string' && props.title.trim()) ||
      `Loc ${fallbackIdx + 1}`;
    const locNoRaw = props.locNo ?? props.loc_no ?? props.towerNo ?? props.tower_no ?? '';
    const locNo = String(locNoRaw || '').trim() || extractLocNoFromName(name);
    const towerType = String(props.towerType ?? props.tower_type ?? '').trim();
    const extension = String(props.extension ?? '').trim();
    const deviationAngle = String(props.deviationAngle ?? props.deviation_angle ?? '').trim();
    const foundationType = String(props.foundationType ?? props.foundation_type ?? '').trim();
    const crossings = String(props.crossings ?? '').trim();
    const substationEnd = String(props.substationEnd ?? props.substation_end ?? '').trim();
    const descriptionClean = String(
      props.notes ?? props.note ?? props.description ?? props.remark ?? ''
    ).trim();
    const elevationM =
      parseOptionalNumber(props.elevationM ?? props.elevation_m ?? props.ele) ?? parsed.elev;
    const hintType = String(props.featureType ?? props.category ?? props.type ?? '');
    const category = classifyGisFeature(name, hintType, crossings);

    const markerColor = props['marker-color'] ?? props.color;
    if (!detectedColor && isValidHexColor(markerColor)) {
      detectedColor = markerColor.trim().toUpperCase();
    }

    const attrs: MetadataEntry[] = [];
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || typeof v === 'object') continue;
      const valStr = String(v).trim();
      if (valStr && k.length <= 60 && valStr.length <= 300) {
        attrs.push({ key: k, value: valStr });
      }
    }

    rawTowers.push({
      id: makeUid('twr', rawTowers.length),
      seqIndex: rawTowers.length,
      name,
      locNo,
      locNormalized: normalizeTowerKey(locNo || name),
      folder: String(props.folder ?? props.lineName ?? 'GeoJSON'),
      category,
      latitude: parsed.coord.latitude,
      longitude: parsed.coord.longitude,
      elevationM,
      towerType,
      extension,
      spanPrevM: parseOptionalNumber(props.spanPrevM ?? props.span_prev_m),
      spanNextM: parseOptionalNumber(props.spanNextM ?? props.span_next_m),
      cumulativeKm: parseOptionalNumber(props.chainageKm ?? props.cumulativeKm) ?? 0,
      deviationAngle,
      foundationType,
      crossings,
      substationEnd,
      descriptionClean,
      attributes: attrs,
    });
  };

  const pushLineString = (coordList: unknown, props: Record<string, any>) => {
    if (!Array.isArray(coordList)) {
      skippedPlacemarks++;
      return;
    }
    const coords: LatLng[] = [];
    for (const c of coordList) {
      const parsed = geoJsonCoordToLatLng(c);
      if (parsed) coords.push(parsed.coord);
      else skippedPlacemarks++;
    }
    if (coords.length < 2) return;
    const strokeHex = isValidHexColor(props.stroke) ? props.stroke.trim().toUpperCase() : '';
    if (strokeHex && !detectedColor) detectedColor = strokeHex;
    rawPolylines.push({
      id: makeUid('ply', rawPolylines.length),
      name: String(props.name ?? props.lineName ?? `${displayName} Path`).trim(),
      folder: String(props.folder ?? 'GeoJSON'),
      color: strokeHex,
      width: Math.max(3, Math.min(8, parseOptionalNumber(props['stroke-width']) ?? 4)),
      isFallback: false,
      coordinates: coords,
      lengthKm: polylineLengthKm(coords),
    });
  };

  const pushPolygon = (rings: unknown, props: Record<string, any>) => {
    if (!Array.isArray(rings) || !Array.isArray(rings[0])) {
      skippedPlacemarks++;
      return;
    }
    const coords: LatLng[] = [];
    for (const c of rings[0]) {
      const parsed = geoJsonCoordToLatLng(c);
      if (parsed) coords.push(parsed.coord);
      else skippedPlacemarks++;
    }
    if (coords.length < 3) return;
    const strokeHex = isValidHexColor(props.stroke) ? props.stroke.trim().toUpperCase() : '';
    const fillHex = isValidHexColor(props.fill) ? props.fill.trim().toUpperCase() : strokeHex;
    rawPolygons.push({
      id: makeUid('pgn', rawPolygons.length),
      name: String(props.name ?? `${displayName} Boundary`).trim(),
      folder: String(props.folder ?? 'GeoJSON'),
      strokeColor: strokeHex,
      fillColor: fillHex ? hexWithAlpha(fillHex, 0.22) : '',
      coordinates: coords,
    });
  };

  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const geom = f?.geometry;
    const props = f?.properties && typeof f.properties === 'object' ? f.properties : {};
    if (!geom || typeof geom !== 'object') {
      skippedPlacemarks++;
      continue;
    }
    const gType = String(geom.type || '');
    if (gType === 'Point') {
      pushPointFeature(geom.coordinates, props, i);
    } else if (gType === 'MultiPoint' && Array.isArray(geom.coordinates)) {
      for (const pt of geom.coordinates) {
        pushPointFeature(pt, props, rawTowers.length);
      }
    } else if (gType === 'LineString') {
      pushLineString(geom.coordinates, props);
    } else if (gType === 'MultiLineString' && Array.isArray(geom.coordinates)) {
      for (const line of geom.coordinates) {
        pushLineString(line, props);
      }
    } else if (gType === 'Polygon') {
      pushPolygon(geom.coordinates, props);
    } else if (gType === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        pushPolygon(poly, props);
      }
    } else {
      skippedPlacemarks++;
    }
  }

  return finalizeImportedLineData({
    displayName,
    fileName,
    rawTowers,
    rawPolylines,
    rawPolygons,
    detectedColor,
    skippedPlacemarks,
    warnings,
    existingVoltageCounts: options.existingVoltageCounts,
    generateFallbackPolyline: options.generateFallbackPolyline,
  });
}

function xmlDirectChildText(parent: any, tagName: string): string {
  const kids = parent?.childNodes;
  if (!kids) return '';
  const target = tagName.toLowerCase();
  for (let i = 0; i < kids.length; i++) {
    const n = kids[i];
    if (n.nodeType === 1 && (n.localName || n.nodeName || '').toLowerCase() === target) {
      return (n.textContent || '').trim();
    }
  }
  return '';
}

function xmlAllByTag(parent: any, tagName: string): any[] {
  const out: any[] = [];
  if (!parent?.getElementsByTagName) return out;
  const target = tagName.toLowerCase();
  const list = parent.getElementsByTagName(tagName);
  if (list && list.length > 0) {
    for (let i = 0; i < list.length; i++) out.push(list[i]);
    return out;
  }
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if ((el.localName || el.nodeName || '').toLowerCase() === target) {
      out.push(el);
    }
  }
  return out;
}

function parseGpxToLineData(
  rawText: string,
  fileName: string,
  options: {
    existingVoltageCounts?: Partial<Record<VoltageClass, number>>;
    generateFallbackPolyline?: boolean;
  }
): ParsedLineData {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\u0000/g, '').trim();
  if (!cleaned) {
    throw new Error('GPX file is empty.');
  }

  let parserError: string | null = null;
  const parser = new DOMParser({
    errorHandler: {
      warning: () => {},
      error: (msg: string) => {
        if (!parserError) parserError = msg;
      },
      fatalError: (msg: string) => {
        parserError = msg;
      },
    },
  });

  const doc = parser.parseFromString(cleaned, 'text/xml');
  if (!doc || !doc.documentElement) {
    throw new Error(parserError || 'Invalid XML structure in GPX file.');
  }

  const rootTag = (doc.documentElement.localName || doc.documentElement.nodeName || '').toLowerCase();
  const wpts = xmlAllByTag(doc, 'wpt');
  const trks = xmlAllByTag(doc, 'trk');
  const rtes = xmlAllByTag(doc, 'rte');
  if (rootTag !== 'gpx' && wpts.length === 0 && trks.length === 0 && rtes.length === 0) {
    throw new Error('File does not appear to be a valid GPX document.');
  }

  const metadataNodes = xmlAllByTag(doc, 'metadata');
  const metaName = metadataNodes.length > 0 ? xmlDirectChildText(metadataNodes[0], 'name') : '';
  const displayName = (metaName || fileName.replace(/\.gpx$/i, '')).replace(/[_]+/g, ' ').trim();

  const rawTowers: Omit<Tower, 'lineId'>[] = [];
  const rawPolylines: Omit<LinePolyline, 'lineId'>[] = [];
  const warnings: string[] = [];
  if (parserError) {
    warnings.push('GPX XML had minor formatting warnings; parsed best-effort.');
  }
  let skippedPlacemarks = 0;

  for (let i = 0; i < wpts.length; i++) {
    const wpt = wpts[i];
    const lat = Number.parseFloat(wpt.getAttribute ? wpt.getAttribute('lat') : '');
    const lon = Number.parseFloat(wpt.getAttribute ? wpt.getAttribute('lon') : '');
    if (!isValidLatLng(lat, lon)) {
      skippedPlacemarks++;
      continue;
    }

    const name = xmlDirectChildText(wpt, 'name') || `Loc ${i + 1}`;
    const descRaw = xmlDirectChildText(wpt, 'desc') || xmlDirectChildText(wpt, 'cmt');
    const typeHint = xmlDirectChildText(wpt, 'type');
    const elevM = parseOptionalNumber(xmlDirectChildText(wpt, 'ele'));
    const { entries: descEntries, cleanText } = extractDescriptionAttributes(descRaw);

    const findEntry = (re: RegExp): string =>
      descEntries.find((e) => re.test(e.key))?.value || '';

    const locNo = findEntry(/^(?:loc|location|tower)\s*(?:no\.?|number|#)?$/i) || extractLocNoFromName(name);
    const towerType = findEntry(/tower\s*type|\btype\b/i);
    const extension = findEntry(/ext(?:ension)?/i);
    const deviationAngle = findEntry(/dev(?:iation)?\s*angle|\bangle\b/i);
    const foundationType = findEntry(/foundation|soil/i);
    const crossings = findEntry(/crossing|xing/i);
    const substationEnd = findEntry(/sub[\s-]*station|\bs\/s\b/i);
    const category = classifyGisFeature(name, typeHint || towerType, crossings);

    rawTowers.push({
      id: makeUid('twr', rawTowers.length),
      seqIndex: rawTowers.length,
      name,
      locNo,
      locNormalized: normalizeTowerKey(locNo || name),
      folder: 'GPX Waypoints',
      category,
      latitude: lat,
      longitude: lon,
      elevationM: elevM,
      towerType,
      extension,
      spanPrevM: parseOptionalNumber(findEntry(/prev(?:ious)?\s*span/i)),
      spanNextM: parseOptionalNumber(findEntry(/next\s*span/i)),
      cumulativeKm: parseOptionalNumber(findEntry(/chainage/i)) ?? 0,
      deviationAngle,
      foundationType,
      crossings,
      substationEnd,
      descriptionClean: cleanText,
      attributes: descEntries,
    });
  }

  for (let i = 0; i < trks.length; i++) {
    const trk = trks[i];
    const trkName = xmlDirectChildText(trk, 'name') || `${displayName} Track ${i + 1}`;
    const segs = xmlAllByTag(trk, 'trkseg');
    for (let s = 0; s < segs.length; s++) {
      const pts = xmlAllByTag(segs[s], 'trkpt');
      const coords: LatLng[] = [];
      for (const pt of pts) {
        const lat = Number.parseFloat(pt.getAttribute ? pt.getAttribute('lat') : '');
        const lon = Number.parseFloat(pt.getAttribute ? pt.getAttribute('lon') : '');
        if (isValidLatLng(lat, lon)) coords.push({ latitude: lat, longitude: lon });
        else skippedPlacemarks++;
      }
      if (coords.length >= 2) {
        rawPolylines.push({
          id: makeUid('ply', rawPolylines.length),
          name: segs.length > 1 ? `${trkName} (${s + 1})` : trkName,
          folder: 'GPX Tracks',
          color: '',
          width: 4,
          isFallback: false,
          coordinates: coords,
          lengthKm: polylineLengthKm(coords),
        });
      }
    }
  }

  for (let i = 0; i < rtes.length; i++) {
    const rte = rtes[i];
    const rteName = xmlDirectChildText(rte, 'name') || `${displayName} Route ${i + 1}`;
    const pts = xmlAllByTag(rte, 'rtept');
    const coords: LatLng[] = [];
    for (const pt of pts) {
      const lat = Number.parseFloat(pt.getAttribute ? pt.getAttribute('lat') : '');
      const lon = Number.parseFloat(pt.getAttribute ? pt.getAttribute('lon') : '');
      if (isValidLatLng(lat, lon)) coords.push({ latitude: lat, longitude: lon });
      else skippedPlacemarks++;
    }
    if (coords.length >= 2) {
      rawPolylines.push({
        id: makeUid('ply', rawPolylines.length),
        name: rteName,
        folder: 'GPX Routes',
        color: '',
        width: 4,
        isFallback: false,
        coordinates: coords,
        lengthKm: polylineLengthKm(coords),
      });
    }
  }

  return finalizeImportedLineData({
    displayName,
    fileName,
    rawTowers,
    rawPolylines,
    rawPolygons: [],
    detectedColor: null,
    skippedPlacemarks,
    warnings,
    existingVoltageCounts: options.existingVoltageCounts,
    generateFallbackPolyline: options.generateFallbackPolyline,
  });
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
      const lowerName = displayName.toLowerCase();
      let effectiveFileName = displayName;
      let backupPayload: { text?: string; bytes?: Uint8Array };
      let parsed: ParsedLineData;

      if (lowerName.endsWith('.geojson') || lowerName.endsWith('.json')) {
        const rawText = await readTextResilient(item.uri, item.file);
        backupPayload = { text: rawText };
        parsed = parseGeoJsonToLineData(rawText, displayName, {
          existingVoltageCounts: voltageCounts,
          generateFallbackPolyline: options?.generateFallbackPolyline ?? true,
        });
      } else if (lowerName.endsWith('.gpx')) {
        const rawText = await readTextResilient(item.uri, item.file);
        backupPayload = { text: rawText };
        parsed = parseGpxToLineData(rawText, displayName, {
          existingVoltageCounts: voltageCounts,
          generateFallbackPolyline: options?.generateFallbackPolyline ?? true,
        });
      } else {
        const kmlResult = await readKmlOrKmzPayload(item.uri, displayName, item.file);
        effectiveFileName = kmlResult.effectiveFileName;
        backupPayload = kmlResult.payload;
        parsed = await parseKmlOrKmzFile(effectiveFileName, kmlResult.payload, {
          existingVoltageCounts: voltageCounts,
          generateFallbackPolyline: options?.generateFallbackPolyline ?? true,
        });
      }

      // Proximity duplicate guard: warn when imported towers lie within 15 m of existing ones
      if (!shouldReplaceId && parsed.towers.length > 0) {
        try {
          const existingCoords = await getExistingTowerCoords();
          const dupCheck = findProximityDuplicates(parsed.towers, existingCoords, 15);
          if (dupCheck.matches.length > 0) {
            const sample = dupCheck.matches
              .slice(0, 2)
              .map((m) => `${parsed.towers[m.index]?.locNo || '#' + (m.index + 1)} ≈ ${m.withLabel} (${Math.round(m.distanceM)} m)`)
              .join('; ');
            parsed.warnings.push(
              `${dupCheck.matches.length} tower(s) within 15 m of existing records (${sample}${dupCheck.matches.length > 2 ? ', …' : ''}).`
            );
          }
        } catch {
          // Non-fatal guard; continue saving imported line
        }
      }

      // Keep local backup copy strictly inside device storage
      await persistLocalBackup(effectiveFileName, backupPayload);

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
        error: err?.message || 'Failed to read or parse GIS file.',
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

export interface RestoreBackupResult extends RestoreBackupCounts {
  fileName: string;
}

/**
 * Pick a GridTrace full backup `.json` file via Android SAF (`copyToCacheDirectory: false`)
 * using the 3-tier resilient byte reader and restore it into SQLite.
 */
export async function pickAndRestoreBackupJson(
  mode: 'merge' | 'replace'
): Promise<RestoreBackupResult | null> {
  const pickerResult = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: false,
    type: '*/*',
  });

  if (pickerResult.canceled || !pickerResult.assets?.length) {
    return null;
  }

  const asset = pickerResult.assets[0];
  const fileName = cleanDisplayFileName(asset.name || '', asset.uri);
  const rawBytes = await readRawBytesResilient(asset.uri, new File(asset.uri));
  const rawText = decodeUtf8Safe(rawBytes).replace(/^\uFEFF/, '').trim();

  let payload: any;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON. Please pick a GridTrace Backup .json file.');
  }

  if (mode === 'merge') {
    const diff = await computeBackupDiff(payload);
    const confirmed = await new Promise<boolean>((resolve) => {
      Alert.alert(
        'Backup Merge Preview',
        `File: ${fileName}\n\n• New Lines: ${diff.newLines}\n• Existing Lines (update): ${diff.existingLines}\n• New Patrol Logs: ${diff.newPatrolLogs}\n• New Fault Events: ${diff.newFaultEvents}\n• New PTW Permits: ${diff.newPtwPermits}\n• New Saved Places: ${diff.newPlaces}\n• New Earth Ω Readings: ${diff.newEarthReadings}\n• Bay Contact Lines: ${diff.bayContactLines}\n• Settings Included: ${diff.hasAppSettings ? 'Yes' : 'No'}\n\nMerge these records into your device?`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Merge Now', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) }
      );
    });
    if (!confirmed) return null;
  }

  const counts = await restoreFullBackupJson(payload, mode);
  return { fileName, ...counts };
}
