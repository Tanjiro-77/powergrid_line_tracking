import { Alert, Share } from 'react-native';
import { File, Paths } from 'expo-file-system';
import JSZip from 'jszip';

import {
  getAllLines,
  getAllTowerPhotos,
  getDb,
  getEarthReadings,
  getFaultEvents,
  getPatrolLogs,
  getSavedPlaces,
  getSetting,
  getTowersForLine,
} from '@/src/db/database';
import { LatLng, Tower, TransmissionLine } from '@/src/types/grid';

export type ExportFormat = 'kml' | 'kmz' | 'geojson' | 'gpx' | 'csv_towers' | 'json';

export type LabelStyle = 'full' | 'loc_type' | 'loc_only';

export interface ExportOptions {
  format: ExportFormat;
  lineIds?: string[]; // empty/undefined = all lines
  customFileName?: string;
  includeTowers: boolean;
  includePaths: boolean;
  includeBoundaries: boolean;
  includePatrolLogs: boolean;
  includePlaces: boolean;
  includeEarthReadings: boolean;
  labelStyle: LabelStyle;
  includeHtmlTable: boolean;
  includeExtendedData: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: 'kmz',
  includeTowers: true,
  includePaths: true,
  includeBoundaries: true,
  includePatrolLogs: true,
  includePlaces: true,
  includeEarthReadings: true,
  labelStyle: 'full',
  includeHtmlTable: true,
  includeExtendedData: true,
};

export interface FormatInfo {
  format: ExportFormat;
  ext: string;
  label: string;
  badge: string;
  description: string;
  supportedApps: string;
  mimeType: string;
  tint: string;
}

export const EXPORT_FORMATS: FormatInfo[] = [
  {
    format: 'kmz',
    ext: '.kmz',
    label: 'Google Earth KMZ',
    badge: 'RECOMMENDED',
    description: 'Compressed archive (doc.kml) — smaller, faster & styled for Google apps.',
    supportedApps: 'Google Earth Mobile/Pro · Google My Maps · QGIS',
    mimeType: 'application/vnd.google-earth.kmz',
    tint: '#059669',
  },
  {
    format: 'kml',
    ext: '.kml',
    label: 'Google Earth KML',
    badge: 'KML 2.2',
    description: 'Uncompressed XML with styled lines, HTML spec tables & ExtendedData.',
    supportedApps: 'Google Earth · Google My Maps · QGIS · ArcGIS',
    mimeType: 'application/vnd.google-earth.kml+xml',
    tint: '#0284C7',
  },
  {
    format: 'geojson',
    ext: '.geojson',
    label: 'GeoJSON (Google Web / GIS)',
    badge: 'RFC 7946',
    description: 'Modern JSON map format with full tower & corridor properties.',
    supportedApps: 'Google Earth Web · Google Maps Platform · geojson.io · QGIS',
    mimeType: 'application/geo+json',
    tint: '#7C3AED',
  },
  {
    format: 'gpx',
    ext: '.gpx',
    label: 'GPS Exchange (GPX)',
    badge: 'GPX 1.1',
    description: 'Waypoints for towers/places + tracks for line routes.',
    supportedApps: 'Google Earth Pro · Garmin · OsmAnd · Locus Map',
    mimeType: 'application/gpx+xml',
    tint: '#D97706',
  },
  {
    format: 'csv_towers',
    ext: '.csv',
    label: 'Towers CSV (My Maps / Sheets)',
    badge: 'EXCEL / SHEETS',
    description: 'Clean spreadsheet with Name, Latitude, Longitude & all tower specs.',
    supportedApps: 'Google My Maps · Google Sheets · Microsoft Excel',
    mimeType: 'text/csv',
    tint: '#2563EB',
  },
  {
    format: 'json',
    ext: '.json',
    label: 'Full GridTrace Backup',
    badge: 'BACKUP',
    description: 'Complete offline archive of lines, towers, logs, places & Ω readings.',
    supportedApps: 'GridTrace Offline Backup · Developer Tools',
    mimeType: 'application/json',
    tint: '#475569',
  },
];

function stripInvalidXmlChars(str: unknown): string {
  // Remove XML 1.0 forbidden control chars that cause Google Earth parse errors
  return String(str ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function escapeXml(str: unknown): string {
  return stripInvalidXmlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeCdataHtml(str: unknown): string {
  return stripInvalidXmlChars(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\]\]>/g, ']]]]><![CDATA[>');
}

function safeXmlId(raw: string): string {
  const cleaned = String(raw || 'id').replace(/[^A-Za-z0-9_.-]/g, '_');
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `id_${cleaned}`;
}

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function escapeCsv(str: unknown): string {
  return `"${String(str ?? '').replace(/"/g, '""')}"`;
}

function cssHexToKmlColor(hex: string, alphaHex = 'ff'): string {
  const clean = (hex || '#0284C7').replace('#', '').trim();
  if (clean.length !== 6) return `${alphaHex}c78402`;
  const rr = clean.slice(0, 2);
  const gg = clean.slice(2, 4);
  const bb = clean.slice(4, 6);
  return `${alphaHex}${bb}${gg}${rr}`.toLowerCase();
}

function sanitizeBaseName(name: string, fallback: string): string {
  const clean = (name || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean.slice(0, 50) || fallback;
}

function safeFileStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatTowerLabel(t: Tower, style: LabelStyle): string {
  const loc = t.locNo || t.name || 'Tower';
  if (t.category === 'substation') {
    return t.name || loc;
  }
  if (style === 'loc_only') {
    return `Loc ${loc}`;
  }
  if (style === 'loc_type') {
    const shortType = t.towerType ? t.towerType.split(' ')[0] : '';
    return shortType ? `Loc ${loc} (${shortType})` : `Loc ${loc}`;
  }
  if (t.towerType) {
    return `Loc ${loc} (${t.towerType.split(' ')[0]}${t.extension ? ` ${t.extension}` : ''})`;
  }
  return `Loc ${loc}`;
}

function buildTowerSpecPairs(line: TransmissionLine, t: Tower): [string, string][] {
  const pairs: [string, string][] = [
    ['Line Name', line.name],
    ['Voltage', line.voltageLabel],
    ['Circuit', line.circuitType !== 'UNKNOWN' ? line.circuitType : ''],
    ['Loc No.', t.locNo || t.name],
    ['Category', t.category],
    ['Tower Type', t.towerType],
    ['Extension', t.extension],
    ['Cumulative Chainage', `${t.cumulativeKm.toFixed(3)} km`],
    ['Prev Span (m)', t.spanPrevM !== null ? `${t.spanPrevM}` : ''],
    ['Next Span (m)', t.spanNextM !== null ? `${t.spanNextM}` : ''],
    ['Deviation Angle', t.deviationAngle],
    ['Foundation / Soil', t.foundationType],
    ['Crossings', t.crossings],
    ['Substation End', t.substationEnd],
    ['Elevation / RL (m)', t.elevationM !== null ? `${t.elevationM.toFixed(1)}` : ''],
    ['Latitude', t.latitude.toFixed(6)],
    ['Longitude', t.longitude.toFixed(6)],
    ['Notes', t.descriptionClean],
  ];
  for (const attr of t.attributes) {
    if (
      attr.key &&
      attr.value &&
      !pairs.some(([k]) => k.toLowerCase() === attr.key.toLowerCase())
    ) {
      pairs.push([attr.key, attr.value]);
    }
  }
  return pairs.filter(([, v]) => v && v.trim().length > 0);
}

function buildDescriptionHtmlTable(rows: [string, string][]): string {
  const cleanRows = rows.filter(([, v]) => v && v.trim().length > 0);
  const trs = cleanRows
    .map(
      ([k, v]) =>
        `<tr><td style="font-weight:bold;padding:4px 8px;border:1px solid #ccc;background:#f4f4f4;">${safeCdataHtml(k)}</td><td style="padding:4px 8px;border:1px solid #ccc;">${safeCdataHtml(v)}</td></tr>`
    )
    .join('');
  return `<![CDATA[<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">${trs}</table>]]>`;
}

function buildPlainTextDescription(rows: [string, string][]): string {
  return rows
    .filter(([, v]) => v && v.trim().length > 0)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

function buildExtendedDataXml(rows: [string, string][]): string {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const [k, v] of rows) {
    const cleanKey = stripInvalidXmlChars(k).trim();
    const cleanVal = stripInvalidXmlChars(v).trim();
    if (!cleanKey || !cleanVal) continue;
    const lower = cleanKey.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    items.push(
      `          <Data name="${escapeXml(cleanKey)}"><value>${escapeXml(cleanVal)}</value></Data>`
    );
  }
  return items.length > 0 ? `        <ExtendedData>\n${items.join('\n')}\n        </ExtendedData>` : '';
}

async function deliverExportFile(
  fileName: string,
  content: string | Uint8Array,
  mimeType: string,
  title: string
): Promise<void> {
  const isBinary = typeof content !== 'string';
  let file: File | null = null;
  try {
    file = new File(Paths.cache, fileName);
    if (file.exists) {
      file.delete();
    }
    file.create({ overwrite: true });
    await file.write(content);
  } catch {
    file = null;
  }

  if (file && file.exists) {
    Alert.alert(
      'Export Ready',
      `Created "${fileName}".\n\nOpen it directly in Google Earth / Maps / Excel, or share via WhatsApp, Drive or Email.`,
      [
        {
          text: 'Open in App',
          onPress: async () => {
            try {
              await file!.preview({ mimeType, title });
            } catch {
              await Share.share({
                title,
                url: file!.contentUri,
                message: !isBinary && content.length < 180000 ? content : `File saved: ${fileName}`,
              });
            }
          },
        },
        {
          text: 'Share',
          onPress: async () => {
            try {
              await Share.share(
                isBinary
                  ? { title: fileName, url: file!.contentUri, message: `Exported ${fileName}` }
                  : { title: fileName, message: content }
              );
            } catch {
              await file!.preview({ mimeType, title });
            }
          },
        },
        { text: 'Done', style: 'cancel' },
      ]
    );
    return;
  }

  if (!isBinary) {
    await Share.share({ title: fileName, message: content });
  } else {
    throw new Error('Could not create binary export file in device cache.');
  }
}

function matchesLineFilter(lineIds: string[] | undefined, lineId: string): boolean {
  if (!lineIds || lineIds.length === 0 || lineIds.includes('__none__')) return true;
  return lineIds.includes(lineId);
}

async function fetchSelectedLines(lineIds?: string[]): Promise<TransmissionLine[]> {
  if (lineIds && lineIds.includes('__none__')) return [];
  const all = await getAllLines();
  if (lineIds && lineIds.length > 0) {
    const set = new Set(lineIds);
    return all.filter((l) => set.has(l.id));
  }
  return all;
}

async function buildLineFolderXml(
  line: TransmissionLine,
  opts: ExportOptions
): Promise<{ stylesXml: string; folderXml: string }> {
  const db = await getDb();
  const towers = opts.includeTowers ? await getTowersForLine(line.id) : [];
  const plyRows = opts.includePaths
    ? await db.getAllAsync<{ name: string; color: string; width: number; coords_json: string }>(
        `SELECT name, color, width, coords_json FROM polylines WHERE line_id = ?`,
        [line.id]
      )
    : [];
  const pgnRows = opts.includeBoundaries
    ? await db.getAllAsync<{ name: string; stroke_color: string; coords_json: string }>(
        `SELECT name, stroke_color, coords_json FROM polygons WHERE line_id = ?`,
        [line.id]
      )
    : [];

  const lineColorKml = cssHexToKmlColor(line.color, 'ff');
  const polyFillKml = cssHexToKmlColor(line.color, '44');

  const safeId = safeXmlId(line.id);
  const styleIdLine = `style_line_${safeId}`;
  const styleIdTower = `style_twr_${safeId}`;
  const styleIdAngle = `style_ang_${safeId}`;
  const styleIdCross = `style_crs_${safeId}`;
  const styleIdSub = `style_sub_${safeId}`;
  const styleIdPoly = `style_poly_${safeId}`;

  const stylesXml = `    <Style id="${styleIdLine}">
      <LineStyle><color>${lineColorKml}</color><width>5</width></LineStyle>
    </Style>
    <Style id="${styleIdTower}">
      <IconStyle>
        <color>${lineColorKml}</color>
        <scale>1.0</scale>
        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon>
      </IconStyle>
      <LabelStyle><color>ffffffff</color><scale>0.9</scale></LabelStyle>
    </Style>
    <Style id="${styleIdAngle}">
      <IconStyle>
        <color>ffed3a7c</color>
        <scale>1.05</scale>
        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/target.png</href></Icon>
      </IconStyle>
      <LabelStyle><color>ffffffff</color><scale>0.9</scale></LabelStyle>
    </Style>
    <Style id="${styleIdCross}">
      <IconStyle>
        <color>ff0677d9</color>
        <scale>1.05</scale>
        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/caution.png</href></Icon>
      </IconStyle>
      <LabelStyle><color>ff00e5ff</color><scale>0.9</scale></LabelStyle>
    </Style>
    <Style id="${styleIdSub}">
      <IconStyle>
        <color>ff00ffff</color>
        <scale>1.25</scale>
        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/square.png</href></Icon>
      </IconStyle>
      <LabelStyle><color>ff00ffff</color><scale>1.05</scale></LabelStyle>
    </Style>
    <Style id="${styleIdPoly}">
      <LineStyle><color>${lineColorKml}</color><width>3</width></LineStyle>
      <PolyStyle><color>${polyFillKml}</color></PolyStyle>
    </Style>`;

  const polyMarks: string[] = [];
  for (const p of plyRows) {
    let coords: LatLng[] = [];
    try {
      coords = JSON.parse(p.coords_json || '[]');
    } catch {
      coords = [];
    }
    const validCoords = coords.filter((c) => c && isValidCoord(c.latitude, c.longitude));
    if (validCoords.length < 2) continue;
    const coordStr = validCoords
      .map((c) => `${c.longitude.toFixed(6)},${c.latitude.toFixed(6)},0`)
      .join(' ');
    polyMarks.push(`      <Placemark>
        <name>${escapeXml(p.name || `${line.name} Path`)}</name>
        <visibility>1</visibility>
        <styleUrl>#${styleIdLine}</styleUrl>
        <LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${coordStr}</coordinates></LineString>
      </Placemark>`);
  }

  const boundaryMarks: string[] = [];
  for (const pg of pgnRows) {
    let coords: LatLng[] = [];
    try {
      coords = JSON.parse(pg.coords_json || '[]');
    } catch {
      coords = [];
    }
    const validCoords = coords.filter((c) => c && isValidCoord(c.latitude, c.longitude));
    if (validCoords.length < 3) continue;
    const ring = [...validCoords];
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first.latitude !== last.latitude || first.longitude !== last.longitude) {
      ring.push(first);
    }
    const coordStr = ring
      .map((c) => `${c.longitude.toFixed(6)},${c.latitude.toFixed(6)},0`)
      .join(' ');
    boundaryMarks.push(`      <Placemark>
        <name>${escapeXml(pg.name || `${line.name} Boundary`)}</name>
        <visibility>1</visibility>
        <styleUrl>#${styleIdPoly}</styleUrl>
        <Polygon><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>${coordStr}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>`);
  }

  const towerMarks = towers
    .filter((t) => isValidCoord(t.latitude, t.longitude))
    .map((t) => {
      const fullLabel = formatTowerLabel(t, opts.labelStyle);
      const pairs = buildTowerSpecPairs(line, t);
      const styleId =
        t.category === 'substation'
          ? styleIdSub
          : t.category === 'crossing'
            ? styleIdCross
            : t.category === 'angle_point'
              ? styleIdAngle
              : styleIdTower;
      const descXml = opts.includeHtmlTable
        ? `        <description>${buildDescriptionHtmlTable(pairs)}</description>\n`
        : `        <description>${escapeXml(buildPlainTextDescription(pairs))}</description>\n`;
      const extXml = opts.includeExtendedData ? `${buildExtendedDataXml(pairs)}\n` : '';
      return `      <Placemark>
        <name>${escapeXml(fullLabel)}</name>
        <visibility>1</visibility>
        <styleUrl>#${styleId}</styleUrl>
${descXml}${extXml}        <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${t.longitude.toFixed(6)},${t.latitude.toFixed(6)},0</coordinates></Point>
      </Placemark>`;
    });

  const fullFolderName = `${line.voltageLabel}${
    line.circuitType !== 'UNKNOWN' ? ` ${line.circuitType}` : ''
  } ${line.name} (${line.totalLengthKm.toFixed(2)} km)`;

  const subFolders: string[] = [];
  if (polyMarks.length > 0) {
    subFolders.push(`      <Folder>\n        <name>Line Path &amp; Corridor (${polyMarks.length})</name>\n        <open>1</open>\n${polyMarks.join('\n')}\n      </Folder>`);
  }
  if (boundaryMarks.length > 0) {
    subFolders.push(`      <Folder>\n        <name>Substations &amp; Boundaries (${boundaryMarks.length})</name>\n        <open>1</open>\n${boundaryMarks.join('\n')}\n      </Folder>`);
  }
  if (towerMarks.length > 0) {
    subFolders.push(`      <Folder>\n        <name>Towers (${towerMarks.length})</name>\n        <open>1</open>\n${towerMarks.join('\n')}\n      </Folder>`);
  }

  return {
    stylesXml,
    folderXml: `    <Folder>
      <name>${escapeXml(fullFolderName)}</name>
      <open>1</open>
${subFolders.join('\n')}
    </Folder>`,
  };
}

export async function buildKmlDocument(opts: ExportOptions): Promise<{ kml: string; itemCount: number; docName: string }> {
  const lines = await fetchSelectedLines(opts.lineIds);
  const places = opts.includePlaces ? await getSavedPlaces() : [];
  const patrolLogs = opts.includePatrolLogs
    ? await getPatrolLogs({ limit: 1000 })
    : [];
  const filteredPatrol = patrolLogs.filter(
    (p) => matchesLineFilter(opts.lineIds, p.lineId) && isValidCoord(p.latitude, p.longitude)
  );
  const validPlaces = places.filter((p) => isValidCoord(p.latitude, p.longitude));

  const docStyles: string[] = [];
  const folders: string[] = [];
  for (const line of lines) {
    const built = await buildLineFolderXml(line, opts);
    docStyles.push(built.stylesXml);
    folders.push(built.folderXml);
  }

  if (filteredPatrol.length > 0) {
    docStyles.push(`    <Style id="style_patrol_log">
      <IconStyle>
        <color>ff2626dc</color>
        <scale>1.0</scale>
        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/caution.png</href></Icon>
      </IconStyle>
      <LabelStyle><color>ffffffff</color><scale>0.85</scale></LabelStyle>
    </Style>`);
    const marks = filteredPatrol.map((l) => {
      const pairs: [string, string][] = [
        ['Status', l.status],
        ['Line', l.lineName],
        ['Loc No.', l.towerLocNo],
        ['Chainage', `${l.cumulativeKm.toFixed(3)} km`],
        ['Time', new Date(l.createdAt).toLocaleString()],
        ['Remark', l.remark],
      ];
      return `      <Placemark>
        <name>${escapeXml(`[${l.status}] Loc ${l.towerLocNo} - ${l.lineName}`)}</name>
        <visibility>1</visibility>
        <styleUrl>#style_patrol_log</styleUrl>
        <description>${opts.includeHtmlTable ? buildDescriptionHtmlTable(pairs) : escapeXml(buildPlainTextDescription(pairs))}</description>
        <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${l.longitude.toFixed(6)},${l.latitude.toFixed(6)},0</coordinates></Point>
      </Placemark>`;
    });
    folders.push(
      `    <Folder>\n      <name>Patrol Inspection Logs (${filteredPatrol.length})</name>\n      <open>0</open>\n${marks.join('\n')}\n    </Folder>`
    );
  }

  if (validPlaces.length > 0) {
    docStyles.push(`    <Style id="style_saved_place">
      <IconStyle>
        <color>ff0b9ef5</color>
        <scale>1.05</scale>
        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/target.png</href></Icon>
      </IconStyle>
      <LabelStyle><color>ff93e8ff</color><scale>0.9</scale></LabelStyle>
    </Style>`);
    const marks = validPlaces.map((p) => {
      const pairs: [string, string][] = [
        ['Place Name', p.name],
        ['Category', p.category],
        ['Note', p.note],
        ['Elevation / RL (m)', p.elevationM !== null ? `${Math.round(p.elevationM)}` : ''],
      ];
      return `      <Placemark>
        <name>${escapeXml(`${p.name} (${p.category})`)}</name>
        <visibility>1</visibility>
        <styleUrl>#style_saved_place</styleUrl>
        <description>${opts.includeHtmlTable ? buildDescriptionHtmlTable(pairs) : escapeXml(buildPlainTextDescription(pairs))}</description>
        <Point><altitudeMode>clampToGround</altitudeMode><coordinates>${p.longitude.toFixed(6)},${p.latitude.toFixed(6)},0</coordinates></Point>
      </Placemark>`;
    });
    folders.push(
      `    <Folder>\n      <name>My Saved Places (${validPlaces.length})</name>\n      <open>0</open>\n${marks.join('\n')}\n    </Folder>`
    );
  }

  const docName =
    opts.customFileName?.trim() ||
    (lines.length === 1 ? lines[0].name : `GridTrace POWERGRID (${safeFileStamp()})`);

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(docName)}</name>
    <open>1</open>
    <description>Exported from GridTrace (POWERGRID Offline GIS). Compatible with Google Earth Mobile, Google Earth Pro, Google My Maps &amp; QGIS.</description>
${docStyles.join('\n')}
${folders.join('\n')}
  </Document>
</kml>`;

  return {
    kml,
    itemCount: lines.length + validPlaces.length + filteredPatrol.length,
    docName,
  };
}

export async function buildGeoJson(opts: ExportOptions): Promise<{ content: string; featureCount: number }> {
  const db = await getDb();
  const lines = await fetchSelectedLines(opts.lineIds);
  const features: any[] = [];

  for (const line of lines) {
    if (opts.includePaths) {
      const plyRows = await db.getAllAsync<{ name: string; color: string; coords_json: string }>(
        `SELECT name, color, coords_json FROM polylines WHERE line_id = ?`,
        [line.id]
      );
      for (const p of plyRows) {
        let coords: LatLng[] = [];
        try {
          coords = JSON.parse(p.coords_json || '[]');
        } catch {
          coords = [];
        }
        if (coords.length < 2) continue;
        features.push({
          type: 'Feature',
          properties: {
            featureType: 'corridor',
            name: p.name || `${line.name} Path`,
            lineName: line.name,
            voltage: line.voltageLabel,
            circuitType: line.circuitType,
            stroke: line.color,
            'stroke-width': 4,
          },
          geometry: {
            type: 'LineString',
            coordinates: coords.map((c) => [
              Number(c.longitude.toFixed(6)),
              Number(c.latitude.toFixed(6)),
            ]),
          },
        });
      }
    }

    if (opts.includeBoundaries) {
      const pgnRows = await db.getAllAsync<{ name: string; coords_json: string }>(
        `SELECT name, coords_json FROM polygons WHERE line_id = ?`,
        [line.id]
      );
      for (const pg of pgnRows) {
        let coords: LatLng[] = [];
        try {
          coords = JSON.parse(pg.coords_json || '[]');
        } catch {
          coords = [];
        }
        if (coords.length < 3) continue;
        const ring = coords.map((c) => [
          Number(c.longitude.toFixed(6)),
          Number(c.latitude.toFixed(6)),
        ]);
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
        features.push({
          type: 'Feature',
          properties: {
            featureType: 'boundary',
            name: pg.name || `${line.name} Boundary`,
            lineName: line.name,
            stroke: line.color,
            fill: line.color,
            'fill-opacity': 0.25,
          },
          geometry: { type: 'Polygon', coordinates: [ring] },
        });
      }
    }

    if (opts.includeTowers) {
      const towers = await getTowersForLine(line.id);
      for (const t of towers) {
        const props: Record<string, any> = {
          name: formatTowerLabel(t, opts.labelStyle),
          featureType: t.category,
          lineName: line.name,
          voltage: line.voltageLabel,
          circuitType: line.circuitType,
          locNo: t.locNo,
          towerType: t.towerType,
          extension: t.extension,
          chainageKm: Number(t.cumulativeKm.toFixed(3)),
          spanPrevM: t.spanPrevM,
          spanNextM: t.spanNextM,
          deviationAngle: t.deviationAngle,
          foundationType: t.foundationType,
          crossings: t.crossings,
          substationEnd: t.substationEnd,
          elevationM: t.elevationM,
          notes: t.descriptionClean,
          'marker-color': line.color,
        };
        for (const a of t.attributes) {
          if (a.key && a.value && !(a.key in props)) props[a.key] = a.value;
        }
        features.push({
          type: 'Feature',
          properties: props,
          geometry: {
            type: 'Point',
            coordinates:
              t.elevationM !== null
                ? [Number(t.longitude.toFixed(6)), Number(t.latitude.toFixed(6)), Number(t.elevationM.toFixed(1))]
                : [Number(t.longitude.toFixed(6)), Number(t.latitude.toFixed(6))],
          },
        });
      }
    }
  }

  if (opts.includePatrolLogs) {
    const logs = await getPatrolLogs({ limit: 1000 });
    const filtered = logs.filter((p) => matchesLineFilter(opts.lineIds, p.lineId));
    for (const l of filtered) {
      features.push({
        type: 'Feature',
        properties: {
          featureType: 'patrol_log',
          name: `[${l.status}] Loc ${l.towerLocNo}`,
          status: l.status,
          lineName: l.lineName,
          chainageKm: Number(l.cumulativeKm.toFixed(3)),
          remark: l.remark,
          timestamp: new Date(l.createdAt).toISOString(),
        },
        geometry: {
          type: 'Point',
          coordinates: [Number(l.longitude.toFixed(6)), Number(l.latitude.toFixed(6))],
        },
      });
    }
  }

  if (opts.includePlaces) {
    const places = await getSavedPlaces();
    for (const p of places) {
      features.push({
        type: 'Feature',
        properties: {
          featureType: 'saved_place',
          name: p.name,
          category: p.category,
          note: p.note,
          elevationM: p.elevationM,
        },
        geometry: {
          type: 'Point',
          coordinates:
            p.elevationM !== null
              ? [Number(p.longitude.toFixed(6)), Number(p.latitude.toFixed(6)), Math.round(p.elevationM)]
              : [Number(p.longitude.toFixed(6)), Number(p.latitude.toFixed(6))],
        },
      });
    }
  }

  const fc = {
    type: 'FeatureCollection',
    name: opts.customFileName?.trim() || `GridTrace_POWERGRID_${safeFileStamp()}`,
    features,
  };
  return { content: JSON.stringify(fc, null, 2), featureCount: features.length };
}

export async function buildGpxDocument(opts: ExportOptions): Promise<{ gpx: string; itemCount: number }> {
  const db = await getDb();
  const lines = await fetchSelectedLines(opts.lineIds);
  const wpts: string[] = [];
  const trks: string[] = [];

  for (const line of lines) {
    if (opts.includeTowers) {
      const towers = await getTowersForLine(line.id);
      for (const t of towers) {
        const desc = buildPlainTextDescription(buildTowerSpecPairs(line, t));
        wpts.push(`  <wpt lat="${t.latitude.toFixed(6)}" lon="${t.longitude.toFixed(6)}">
${t.elevationM !== null ? `    <ele>${t.elevationM.toFixed(1)}</ele>\n` : ''}    <name>${escapeXml(formatTowerLabel(t, opts.labelStyle))}</name>
    <desc>${escapeXml(desc)}</desc>
    <type>${escapeXml(t.category)}</type>
  </wpt>`);
      }
    }

    if (opts.includePaths) {
      const plyRows = await db.getAllAsync<{ name: string; coords_json: string }>(
        `SELECT name, coords_json FROM polylines WHERE line_id = ?`,
        [line.id]
      );
      for (const p of plyRows) {
        let coords: LatLng[] = [];
        try {
          coords = JSON.parse(p.coords_json || '[]');
        } catch {
          coords = [];
        }
        if (coords.length < 2) continue;
        const pts = coords
          .map(
            (c) => `      <trkpt lat="${c.latitude.toFixed(6)}" lon="${c.longitude.toFixed(6)}" />`
          )
          .join('\n');
        trks.push(`  <trk>
    <name>${escapeXml(p.name || line.name)}</name>
    <type>${escapeXml(`${line.voltageLabel} ${line.circuitType}`)}</type>
    <trkseg>
${pts}
    </trkseg>
  </trk>`);
      }
    }
  }

  if (opts.includePlaces) {
    const places = await getSavedPlaces();
    for (const p of places) {
      wpts.push(`  <wpt lat="${p.latitude.toFixed(6)}" lon="${p.longitude.toFixed(6)}">
${p.elevationM !== null ? `    <ele>${p.elevationM.toFixed(1)}</ele>\n` : ''}    <name>${escapeXml(p.name)}</name>
    <desc>${escapeXml(`${p.category}${p.note ? ` — ${p.note}` : ''}`)}</desc>
    <type>SavedPlace</type>
  </wpt>`);
    }
  }

  if (opts.includePatrolLogs) {
    const logs = await getPatrolLogs({ limit: 500 });
    const filtered = logs.filter((l) => matchesLineFilter(opts.lineIds, l.lineId));
    for (const l of filtered) {
      wpts.push(`  <wpt lat="${l.latitude.toFixed(6)}" lon="${l.longitude.toFixed(6)}">
    <name>${escapeXml(`[${l.status}] Loc ${l.towerLocNo}`)}</name>
    <desc>${escapeXml(`${l.lineName} | ${l.remark}`)}</desc>
    <type>PatrolLog</type>
  </wpt>`);
    }
  }

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GridTrace POWERGRID Offline GIS" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(opts.customFileName?.trim() || `GridTrace POWERGRID (${safeFileStamp()})`)}</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
${wpts.join('\n')}
${trks.join('\n')}
</gpx>`;

  return { gpx, itemCount: wpts.length + trks.length };
}

export async function buildTowersCsv(opts: ExportOptions): Promise<{ csv: string; rowCount: number }> {
  const lines = await fetchSelectedLines(opts.lineIds);
  const header =
    'Name,Latitude,Longitude,Description,Line,Voltage,Circuit,LocNo,Category,TowerType,Extension,ChainageKm,PrevSpanM,NextSpanM,DeviationAngle,Foundation,Crossings,SubstationEnd,ElevationM,Notes';
  const rows: string[] = [];

  for (const line of lines) {
    if (!opts.includeTowers) continue;
    const towers = await getTowersForLine(line.id);
    for (const t of towers) {
      const desc = buildPlainTextDescription(buildTowerSpecPairs(line, t)).replace(/\n/g, ' | ');
      rows.push(
        [
          escapeCsv(formatTowerLabel(t, opts.labelStyle)),
          t.latitude.toFixed(6),
          t.longitude.toFixed(6),
          escapeCsv(desc),
          escapeCsv(line.name),
          escapeCsv(line.voltageLabel),
          escapeCsv(line.circuitType),
          escapeCsv(t.locNo),
          escapeCsv(t.category),
          escapeCsv(t.towerType),
          escapeCsv(t.extension),
          t.cumulativeKm.toFixed(3),
          t.spanPrevM ?? '',
          t.spanNextM ?? '',
          escapeCsv(t.deviationAngle),
          escapeCsv(t.foundationType),
          escapeCsv(t.crossings),
          escapeCsv(t.substationEnd),
          t.elevationM !== null ? t.elevationM.toFixed(1) : '',
          escapeCsv(t.descriptionClean),
        ].join(',')
      );
    }
  }

  return { csv: [header, ...rows].join('\n'), rowCount: rows.length };
}

/**
 * Main customizable export dispatcher supporting .kml, .kmz, .geojson, .gpx,
 * Google My Maps .csv, and full .json backup.
 */
export async function runCustomExport(opts: ExportOptions): Promise<number> {
  const lines = await fetchSelectedLines(opts.lineIds);
  const defaultBase =
    lines.length === 1
      ? `${lines[0].name}_${safeFileStamp()}`
      : `GridTrace_POWERGRID_${safeFileStamp()}`;
  const baseName = sanitizeBaseName(opts.customFileName || '', defaultBase);

  if (opts.format === 'kml') {
    const { kml, itemCount } = await buildKmlDocument(opts);
    if (itemCount === 0) return 0;
    await deliverExportFile(
      `${baseName}.kml`,
      kml,
      'application/vnd.google-earth.kml+xml',
      `${baseName}.kml`
    );
    return itemCount;
  }

  if (opts.format === 'kmz') {
    const { kml, itemCount } = await buildKmlDocument(opts);
    if (itemCount === 0) return 0;
    const zip = new JSZip();
    zip.file('doc.kml', kml);
    const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    await deliverExportFile(
      `${baseName}.kmz`,
      bytes,
      'application/vnd.google-earth.kmz',
      `${baseName}.kmz`
    );
    return itemCount;
  }

  if (opts.format === 'geojson') {
    const { content, featureCount } = await buildGeoJson(opts);
    if (featureCount === 0) return 0;
    await deliverExportFile(
      `${baseName}.geojson`,
      content,
      'application/geo+json',
      `${baseName}.geojson`
    );
    return featureCount;
  }

  if (opts.format === 'gpx') {
    const { gpx, itemCount } = await buildGpxDocument(opts);
    if (itemCount === 0) return 0;
    await deliverExportFile(
      `${baseName}.gpx`,
      gpx,
      'application/gpx+xml',
      `${baseName}.gpx`
    );
    return itemCount;
  }

  if (opts.format === 'csv_towers') {
    const { csv, rowCount } = await buildTowersCsv(opts);
    if (rowCount === 0) return 0;
    await deliverExportFile(
      `${baseName}_Towers.csv`,
      csv,
      'text/csv',
      `${baseName}_Towers.csv`
    );
    return rowCount;
  }

  // Full JSON backup (includes PTW permits, bay contacts, settings, fault events, photo metadata & POWERGRID registers)
  const [
    patrolLogs,
    savedPlaces,
    earthReadings,
    faultEvents,
    towerPhotos,
    permitsRaw,
    bayContactsRaw,
    appSettingsRaw,
    thermalLogsRaw,
    crossingNotesRaw,
    spareStockRaw,
    defectCatsRaw,
    defectStatesRaw,
    switchyardBaysRaw,
  ] = await Promise.all([
    opts.includePatrolLogs ? getPatrolLogs({ limit: 5000 }) : Promise.resolve([]),
    opts.includePlaces ? getSavedPlaces() : Promise.resolve([]),
    opts.includeEarthReadings ? getEarthReadings() : Promise.resolve([]),
    getFaultEvents(undefined, 5000),
    getAllTowerPhotos(5000),
    getSetting('gridtrace_ptw_permits_v1'),
    getSetting('gridtrace_bay_contacts_v1'),
    getSetting('gridtrace_app_settings_v1'),
    getSetting('gridtrace_thermal_logs_v1'),
    getSetting('gridtrace_crossing_notes_v1'),
    getSetting('gridtrace_spare_stock_v1'),
    getSetting('gridtrace_defect_categories_v1'),
    getSetting('gridtrace_defect_states_v1'),
    getSetting('gridtrace_switchyard_bays_v1'),
  ]);
  const safeParse = (raw: string | null) => {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const ptwPermitsParsed = safeParse(permitsRaw);
  const ptwPermits: any[] = Array.isArray(ptwPermitsParsed) ? ptwPermitsParsed : [];
  const bayContactsParsed = safeParse(bayContactsRaw);
  const bayContacts: Record<string, any> | null =
    bayContactsParsed && typeof bayContactsParsed === 'object' && !Array.isArray(bayContactsParsed)
      ? bayContactsParsed
      : null;
  const appSettingsParsed = safeParse(appSettingsRaw);
  const appSettings: Record<string, any> | null =
    appSettingsParsed && typeof appSettingsParsed === 'object' && !Array.isArray(appSettingsParsed)
      ? appSettingsParsed
      : null;
  const extraSettings: Record<string, string> = {};
  if (thermalLogsRaw) extraSettings.gridtrace_thermal_logs_v1 = thermalLogsRaw;
  if (crossingNotesRaw) extraSettings.gridtrace_crossing_notes_v1 = crossingNotesRaw;
  if (spareStockRaw) extraSettings.gridtrace_spare_stock_v1 = spareStockRaw;
  if (defectCatsRaw) extraSettings.gridtrace_defect_categories_v1 = defectCatsRaw;
  if (defectStatesRaw) extraSettings.gridtrace_defect_states_v1 = defectStatesRaw;
  if (switchyardBaysRaw) extraSettings.gridtrace_switchyard_bays_v1 = switchyardBaysRaw;

  const towersByLine: Record<string, any[]> = {};
  if (opts.includeTowers) {
    for (const l of lines) {
      towersByLine[l.id] = await getTowersForLine(l.id);
    }
  }
  const payload = {
    app: 'GridTrace POWERGRID Offline GIS',
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    lines,
    towersByLine,
    patrolLogs,
    savedPlaces,
    earthReadings,
    faultEvents,
    towerPhotos,
    ptwPermits,
    bayContacts,
    appSettings,
    extraSettings,
  };
  await deliverExportFile(
    `${baseName}_Backup.json`,
    JSON.stringify(payload, null, 2),
    'application/json',
    `${baseName}_Backup.json`
  );
  return (
    lines.length +
    patrolLogs.length +
    savedPlaces.length +
    earthReadings.length +
    faultEvents.length +
    ptwPermits.length
  );
}

// Convenience wrappers kept compatible with existing callers
export async function exportSingleLineAsKml(lineId: string, lineName: string): Promise<void> {
  await runCustomExport({
    ...DEFAULT_EXPORT_OPTIONS,
    format: 'kml',
    lineIds: [lineId],
    customFileName: lineName,
    includePatrolLogs: false,
    includePlaces: false,
  });
}

export async function exportAllDataAsKml(): Promise<number> {
  return runCustomExport({ ...DEFAULT_EXPORT_OPTIONS, format: 'kml' });
}

export async function exportFullBackupJson(): Promise<void> {
  await runCustomExport({
    ...DEFAULT_EXPORT_OPTIONS,
    format: 'json',
    includeEarthReadings: true,
  });
}

export async function exportPatrolLogsCsv(): Promise<number> {
  const logs = await getPatrolLogs({ limit: 1000 });
  if (logs.length === 0) return 0;
  const header = 'Timestamp,Line,Voltage,LocNo,Status,ChainageKm,Lat,Lng,Remark';
  const rows = logs.map((l) =>
    [
      escapeCsv(new Date(l.createdAt).toISOString()),
      escapeCsv(l.lineName),
      escapeCsv(l.voltageLabel),
      escapeCsv(l.towerLocNo),
      escapeCsv(l.status),
      l.cumulativeKm.toFixed(3),
      l.latitude.toFixed(6),
      l.longitude.toFixed(6),
      escapeCsv(l.remark),
    ].join(',')
  );
  await deliverExportFile(
    `GridTrace_Patrol_Logs_${safeFileStamp()}.csv`,
    [header, ...rows].join('\n'),
    'text/csv',
    'Patrol Logs CSV'
  );
  return logs.length;
}

export async function exportLinesCsv(): Promise<number> {
  const lines = await getAllLines();
  if (lines.length === 0) return 0;
  const header = 'Name,Voltage,Circuit,LengthKm,Towers,EndA,EndB,FileName';
  const rows = lines.map((l) =>
    [
      escapeCsv(l.name),
      escapeCsv(l.voltageLabel),
      escapeCsv(l.circuitType),
      l.totalLengthKm.toFixed(2),
      l.towerCount,
      escapeCsv(l.endAName),
      escapeCsv(l.endBName),
      escapeCsv(l.fileName),
    ].join(',')
  );
  await deliverExportFile(
    `GridTrace_Line_Directory_${safeFileStamp()}.csv`,
    [header, ...rows].join('\n'),
    'text/csv',
    'Line Directory CSV'
  );
  return lines.length;
}

export async function exportPlacesCsv(): Promise<number> {
  const places = await getSavedPlaces();
  if (places.length === 0) return 0;
  const header = 'Name,Category,Lat,Lng,ElevationM,Note';
  const rows = places.map((p) =>
    [
      escapeCsv(p.name),
      escapeCsv(p.category),
      p.latitude.toFixed(6),
      p.longitude.toFixed(6),
      p.elevationM !== null ? Math.round(p.elevationM) : '',
      escapeCsv(p.note),
    ].join(',')
  );
  await deliverExportFile(
    `GridTrace_Saved_Places_${safeFileStamp()}.csv`,
    [header, ...rows].join('\n'),
    'text/csv',
    'Saved Places CSV'
  );
  return places.length;
}

export async function exportEarthCsv(): Promise<number> {
  const rowsData = await getEarthReadings();
  if (rowsData.length === 0) return 0;
  const header = 'Timestamp,Line,LocNo,ResistanceOhm,Soil,Remark';
  const rows = rowsData.map((r) =>
    [
      escapeCsv(new Date(r.createdAt).toISOString()),
      escapeCsv(r.lineName),
      escapeCsv(r.locNo),
      r.resistanceOhm.toFixed(2),
      escapeCsv(r.soilCondition),
      escapeCsv(r.remark),
    ].join(',')
  );
  await deliverExportFile(
    `GridTrace_Earth_Resistance_${safeFileStamp()}.csv`,
    [header, ...rows].join('\n'),
    'text/csv',
    'Earth Resistance CSV'
  );
  return rowsData.length;
}

/**
 * Office/SAP-PM-friendly Defect Register CSV linking Patrol Logs with
 * CAT-I / CAT-II / CAT-III priority and workflow state.
 */
export async function exportDefectRegisterCsv(): Promise<number> {
  const [logs, catsRaw, statesRaw] = await Promise.all([
    getPatrolLogs({ limit: 5000 }),
    getSetting('gridtrace_defect_categories_v1'),
    getSetting('gridtrace_defect_states_v1'),
  ]);
  if (logs.length === 0) return 0;

  let cats: Record<string, string> = {};
  let states: Record<string, string> = {};
  try {
    const p = catsRaw ? JSON.parse(catsRaw) : {};
    if (p && typeof p === 'object') cats = p;
  } catch {}
  try {
    const s = statesRaw ? JSON.parse(statesRaw) : {};
    if (s && typeof s === 'object') states = s;
  } catch {}

  const defaultCat = (status: string): string => {
    if (status === 'OK') return 'OK';
    if (status === 'Tripping/Flashover') return 'CAT-I';
    if (status === 'Insulator/Hardware' || status === 'Foundation') return 'CAT-II';
    return 'CAT-III';
  };

  const header = 'Date,Line,Voltage,LocNo,DefectCategory,PatrolStatus,WorkflowState,ChainageKm,Lat,Lng,Remark';
  const rows = logs.map((l) => {
    const cat = cats[l.id] || defaultCat(l.status);
    const wf = l.status === 'OK' ? 'Closed' : states[l.id] || 'Open';
    return [
      escapeCsv(new Date(l.createdAt).toLocaleDateString('en-IN')),
      escapeCsv(l.lineName),
      escapeCsv(l.voltageLabel),
      escapeCsv(l.towerLocNo),
      escapeCsv(cat),
      escapeCsv(l.status),
      escapeCsv(wf),
      l.cumulativeKm.toFixed(3),
      l.latitude.toFixed(6),
      l.longitude.toFixed(6),
      escapeCsv(l.remark),
    ].join(',');
  });

  await deliverExportFile(
    `GridTrace_Defect_Register_${safeFileStamp()}.csv`,
    [header, ...rows].join('\n'),
    'text/csv',
    'POWERGRID Defect Register CSV'
  );
  return logs.length;
}
