import { Alert, Share } from 'react-native';
import { File, Paths } from 'expo-file-system';

import {
  getAllLines,
  getEarthReadings,
  getPatrolLogs,
  getSavedPlaces,
  getTowersForLine,
} from '@/src/db/database';
import { getDb } from '@/src/db/database';
import { LatLng } from '@/src/types/grid';

function escapeXml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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

function buildDescriptionHtmlTable(rows: [string, string][]): string {
  const cleanRows = rows.filter(([, v]) => v && v.trim().length > 0);
  const trs = cleanRows
    .map(
      ([k, v]) =>
        `<tr><td style="font-weight:bold;padding:4px 8px;border:1px solid #ccc;background:#f4f4f4;">${escapeXml(k)}</td><td style="padding:4px 8px;border:1px solid #ccc;">${escapeXml(v)}</td></tr>`
    )
    .join('');
  return `<![CDATA[<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">${trs}</table>]]>`;
}

function buildExtendedDataXml(rows: [string, string][]): string {
  const items = rows
    .filter(([, v]) => v && v.trim().length > 0)
    .map(
      ([k, v]) =>
        `          <Data name="${escapeXml(k)}"><value>${escapeXml(v)}</value></Data>`
    )
    .join('\n');
  return items ? `        <ExtendedData>\n${items}\n        </ExtendedData>` : '';
}

function safeFileStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Save export content to a real named file inside `Paths.cache`, then offer
 * the user either:
 *   - "Open in App / Google Earth" (Android ACTION_VIEW via `File.preview`)
 *   - "Share" (WhatsApp / Email / Drive via Android Share Sheet)
 */
async function deliverExportFile(
  fileName: string,
  content: string,
  mimeType: string,
  title: string
): Promise<void> {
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
      `Created "${fileName}". How would you like to open or send it?`,
      [
        {
          text: 'Open File',
          onPress: async () => {
            try {
              await file!.preview({ mimeType, title });
            } catch {
              await Share.share({
                title,
                url: file!.contentUri,
                message: content.length < 180000 ? content : `Saved at ${fileName}`,
              });
            }
          },
        },
        {
          text: 'Share',
          onPress: async () => {
            await Share.share({
              title: fileName,
              message: content,
            });
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
    return;
  }

  await Share.share({ title: fileName, message: content });
}

async function buildLineFolderXml(lineId: string): Promise<string | null> {
  const db = await getDb();
  const lines = await getAllLines();
  const line = lines.find((l) => l.id === lineId);
  if (!line) return null;

  const towers = await getTowersForLine(line.id);
  const plyRows = await db.getAllAsync<{ name: string; color: string; width: number; coords_json: string }>(
    `SELECT name, color, width, coords_json FROM polylines WHERE line_id = ?`,
    [line.id]
  );
  const pgnRows = await db.getAllAsync<{ name: string; stroke_color: string; coords_json: string }>(
    `SELECT name, stroke_color, coords_json FROM polygons WHERE line_id = ?`,
    [line.id]
  );

  const lineColorKml = cssHexToKmlColor(line.color, 'ff');
  const polyFillKml = cssHexToKmlColor(line.color, '44');

  const styleIdLine = `style_line_${line.id}`;
  const styleIdTower = `style_twr_${line.id}`;
  const styleIdSub = `style_sub_${line.id}`;
  const styleIdPoly = `style_poly_${line.id}`;

  const stylesXml = `      <Style id="${styleIdLine}">
        <LineStyle><color>${lineColorKml}</color><width>5</width></LineStyle>
      </Style>
      <Style id="${styleIdTower}">
        <IconStyle>
          <color>${lineColorKml}</color>
          <scale>1.0</scale>
          <Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon>
        </IconStyle>
        <LabelStyle><color>ffffffff</color><scale>0.95</scale></LabelStyle>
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
    if (coords.length < 2) continue;
    const coordStr = coords
      .map((c) => `${c.longitude.toFixed(6)},${c.latitude.toFixed(6)},0`)
      .join(' ');
    polyMarks.push(`      <Placemark>
        <name>${escapeXml(p.name || `${line.name} Path`)}</name>
        <styleUrl>#${styleIdLine}</styleUrl>
        <LineString><tessellate>1</tessellate><coordinates>${coordStr}</coordinates></LineString>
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
    if (coords.length < 3) continue;
    const ring = [...coords];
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
        <styleUrl>#${styleIdPoly}</styleUrl>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>${coordStr}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>`);
  }

  const towerMarks = towers.map((t) => {
    const fullLabel = t.towerType
      ? `Loc ${t.locNo || t.name} (${t.towerType.split(' ')[0]}${t.extension ? ` ${t.extension}` : ''})`
      : `Loc ${t.locNo || t.name}`;
    const pairs: [string, string][] = [
      ['Line Name', line.name],
      ['Voltage', line.voltageLabel],
      ['Circuit', line.circuitType !== 'UNKNOWN' ? line.circuitType : ''],
      ['Loc No.', t.locNo || t.name],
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
    ];
    const isSub = t.category === 'substation';
    return `      <Placemark>
        <name>${escapeXml(fullLabel)}</name>
        <styleUrl>#${isSub ? styleIdSub : styleIdTower}</styleUrl>
        <description>${buildDescriptionHtmlTable(pairs)}</description>
${buildExtendedDataXml(pairs)}
        <Point><coordinates>${t.longitude.toFixed(6)},${t.latitude.toFixed(6)},${(t.elevationM ?? 0).toFixed(1)}</coordinates></Point>
      </Placemark>`;
  });

  const fullFolderName = `${line.voltageLabel}${
    line.circuitType !== 'UNKNOWN' ? ` ${line.circuitType}` : ''
  } ${line.name} (${line.totalLengthKm.toFixed(2)} km)`;

  return `    <Folder>
      <name>${escapeXml(fullFolderName)}</name>
${stylesXml}
      <Folder>
        <name>Line Path &amp; Corridor</name>
${polyMarks.join('\n')}
      </Folder>
${boundaryMarks.length > 0 ? `      <Folder>\n        <name>Substations &amp; Boundaries</name>\n${boundaryMarks.join('\n')}\n      </Folder>` : ''}
      <Folder>
        <name>Towers (${towers.length})</name>
${towerMarks.join('\n')}
      </Folder>
    </Folder>`;
}

/**
 * Export a single transmission line as a Google Earth-ready `.kml` file with
 * FULL names, HTML spec tables, ExtendedData, styled line path & boundaries.
 */
export async function exportSingleLineAsKml(lineId: string, lineName: string): Promise<void> {
  const folder = await buildLineFolderXml(lineId);
  if (!folder) {
    Alert.alert('Not Found', 'Line data could not be loaded.');
    return;
  }
  const safeName = lineName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'POWERGRID_Line';
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(lineName)}</name>
    <description>Exported from GridTrace (POWERGRID Offline GIS)</description>
${folder}
  </Document>
</kml>`;

  await deliverExportFile(
    `${safeName}_${safeFileStamp()}.kml`,
    kml,
    'application/vnd.google-earth.kml+xml',
    `${lineName}.kml`
  );
}

/**
 * Export ALL lines, towers, native line paths, boundaries, patrol issue pins,
 * and saved My Places into one complete Google Earth `.kml` file.
 */
export async function exportAllDataAsKml(): Promise<number> {
  const [lines, places, patrolLogs] = await Promise.all([
    getAllLines(),
    getSavedPlaces(),
    getPatrolLogs({ limit: 500 }),
  ]);

  if (lines.length === 0 && places.length === 0 && patrolLogs.length === 0) {
    return 0;
  }

  const folders: string[] = [];
  for (const line of lines) {
    const f = await buildLineFolderXml(line.id);
    if (f) folders.push(f);
  }

  if (patrolLogs.length > 0) {
    const marks = patrolLogs.map((l) => {
      const pairs: [string, string][] = [
        ['Status', l.status],
        ['Line', l.lineName],
        ['Loc No.', l.towerLocNo],
        ['Chainage', `${l.cumulativeKm.toFixed(3)} km`],
        ['Time', new Date(l.createdAt).toLocaleString()],
        ['Remark', l.remark],
      ];
      return `      <Placemark>
        <name>${escapeXml(`[${l.status}] Loc ${l.towerLocNo} — ${l.lineName}`)}</name>
        <description>${buildDescriptionHtmlTable(pairs)}</description>
        <Point><coordinates>${l.longitude.toFixed(6)},${l.latitude.toFixed(6)},0</coordinates></Point>
      </Placemark>`;
    });
    folders.push(`    <Folder>\n      <name>Patrol Inspection Logs (${patrolLogs.length})</name>\n${marks.join('\n')}\n    </Folder>`);
  }

  if (places.length > 0) {
    const marks = places.map((p) => {
      const pairs: [string, string][] = [
        ['Place Name', p.name],
        ['Category', p.category],
        ['Note', p.note],
        ['Elevation / RL (m)', p.elevationM !== null ? `${Math.round(p.elevationM)}` : ''],
      ];
      return `      <Placemark>
        <name>${escapeXml(`${p.name} (${p.category})`)}</name>
        <description>${buildDescriptionHtmlTable(pairs)}</description>
        <Point><coordinates>${p.longitude.toFixed(6)},${p.latitude.toFixed(6)},${(p.elevationM ?? 0).toFixed(1)}</coordinates></Point>
      </Placemark>`;
    });
    folders.push(`    <Folder>\n      <name>My Saved Places (${places.length})</name>\n${marks.join('\n')}\n    </Folder>`);
  }

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>GridTrace POWERGRID Full Network (${safeFileStamp()})</name>
    <description>Complete offline export of POWERGRID lines, towers, substations, patrol logs, and saved places. Compatible with Google Earth Mobile, Google Earth Pro, and QGIS.</description>
${folders.join('\n')}
  </Document>
</kml>`;

  await deliverExportFile(
    `GridTrace_POWERGRID_${safeFileStamp()}.kml`,
    kml,
    'application/vnd.google-earth.kml+xml',
    'GridTrace POWERGRID Network KML'
  );

  return lines.length + places.length + patrolLogs.length;
}

export async function exportFullBackupJson(): Promise<void> {
  const [lines, patrolLogs, savedPlaces, earthReadings] = await Promise.all([
    getAllLines(),
    getPatrolLogs({ limit: 1000 }),
    getSavedPlaces(),
    getEarthReadings(),
  ]);

  const towersByLine: Record<string, any[]> = {};
  for (const l of lines) {
    towersByLine[l.id] = await getTowersForLine(l.id);
  }

  const payload = {
    app: 'GridTrace POWERGRID Offline GIS',
    exportedAt: new Date().toISOString(),
    lines,
    towersByLine,
    patrolLogs,
    savedPlaces,
    earthReadings,
  };

  await deliverExportFile(
    `GridTrace_Full_Backup_${safeFileStamp()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json',
    'GridTrace Full Backup JSON'
  );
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
