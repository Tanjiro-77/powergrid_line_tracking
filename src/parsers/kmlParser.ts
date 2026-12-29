import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';

import { pickVoltageColor } from '@/src/constants/theme';
import {
  CircuitType,
  FeatureCategory,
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
  haversineMeters,
  isValidLatLng,
  polylineLengthKm,
} from '@/src/utils/geo';
import {
  compareTowerLoc,
  extractLocNoFromName,
  normalizeTowerKey,
} from '@/src/utils/naturalSort';

// Minimal cross-environment base64 -> Uint8Array decoder (works in Hermes & Node)
function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  // Fallback manual decoder
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = (clean.length * 3) / 4 - padding;
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)];
    const b = lookup[clean.charCodeAt(i + 1)];
    const c = lookup[clean.charCodeAt(i + 2)];
    const d = lookup[clean.charCodeAt(i + 3)];
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (p < outLen) out[p++] = (triple >> 16) & 255;
    if (p < outLen) out[p++] = (triple >> 8) & 255;
    if (p < outLen) out[p++] = triple & 255;
  }
  return out;
}

function makeUid(prefix: string, idx: number): string {
  return `${prefix}_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Convert KML color format `aabbggrr` (or `rrggbb`) to CSS `#rrggbb` + alpha.
 */
export function parseKmlColor(raw: string | null | undefined): {
  hex: string;
  alpha: number;
} | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    const aa = Number.parseInt(clean.slice(0, 2), 16) / 255;
    const bb = clean.slice(2, 4);
    const gg = clean.slice(4, 6);
    const rr = clean.slice(6, 8);
    return { hex: `#${rr}${gg}${bb}`.toUpperCase(), alpha: aa };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { hex: `#${clean}`.toUpperCase(), alpha: 1 };
  }
  return null;
}

/**
 * Reject invisible, nearly pure-white, nearly pure-black, or overly transparent
 * KML colors so lines remain crisp on Google Earth satellite imagery.
 */
function isReadableSatelliteColor(parsed: { hex: string; alpha: number } | null): boolean {
  if (!parsed || parsed.alpha < 0.35) return false;
  const r = Number.parseInt(parsed.hex.slice(1, 3), 16);
  const g = Number.parseInt(parsed.hex.slice(3, 5), 16);
  const b = Number.parseInt(parsed.hex.slice(5, 7), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= 32 && lum <= 238;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(2, 132, 199, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function detectVoltage(text: string): {
  voltageClass: VoltageClass;
  voltageLabel: string;
} {
  const upper = text.replace(/[_.-]+/g, ' ').toUpperCase();
  if (/(\+?\s*\/?-?\s*800\s*KV|±\s*800|800\s*KV\s*HVDC|HVDC.*800)/.test(upper)) {
    return { voltageClass: 'HVDC', voltageLabel: '±800kV HVDC' };
  }
  if (/(\+?\s*\/?-?\s*500\s*KV|±\s*500|500\s*KV\s*HVDC|HVDC.*500)/.test(upper)) {
    return { voltageClass: 'HVDC', voltageLabel: '±500kV HVDC' };
  }
  if (/\bHVDC\b/.test(upper)) {
    return { voltageClass: 'HVDC', voltageLabel: 'HVDC' };
  }
  if (/\b765\s*KV\b/.test(upper)) {
    return { voltageClass: '765kV', voltageLabel: '765kV' };
  }
  if (/\b400\s*KV\b/.test(upper)) {
    return { voltageClass: '400kV', voltageLabel: '400kV' };
  }
  if (/\b220\s*KV\b/.test(upper)) {
    return { voltageClass: '220kV', voltageLabel: '220kV' };
  }
  if (/\b132\s*KV\b/.test(upper)) {
    return { voltageClass: '132kV', voltageLabel: '132kV' };
  }
  return { voltageClass: 'OTHER', voltageLabel: 'EHV' };
}

export function detectCircuitType(text: string, voltageClass: VoltageClass): CircuitType {
  const upper = text.replace(/[_]+/g, ' ').toUpperCase();
  if (/\bLILO\b/.test(upper)) return 'LILO';
  if (voltageClass === 'HVDC' || /\bHVDC\b|\bBIPOLE\b/.test(upper)) return 'HVDC';
  if (/\bM\/C\b|\bMULTI[\s-]*CKT\b|\bMULTI[\s-]*CIRCUIT\b|\bQUAD\s*CKT\b/.test(upper)) {
    return 'M/C';
  }
  if (/\bD\/C\b|\bDC\b(?=\s|$|-)|\bDOUBLE[\s-]*CKT\b|\bDOUBLE[\s-]*CIRCUIT\b|\bD-C\b/.test(upper)) {
    return 'D/C';
  }
  if (/\bS\/C\b|\bSC\b(?=\s|$|-)|\bSINGLE[\s-]*CKT\b|\bSINGLE[\s-]*CIRCUIT\b|\bS-C\b/.test(upper)) {
    return 'S/C';
  }
  return 'UNKNOWN';
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(tr|p|div|li|h[1-6])>/gi, '\n')
      .replace(/<\/(td|th)>/gi, ': ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*:\s*:\s*/g, ': ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * Parse Google Earth HTML tables (`<tr><td>Key</td><td>Value</td></tr>`) or
 * plain key:value lines inside `<description>` without exposing raw HTML.
 */
export function extractDescriptionAttributes(rawDesc: string): {
  entries: MetadataEntry[];
  cleanText: string;
} {
  if (!rawDesc || !rawDesc.trim()) {
    return { entries: [], cleanText: '' };
  }
  const source = rawDesc.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const entries: MetadataEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (k: string, v: string) => {
    const key = decodeHtmlEntities(k.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .replace(/[:\-]+$/g, '')
      .trim();
    const value = decodeHtmlEntities(v.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    if (!key || !value || key.length > 60 || value.length > 300) return;
    const norm = key.toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    entries.push({ key, value });
  };

  // 1) Extract HTML table rows (2-column key/value pairs common in Google Earth & ArcGIS exports)
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(source)) !== null) {
    const cells: string[] = [];
    const cellRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = cellRegex.exec(trMatch[1])) !== null) {
      cells.push(cMatch[1]);
    }
    if (cells.length >= 2) {
      pushEntry(cells[0], cells.slice(1).join(' '));
    }
  }

  // 2) Extract <b>Key:</b> Value or Key: Value lines from stripped text
  const cleanText = stripHtmlTags(source);
  for (const line of cleanText.split('\n')) {
    const m = line.match(/^([A-Za-z][A-Za-z0-9\s./()&+-]{1,42})\s*[:=]\s*(.+)$/);
    if (m) {
      pushEntry(m[1], m[2]);
    }
  }

  return { entries, cleanText };
}

function getDirectChildText(parent: any, tagName: string): string {
  const kids = parent?.childNodes;
  if (!kids) return '';
  for (let i = 0; i < kids.length; i++) {
    const node = kids[i];
    if (node.nodeType === 1 && (node.localName || node.nodeName) === tagName) {
      return (node.textContent || '').trim();
    }
  }
  return '';
}

function getDirectChildren(parent: any, tagName: string): any[] {
  const out: any[] = [];
  const kids = parent?.childNodes;
  if (!kids) return out;
  for (let i = 0; i < kids.length; i++) {
    const node = kids[i];
    if (node.nodeType === 1 && (node.localName || node.nodeName) === tagName) {
      out.push(node);
    }
  }
  return out;
}

function getFirstDescendant(parent: any, tagName: string): any | null {
  if (!parent?.getElementsByTagName) return null;
  const list = parent.getElementsByTagName(tagName);
  if (list && list.length > 0) return list[0];
  // Fallback for namespace-prefixed KML tags (e.g. <kml:Placemark>, <ns0:Point>)
  const targetLower = tagName.toLowerCase();
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if ((el.localName || el.nodeName || '').toLowerCase() === targetLower) {
      return el;
    }
  }
  return null;
}

function getAllDescendants(parent: any, tagName: string): any[] {
  const out: any[] = [];
  if (!parent?.getElementsByTagName) return out;
  const list = parent.getElementsByTagName(tagName);
  if (list && list.length > 0) {
    for (let i = 0; i < list.length; i++) {
      out.push(list[i]);
    }
    return out;
  }
  const targetLower = tagName.toLowerCase();
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if ((el.localName || el.nodeName || '').toLowerCase() === targetLower) {
      out.push(el);
    }
  }
  return out;
}

/**
 * Parse KML `<coordinates>` text: strictly `longitude,latitude[,altitude]`.
 */
export function parseCoordinateTuples(raw: string): {
  coords: LatLng[];
  altitudes: (number | null)[];
  skipped: number;
} {
  const coords: LatLng[] = [];
  const altitudes: (number | null)[] = [];
  let skipped = 0;
  if (!raw) return { coords, altitudes, skipped };

  // Handle Google Earth / survey exports that insert spaces after commas: "77.1, 29.1, 220"
  const normalized = raw.replace(/,\s+/g, ',').replace(/\s+,/g, ',').trim();
  const tokens = normalized.split(/\s+/);
  for (const token of tokens) {
    if (!token) continue;
    const parts = token.split(',');
    if (parts.length < 2) {
      skipped++;
      continue;
    }
    const lon = Number.parseFloat(parts[0]);
    const lat = Number.parseFloat(parts[1]);
    const alt = parts.length >= 3 ? Number.parseFloat(parts[2]) : Number.NaN;
    if (!isValidLatLng(lat, lon)) {
      skipped++;
      continue;
    }
    coords.push({ latitude: lat, longitude: lon });
    altitudes.push(Number.isFinite(alt) ? alt : null);
  }
  return { coords, altitudes, skipped };
}

function parseNumericField(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number.parseFloat(m[0]);
  return Number.isFinite(n) ? n : null;
}

function findAttr(entries: MetadataEntry[], patterns: RegExp[]): string {
  for (const p of patterns) {
    const found = entries.find((e) => p.test(e.key));
    if (found?.value) return found.value;
  }
  return '';
}

function classifyFeature(
  name: string,
  folder: string,
  towerType: string,
  crossings: string
): FeatureCategory {
  const combined = `${name} ${folder} ${towerType}`.toLowerCase();
  if (
    /\b(sub[\s-]*station|s\/s|substation|gantry|switchyard|bay)\b/.test(combined) &&
    !/\btower\b/.test(name.toLowerCase())
  ) {
    return 'substation';
  }
  if (
    /\b(crossing|xing|railway|river|canal|nh[\s-]?\d|sh[\s-]?\d|power\s*line|forest)\b/.test(
      `${folder} ${name}`.toLowerCase()
    ) &&
    !/^(loc|t[-_]?\d|ap[-_]?\d)/i.test(name.trim())
  ) {
    return 'crossing';
  }
  if (/\b(ap[-_\s]?\d|angle\s*point)\b/i.test(`${name} ${towerType}`)) {
    return 'angle_point';
  }
  if (crossings && crossings.toLowerCase().includes('crossing') && !towerType) {
    return 'crossing';
  }
  return 'tower';
}

function inferEndsFromName(name: string): { endA: string; endB: string } {
  const cleaned = name
    .replace(/\.(kml|kmz)$/i, '')
    .replace(/(±?\s*\d+\s*kV|HVDC|S\/C|D\/C|M\/C|LILO|CKT|LINE|FINAL|SURVEY)/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const parts = cleaned.split(/\s*(?:[-–—]|to)\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { endA: `${parts[0]} S/S`, endB: `${parts[1]} S/S` };
  }
  return { endA: 'End-A S/S', endB: 'End-B S/S' };
}

function extractExtendedData(placemark: any): MetadataEntry[] {
  const out: MetadataEntry[] = [];
  const extNodes = getDirectChildren(placemark, 'ExtendedData');
  for (const ext of extNodes) {
    // <Data name="..."><displayName>...</displayName><value>...</value></Data>
    for (const d of getAllDescendants(ext, 'Data')) {
      const displayName = getDirectChildText(d, 'displayName');
      const attrName = d.getAttribute ? d.getAttribute('name') : '';
      const key = (displayName || attrName || '').trim();
      const val = getDirectChildText(d, 'value').trim();
      if (key && val) out.push({ key, value: val });
    }
    // <SchemaData><SimpleData name="...">...</SimpleData></SchemaData>
    for (const sd of getAllDescendants(ext, 'SimpleData')) {
      const key = (sd.getAttribute ? sd.getAttribute('name') : '').trim();
      const val = (sd.textContent || '').trim();
      if (key && val) out.push({ key, value: val });
    }
  }
  return out;
}

interface ParsedStyle {
  lineColor: { hex: string; alpha: number } | null;
  lineWidth: number | null;
  polyColor: { hex: string; alpha: number } | null;
}

function buildStyleMaps(doc: any): {
  styles: Map<string, ParsedStyle>;
  styleMaps: Map<string, string>;
} {
  const styles = new Map<string, ParsedStyle>();
  const styleMaps = new Map<string, string>();

  for (const st of getAllDescendants(doc, 'Style')) {
    const id = st.getAttribute ? st.getAttribute('id') : '';
    if (!id) continue;
    const lineStyle = getFirstDescendant(st, 'LineStyle');
    const polyStyle = getFirstDescendant(st, 'PolyStyle');
    styles.set(`#${id}`, {
      lineColor: lineStyle ? parseKmlColor(getDirectChildText(lineStyle, 'color')) : null,
      lineWidth: lineStyle ? parseNumericField(getDirectChildText(lineStyle, 'width')) : null,
      polyColor: polyStyle ? parseKmlColor(getDirectChildText(polyStyle, 'color')) : null,
    });
  }

  for (const sm of getAllDescendants(doc, 'StyleMap')) {
    const id = sm.getAttribute ? sm.getAttribute('id') : '';
    if (!id) continue;
    const pairs = getDirectChildren(sm, 'Pair');
    const normalPair =
      pairs.find((p) => getDirectChildText(p, 'key') === 'normal') ?? pairs[0];
    if (normalPair) {
      const target = getDirectChildText(normalPair, 'styleUrl');
      if (target) styleMaps.set(`#${id}`, target);
    }
  }

  return { styles, styleMaps };
}

function resolveStyle(
  placemark: any,
  styles: Map<string, ParsedStyle>,
  styleMaps: Map<string, string>
): ParsedStyle | null {
  // Inline <Style> wins
  const inline = getDirectChildren(placemark, 'Style')[0];
  if (inline) {
    const lineStyle = getFirstDescendant(inline, 'LineStyle');
    const polyStyle = getFirstDescendant(inline, 'PolyStyle');
    return {
      lineColor: lineStyle ? parseKmlColor(getDirectChildText(lineStyle, 'color')) : null,
      lineWidth: lineStyle ? parseNumericField(getDirectChildText(lineStyle, 'width')) : null,
      polyColor: polyStyle ? parseKmlColor(getDirectChildText(polyStyle, 'color')) : null,
    };
  }
  const styleUrl = getDirectChildText(placemark, 'styleUrl').trim();
  if (!styleUrl) return null;
  const normalizedUrl = styleUrl.startsWith('#') ? styleUrl : `#${styleUrl}`;
  const mapped = styleMaps.get(normalizedUrl) ?? normalizedUrl;
  return styles.get(mapped) ?? null;
}

/**
 * Extract XML string from either a `.kml` file text or a `.kmz` archive (base64 or Uint8Array).
 */
export async function extractKmlTextFromFile(
  fileName: string,
  payload: { text?: string; base64?: string; bytes?: Uint8Array }
): Promise<{ kmlText: string; sourceEntry?: string }> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.kmz')) {
    const binary = payload.bytes ?? (payload.base64 ? base64ToUint8Array(payload.base64) : null);
    if (!binary || binary.length === 0) {
      throw new Error('KMZ file is empty or could not be read.');
    }
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(binary);
    } catch {
      throw new Error('Corrupted or invalid KMZ archive (failed to unzip).');
    }

    const kmlEntries: { name: string; file: JSZip.JSZipObject }[] = [];
    zip.forEach((relativePath, file) => {
      if (!file.dir && relativePath.toLowerCase().endsWith('.kml')) {
        kmlEntries.push({ name: relativePath, file });
      }
    });
    if (kmlEntries.length === 0) {
      throw new Error('No .kml document found inside the KMZ archive.');
    }

    // Prefer doc.kml, otherwise pick the largest .kml inside the archive
    const docEntry = kmlEntries.find(
      (e) => e.name.toLowerCase() === 'doc.kml' || e.name.toLowerCase().endsWith('/doc.kml')
    );
    if (docEntry) {
      const kmlText = await docEntry.file.async('string');
      return { kmlText, sourceEntry: docEntry.name };
    }

    let largest = { name: kmlEntries[0].name, text: '' };
    for (const entry of kmlEntries) {
      const t = await entry.file.async('string');
      if (t.length >= largest.text.length) {
        largest = { name: entry.name, text: t };
      }
    }
    return { kmlText: largest.text, sourceEntry: largest.name };
  }

  if (payload.text !== undefined) {
    return { kmlText: payload.text };
  }
  if (payload.bytes) {
    const decoder = new TextDecoder('utf-8');
    return { kmlText: decoder.decode(payload.bytes) };
  }
  if (payload.base64) {
    const bytes = base64ToUint8Array(payload.base64);
    const decoder = new TextDecoder('utf-8');
    return { kmlText: decoder.decode(bytes) };
  }
  throw new Error('Could not read file contents.');
}

export interface ParseOptions {
  /** Existing count of lines per voltage class, used to auto-differentiate shades */
  existingVoltageCounts?: Partial<Record<VoltageClass, number>>;
  /** Whether to automatically build a sequential fallback polyline if no <LineString> exists */
  generateFallbackPolyline?: boolean;
}

/**
 * Main POWERGRID KML parser converting XML text into structured towers,
 * polylines, polygons, natural order, cumulative chainage, and metadata.
 */
export function parseKmlString(
  kmlText: string,
  fileName: string,
  options: ParseOptions = {}
): ParsedLineData {
  if (!kmlText || !kmlText.trim()) {
    throw new Error('KML document is empty.');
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

  // Strip BOM and stray null characters that Google Earth exports occasionally emit
  const sanitized = kmlText.replace(/^\uFEFF/, '').replace(/\u0000/g, '').trim();
  const doc = parser.parseFromString(sanitized, 'text/xml');
  if (!doc || !doc.documentElement) {
    throw new Error(parserError || 'Invalid XML structure in KML file.');
  }

  const rootTag = (doc.documentElement.localName || doc.documentElement.nodeName || '').toLowerCase();
  if (rootTag !== 'kml' && getAllDescendants(doc, 'Placemark').length === 0) {
    throw new Error('File does not appear to be a valid KML document.');
  }

  const docNode = getFirstDescendant(doc, 'Document') ?? doc.documentElement;
  const docName = getDirectChildText(docNode, 'name');
  const displayName = (docName || fileName.replace(/\.(kml|kmz)$/i, '')).replace(/[_]+/g, ' ').trim();

  const { styles, styleMaps } = buildStyleMaps(doc);
  const warnings: string[] = [];
  if (parserError) {
    warnings.push('XML had minor formatting warnings; parsed best-effort.');
  }

  const folderNames: string[] = [];
  const rawTowers: Omit<Tower, 'lineId'>[] = [];
  const rawPolylines: Omit<LinePolyline, 'lineId'>[] = [];
  const rawPolygons: Omit<LinePolygon, 'lineId'>[] = [];
  let detectedColor: string | null = null;
  let skippedPlacemarks = 0;

  const parseGeometryNode = (
    geomNode: any,
    placemarkMeta: {
      name: string;
      folder: string;
      descriptionRaw: string;
      extEntries: MetadataEntry[];
      style: ParsedStyle | null;
    }
  ) => {
    const tag = (geomNode.localName || geomNode.nodeName || '').toLowerCase();

    if (tag === 'multigeometry') {
      const kids = geomNode.childNodes;
      for (let i = 0; i < kids.length; i++) {
        if (kids[i].nodeType === 1) {
          parseGeometryNode(kids[i], placemarkMeta);
        }
      }
      return;
    }

    if (tag === 'point') {
      const coordNode = getFirstDescendant(geomNode, 'coordinates');
      const { coords, altitudes, skipped } = parseCoordinateTuples(coordNode?.textContent || '');
      if (coords.length === 0) {
        skippedPlacemarks += Math.max(1, skipped);
        return;
      }

      const { entries: descEntries, cleanText } = extractDescriptionAttributes(
        placemarkMeta.descriptionRaw
      );
      const mergedEntries: MetadataEntry[] = [];
      const seenKeys = new Set<string>();
      for (const e of [...placemarkMeta.extEntries, ...descEntries]) {
        const k = e.key.toLowerCase();
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          mergedEntries.push(e);
        }
      }

      const metaLoc = findAttr(mergedEntries, [
        /^loc(?:ation)?\s*(?:no\.?|number|#)?$/i,
        /tower\s*(?:no\.?|number|id|loc)/i,
        /\bloc\b/i,
      ]);
      const locNo = metaLoc || extractLocNoFromName(placemarkMeta.name);
      const towerType = findAttr(mergedEntries, [
        /tower\s*type/i,
        /\btype\b/i,
        /structure\s*type/i,
        /configuration/i,
      ]);
      const extension = findAttr(mergedEntries, [/ext(?:ension)?/i, /body\s*ext/i]);
      const spanPrevRaw = findAttr(mergedEntries, [
        /prev(?:ious)?\s*span/i,
        /back\s*span/i,
        /span\s*back/i,
      ]);
      const spanNextRaw = findAttr(mergedEntries, [
        /next\s*span/i,
        /ahead\s*span/i,
        /forward\s*span/i,
        /^span(?:\s*\(m\))?$/i,
      ]);
      const deviationAngle = findAttr(mergedEntries, [/dev(?:iation)?\s*angle/i, /\bangle\b/i]);
      const foundationType = findAttr(mergedEntries, [/foundation/i, /soil\s*type/i, /\bsoil\b/i]);
      const crossings = findAttr(mergedEntries, [/crossing/i, /\bxing\b/i, /obstacle/i]);
      const substationEnd = findAttr(mergedEntries, [/sub[\s-]*station/i, /\bs\/s\b/i, /end\b/i]);
      const elevRaw = findAttr(mergedEntries, [/\brl\b/i, /elevation/i, /altitude/i, /ground\s*level/i]);
      const elevationM = parseNumericField(elevRaw) ?? altitudes[0] ?? null;

      const category = classifyFeature(
        placemarkMeta.name,
        placemarkMeta.folder,
        towerType,
        crossings
      );

      rawTowers.push({
        id: makeUid('twr', rawTowers.length),
        seqIndex: rawTowers.length,
        name: placemarkMeta.name || `Loc ${locNo}`,
        locNo,
        locNormalized: normalizeTowerKey(locNo || placemarkMeta.name),
        folder: placemarkMeta.folder,
        category,
        latitude: coords[0].latitude,
        longitude: coords[0].longitude,
        elevationM,
        towerType,
        extension,
        spanPrevM: parseNumericField(spanPrevRaw),
        spanNextM: parseNumericField(spanNextRaw),
        cumulativeKm: 0,
        deviationAngle,
        foundationType,
        crossings,
        substationEnd,
        descriptionClean: cleanText,
        attributes: mergedEntries,
      });
      return;
    }

    if (tag === 'linestring') {
      const coordNode = getFirstDescendant(geomNode, 'coordinates');
      const { coords, skipped } = parseCoordinateTuples(coordNode?.textContent || '');
      if (coords.length < 2) {
        skippedPlacemarks += Math.max(1, skipped);
        return;
      }
      if (placemarkMeta.style?.lineColor && isReadableSatelliteColor(placemarkMeta.style.lineColor)) {
        if (!detectedColor) detectedColor = placemarkMeta.style.lineColor.hex;
      }
      rawPolylines.push({
        id: makeUid('ply', rawPolylines.length),
        name: placemarkMeta.name || 'Line Corridor',
        folder: placemarkMeta.folder,
        color:
          placemarkMeta.style?.lineColor && isReadableSatelliteColor(placemarkMeta.style.lineColor)
            ? placemarkMeta.style.lineColor.hex
            : '',
        width: Math.max(3, Math.min(8, placemarkMeta.style?.lineWidth ?? 4)),
        isFallback: false,
        coordinates: coords,
        lengthKm: polylineLengthKm(coords),
      });
      return;
    }

    if (tag === 'polygon') {
      const outer = getFirstDescendant(geomNode, 'outerBoundaryIs');
      const coordNode = outer
        ? getFirstDescendant(outer, 'coordinates')
        : getFirstDescendant(geomNode, 'coordinates');
      const { coords, skipped } = parseCoordinateTuples(coordNode?.textContent || '');
      if (coords.length < 3) {
        skippedPlacemarks += Math.max(1, skipped);
        return;
      }
      const styleLine = placemarkMeta.style?.lineColor;
      const strokeHex =
        styleLine && isReadableSatelliteColor(styleLine) ? styleLine.hex : '';
      const stylePoly = placemarkMeta.style?.polyColor;
      const fillHex =
        stylePoly && isReadableSatelliteColor(stylePoly) ? stylePoly.hex : strokeHex;
      rawPolygons.push({
        id: makeUid('pgn', rawPolygons.length),
        name: placemarkMeta.name || 'Boundary',
        folder: placemarkMeta.folder,
        strokeColor: strokeHex,
        fillColor: fillHex ? hexWithAlpha(fillHex, 0.22) : '',
        coordinates: coords,
      });
    }
  };

  // Recursive walk preserving <Folder> hierarchy
  const walkNode = (node: any, folderPath: string[]) => {
    const kids = node?.childNodes;
    if (!kids) return;
    for (let i = 0; i < kids.length; i++) {
      const child = kids[i];
      if (child.nodeType !== 1) continue;
      const tag = (child.localName || child.nodeName || '').toLowerCase();

      if (tag === 'folder' || tag === 'document') {
        const fName = getDirectChildText(child, 'name');
        const nextPath =
          tag === 'folder' && fName ? [...folderPath, fName] : folderPath;
        if (tag === 'folder' && fName && !folderNames.includes(fName)) {
          folderNames.push(fName);
        }
        walkNode(child, nextPath);
      } else if (tag === 'placemark') {
        const pName = getDirectChildText(child, 'name') || '';
        const descRaw = getDirectChildText(child, 'description') || '';
        const extEntries = extractExtendedData(child);
        const style = resolveStyle(child, styles, styleMaps);
        const folderLabel = folderPath.length > 0 ? folderPath[folderPath.length - 1] : '';

        let foundGeometry = false;
        const pKids = child.childNodes;
        for (let j = 0; j < pKids.length; j++) {
          const g = pKids[j];
          if (g.nodeType !== 1) continue;
          const gTag = (g.localName || g.nodeName || '').toLowerCase();
          if (
            gTag === 'point' ||
            gTag === 'linestring' ||
            gTag === 'polygon' ||
            gTag === 'multigeometry'
          ) {
            foundGeometry = true;
            parseGeometryNode(g, {
              name: pName,
              folder: folderLabel,
              descriptionRaw: descRaw,
              extEntries,
              style,
            });
          }
        }
        if (!foundGeometry) skippedPlacemarks++;
      }
    }
  };

  walkNode(doc.documentElement, []);

  // Auto-detect voltage & circuit type from filename + document name + folder names
  const detectionText = `${fileName} ${displayName} ${folderNames.join(' ')}`;
  const { voltageClass, voltageLabel } = detectVoltage(detectionText);
  const circuitType = detectCircuitType(detectionText, voltageClass);
  const existingCount = options.existingVoltageCounts?.[voltageClass] ?? 0;
  const paletteColor = pickVoltageColor(voltageClass, existingCount);
  // Prefer readable KML style color when present; otherwise smart voltage palette
  const suggestedColor = detectedColor || paletteColor;

  // Apply resolved default colors to polylines and polygons that lacked readable KML style colors
  for (const ply of rawPolylines) {
    if (!ply.color) ply.color = suggestedColor;
  }
  for (const pgn of rawPolygons) {
    if (!pgn.strokeColor) pgn.strokeColor = suggestedColor;
    if (!pgn.fillColor) pgn.fillColor = hexWithAlpha(pgn.strokeColor, 0.22);
  }

  // Sort towers naturally by Loc No. (only main line towers/angle points sorted together;
  // substations/crossings keep relative positions neatly ordered too).
  rawTowers.sort((a, b) => compareTowerLoc(a.locNo || a.name, b.locNo || b.name));

  // Re-index and compute Haversine span lengths & cumulative chainage from End-A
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

  // Assign nearest line cumulative km to crossing markers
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

  // Re-assign sequential index after natural sort
  rawTowers.forEach((t, idx) => {
    t.seqIndex = idx;
  });

  // Fallback polyline if file contains only Points and no LineStrings
  const hasNativePolyline = rawPolylines.length > 0;
  let usedFallbackPolyline = false;
  if (!hasNativePolyline && lineTowers.length >= 2 && options.generateFallbackPolyline !== false) {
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
    warnings.push('No LineString found — towers were connected sequentially to draw the line path.');
  }

  const nativeLenKm = rawPolylines.reduce((sum, p) => sum + p.lengthKm, 0);
  const totalLengthKm = Number((nativeLenKm > 0 ? nativeLenKm : cumulativeKm).toFixed(2));

  // Infer End-A / End-B substation names
  const ends = inferEndsFromName(displayName);
  const firstSub = lineTowers.find((t) => t.substationEnd);
  const endAName = firstSub?.substationEnd || ends.endA;
  const endBName = ends.endB;

  const allCoords: LatLng[] = [];
  for (const t of rawTowers) allCoords.push({ latitude: t.latitude, longitude: t.longitude });
  for (const p of rawPolylines) allCoords.push(...p.coordinates);
  for (const pg of rawPolygons) allCoords.push(...pg.coordinates);

  if (rawTowers.length === 0 && rawPolylines.length === 0 && rawPolygons.length === 0) {
    warnings.push('No valid Point, LineString, or Polygon placemarks were found.');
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
 * Convenience wrapper to parse either a `.kml` or `.kmz` file payload.
 */
export async function parseKmlOrKmzFile(
  fileName: string,
  payload: { text?: string; base64?: string; bytes?: Uint8Array },
  options: ParseOptions = {}
): Promise<ParsedLineData> {
  const { kmlText } = await extractKmlTextFromFile(fileName, payload);
  return parseKmlString(kmlText, fileName, options);
}
