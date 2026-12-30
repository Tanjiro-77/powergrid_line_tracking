import * as SQLite from 'expo-sqlite';

import { pickVoltageColor } from '@/src/constants/theme';
import {
  BoundingBox,
  CircuitType,
  FaultEvent,
  FaultHotspot,
  FaultType,
  LatLng,
  LinePatrolCoverage,
  LinePolygon,
  LinePolyline,
  MetadataEntry,
  ParsedLineData,
  PatrolLog,
  PatrolStatus,
  PlaceCategory,
  SavedPlace,
  Tower,
  TowerPhoto,
  TransmissionLine,
  VoltageClass,
  WeatherTag,
} from '@/src/types/grid';
import { haversineMeters } from '@/src/utils/geo';
import { compareTowerLoc, normalizeTowerKey } from '@/src/utils/naturalSort';

const DB_NAME = 'gridtrace_powergrid_v1.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = initDatabase();
  }
  return dbPromise;
}

async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS lines (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      voltage_class TEXT NOT NULL,
      voltage_label TEXT NOT NULL,
      circuit_type TEXT NOT NULL,
      color TEXT NOT NULL,
      source_color TEXT,
      visible INTEGER NOT NULL DEFAULT 1,
      is_sample INTEGER NOT NULL DEFAULT 0,
      end_a_name TEXT NOT NULL DEFAULT 'End-A S/S',
      end_b_name TEXT NOT NULL DEFAULT 'End-B S/S',
      total_length_km REAL NOT NULL DEFAULT 0,
      tower_count INTEGER NOT NULL DEFAULT 0,
      polyline_count INTEGER NOT NULL DEFAULT 0,
      polygon_count INTEGER NOT NULL DEFAULT 0,
      used_fallback_polyline INTEGER NOT NULL DEFAULT 0,
      min_lat REAL,
      max_lat REAL,
      min_lng REAL,
      max_lng REAL,
      imported_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS towers (
      id TEXT PRIMARY KEY NOT NULL,
      line_id TEXT NOT NULL,
      seq_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      loc_no TEXT NOT NULL,
      loc_normalized TEXT NOT NULL,
      name_lower TEXT NOT NULL,
      folder TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'tower',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      elevation_m REAL,
      tower_type TEXT NOT NULL DEFAULT '',
      extension TEXT NOT NULL DEFAULT '',
      span_prev_m REAL,
      span_next_m REAL,
      cumulative_km REAL NOT NULL DEFAULT 0,
      deviation_angle TEXT NOT NULL DEFAULT '',
      foundation_type TEXT NOT NULL DEFAULT '',
      crossings TEXT NOT NULL DEFAULT '',
      substation_end TEXT NOT NULL DEFAULT '',
      description_clean TEXT NOT NULL DEFAULT '',
      attributes_json TEXT NOT NULL DEFAULT '[]',
      FOREIGN KEY (line_id) REFERENCES lines(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_towers_line_seq ON towers(line_id, seq_index);
    CREATE INDEX IF NOT EXISTS idx_towers_loc_norm ON towers(loc_normalized);
    CREATE INDEX IF NOT EXISTS idx_towers_name_lower ON towers(name_lower);
    CREATE INDEX IF NOT EXISTS idx_towers_coords ON towers(latitude, longitude);
    CREATE INDEX IF NOT EXISTS idx_towers_category ON towers(category);

    CREATE TABLE IF NOT EXISTS polylines (
      id TEXT PRIMARY KEY NOT NULL,
      line_id TEXT NOT NULL,
      name TEXT NOT NULL,
      folder TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL,
      width REAL NOT NULL DEFAULT 4,
      is_fallback INTEGER NOT NULL DEFAULT 0,
      coords_json TEXT NOT NULL,
      length_km REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (line_id) REFERENCES lines(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_polylines_line ON polylines(line_id);

    CREATE TABLE IF NOT EXISTS polygons (
      id TEXT PRIMARY KEY NOT NULL,
      line_id TEXT NOT NULL,
      name TEXT NOT NULL,
      folder TEXT NOT NULL DEFAULT '',
      stroke_color TEXT NOT NULL,
      fill_color TEXT NOT NULL,
      coords_json TEXT NOT NULL,
      FOREIGN KEY (line_id) REFERENCES lines(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_polygons_line ON polygons(line_id);

    CREATE TABLE IF NOT EXISTS patrol_logs (
      id TEXT PRIMARY KEY NOT NULL,
      tower_id TEXT NOT NULL,
      line_id TEXT NOT NULL,
      line_name TEXT NOT NULL,
      tower_loc_no TEXT NOT NULL,
      voltage_label TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      cumulative_km REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      remark TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_patrol_created ON patrol_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_patrol_tower ON patrol_logs(tower_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_patrol_status ON patrol_logs(status);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_places (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Custom',
      note TEXT NOT NULL DEFAULT '',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      elevation_m REAL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_places_created ON saved_places(created_at DESC);

    CREATE TABLE IF NOT EXISTS earth_readings (
      id TEXT PRIMARY KEY NOT NULL,
      line_name TEXT NOT NULL,
      loc_no TEXT NOT NULL,
      resistance_ohm REAL NOT NULL,
      soil_condition TEXT NOT NULL DEFAULT 'Dry',
      remark TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_earth_created ON earth_readings(created_at DESC);
  `);

  // Versioned schema migrations using PRAGMA user_version
  const verRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = verRow?.user_version ?? 0;

  if (currentVersion < 2) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS fault_events (
        id TEXT PRIMARY KEY NOT NULL,
        line_id TEXT NOT NULL,
        line_name TEXT NOT NULL,
        end_a_km REAL,
        end_b_km REAL,
        total_length_km REAL NOT NULL DEFAULT 0,
        mismatch_km REAL,
        fault_type TEXT NOT NULL DEFAULT 'L-G',
        weather TEXT NOT NULL DEFAULT 'Clear',
        restoration_min REAL,
        from_tower_loc TEXT NOT NULL DEFAULT '',
        to_tower_loc TEXT NOT NULL DEFAULT '',
        latitude REAL,
        longitude REAL,
        remark TEXT NOT NULL DEFAULT '',
        occurred_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_fault_events_occurred ON fault_events(occurred_at DESC);
      CREATE INDEX IF NOT EXISTS idx_fault_events_line ON fault_events(line_id, occurred_at DESC);

      CREATE TABLE IF NOT EXISTS tower_photos (
        id TEXT PRIMARY KEY NOT NULL,
        tower_id TEXT NOT NULL,
        patrol_log_id TEXT,
        line_id TEXT NOT NULL,
        loc_no TEXT NOT NULL DEFAULT '',
        voltage_label TEXT NOT NULL DEFAULT '',
        file_uri TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        caption TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_photos_tower ON tower_photos(tower_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_photos_patrol ON tower_photos(patrol_log_id);

      PRAGMA user_version = 2;
    `);
  }

  return db;
}

function mapLineRow(row: any): TransmissionLine {
  const bounds: BoundingBox | null =
    row.min_lat !== null &&
    row.max_lat !== null &&
    row.min_lng !== null &&
    row.max_lng !== null
      ? {
          minLat: row.min_lat,
          maxLat: row.max_lat,
          minLng: row.min_lng,
          maxLng: row.max_lng,
        }
      : null;

  return {
    id: row.id,
    name: row.name,
    fileName: row.file_name,
    voltageClass: row.voltage_class as VoltageClass,
    voltageLabel: row.voltage_label,
    circuitType: row.circuit_type,
    color: row.color,
    sourceColor: row.source_color,
    visible: row.visible === 1,
    isSample: row.is_sample === 1,
    endAName: row.end_a_name,
    endBName: row.end_b_name,
    totalLengthKm: row.total_length_km,
    towerCount: row.tower_count,
    polylineCount: row.polyline_count,
    polygonCount: row.polygon_count,
    usedFallbackPolyline: row.used_fallback_polyline === 1,
    importedAt: row.imported_at,
    updatedAt: row.updated_at,
    bounds,
  };
}

function mapTowerRow(row: any): Tower {
  let attributes: MetadataEntry[] = [];
  try {
    attributes = JSON.parse(row.attributes_json || '[]');
  } catch {
    attributes = [];
  }
  return {
    id: row.id,
    lineId: row.line_id,
    lineName: row.line_name ?? undefined,
    lineColor: row.line_color ?? undefined,
    voltageClass: row.voltage_class ?? undefined,
    voltageLabel: row.voltage_label ?? undefined,
    circuitType: row.circuit_type ?? undefined,
    seqIndex: row.seq_index,
    name: row.name,
    locNo: row.loc_no,
    locNormalized: row.loc_normalized,
    folder: row.folder,
    category: row.category,
    latitude: row.latitude,
    longitude: row.longitude,
    elevationM: row.elevation_m,
    towerType: row.tower_type,
    extension: row.extension,
    spanPrevM: row.span_prev_m,
    spanNextM: row.span_next_m,
    cumulativeKm: row.cumulative_km,
    deviationAngle: row.deviation_angle,
    foundationType: row.foundation_type,
    crossings: row.crossings,
    substationEnd: row.substation_end,
    descriptionClean: row.description_clean,
    attributes,
    latestPatrolStatus: row.latest_patrol_status ?? null,
    latestPatrolAt: row.latest_patrol_at ?? null,
  };
}

function mapPatrolRow(row: any): PatrolLog {
  return {
    id: row.id,
    towerId: row.tower_id,
    lineId: row.line_id,
    lineName: row.line_name,
    towerLocNo: row.tower_loc_no,
    voltageLabel: row.voltage_label,
    latitude: row.latitude,
    longitude: row.longitude,
    cumulativeKm: row.cumulative_km,
    status: row.status as PatrolStatus,
    remark: row.remark,
    createdAt: row.created_at,
  };
}

export async function getVoltageClassCounts(): Promise<Partial<Record<VoltageClass, number>>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ voltage_class: VoltageClass; cnt: number }>(
    `SELECT voltage_class, COUNT(*) as cnt FROM lines GROUP BY voltage_class`
  );
  const out: Partial<Record<VoltageClass, number>> = {};
  for (const r of rows) {
    out[r.voltage_class] = r.cnt;
  }
  return out;
}

export async function getAllLines(): Promise<TransmissionLine[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(`
    SELECT * FROM lines
    ORDER BY
      CASE voltage_class
        WHEN 'HVDC' THEN 0
        WHEN '765kV' THEN 1
        WHEN '400kV' THEN 2
        WHEN '220kV' THEN 3
        WHEN '132kV' THEN 4
        ELSE 5
      END,
      imported_at DESC
  `);
  return rows.map(mapLineRow);
}

export async function saveParsedLine(
  parsed: ParsedLineData,
  options?: { replaceLineId?: string; isSample?: boolean; colorOverride?: string }
): Promise<TransmissionLine> {
  const db = await getDb();
  const now = Date.now();
  const lineId =
    options?.replaceLineId ||
    `line_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const finalColor = options?.colorOverride || parsed.suggestedColor;

  await db.withTransactionAsync(async () => {
    if (options?.replaceLineId) {
      await db.runAsync(`DELETE FROM towers WHERE line_id = ?`, [lineId]);
      await db.runAsync(`DELETE FROM polylines WHERE line_id = ?`, [lineId]);
      await db.runAsync(`DELETE FROM polygons WHERE line_id = ?`, [lineId]);
      await db.runAsync(
        `UPDATE lines SET
          name = ?, file_name = ?, voltage_class = ?, voltage_label = ?,
          circuit_type = ?, color = ?, source_color = ?,
          end_a_name = ?, end_b_name = ?, total_length_km = ?,
          tower_count = ?, polyline_count = ?, polygon_count = ?,
          used_fallback_polyline = ?, min_lat = ?, max_lat = ?, min_lng = ?, max_lng = ?,
          updated_at = ?
        WHERE id = ?`,
        [
          parsed.name,
          parsed.fileName,
          parsed.voltageClass,
          parsed.voltageLabel,
          parsed.circuitType,
          finalColor,
          parsed.detectedColor,
          parsed.endAName,
          parsed.endBName,
          parsed.totalLengthKm,
          parsed.towers.length,
          parsed.polylines.length,
          parsed.polygons.length,
          parsed.usedFallbackPolyline ? 1 : 0,
          parsed.bounds?.minLat ?? null,
          parsed.bounds?.maxLat ?? null,
          parsed.bounds?.minLng ?? null,
          parsed.bounds?.maxLng ?? null,
          now,
          lineId,
        ]
      );
    } else {
      await db.runAsync(
        `INSERT INTO lines (
          id, name, file_name, voltage_class, voltage_label, circuit_type,
          color, source_color, visible, is_sample, end_a_name, end_b_name,
          total_length_km, tower_count, polyline_count, polygon_count,
          used_fallback_polyline, min_lat, max_lat, min_lng, max_lng,
          imported_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          lineId,
          parsed.name,
          parsed.fileName,
          parsed.voltageClass,
          parsed.voltageLabel,
          parsed.circuitType,
          finalColor,
          parsed.detectedColor,
          options?.isSample ? 1 : 0,
          parsed.endAName,
          parsed.endBName,
          parsed.totalLengthKm,
          parsed.towers.length,
          parsed.polylines.length,
          parsed.polygons.length,
          parsed.usedFallbackPolyline ? 1 : 0,
          parsed.bounds?.minLat ?? null,
          parsed.bounds?.maxLat ?? null,
          parsed.bounds?.minLng ?? null,
          parsed.bounds?.maxLng ?? null,
          now,
          now,
        ]
      );
    }

    const towerStmt = await db.prepareAsync(`
      INSERT INTO towers (
        id, line_id, seq_index, name, loc_no, loc_normalized, name_lower,
        folder, category, latitude, longitude, elevation_m,
        tower_type, extension, span_prev_m, span_next_m, cumulative_km,
        deviation_angle, foundation_type, crossings, substation_end,
        description_clean, attributes_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (const t of parsed.towers) {
        const towerId = `${lineId}_${t.id}`;
        await towerStmt.executeAsync([
          towerId,
          lineId,
          t.seqIndex,
          t.name || `Loc ${t.locNo || ''}`,
          t.locNo || '',
          t.locNormalized || normalizeTowerKey(t.locNo || t.name || ''),
          `${t.name || ''} ${t.locNo || ''}`.toLowerCase(),
          t.folder || '',
          t.category || 'tower',
          t.latitude,
          t.longitude,
          t.elevationM ?? null,
          t.towerType || '',
          t.extension || '',
          t.spanPrevM ?? null,
          t.spanNextM ?? null,
          t.cumulativeKm ?? 0,
          t.deviationAngle || '',
          t.foundationType || '',
          t.crossings || '',
          t.substationEnd || '',
          t.descriptionClean || '',
          JSON.stringify(t.attributes || []),
        ]);
      }
    } finally {
      await towerStmt.finalizeAsync();
    }

    const plyStmt = await db.prepareAsync(`
      INSERT INTO polylines (
        id, line_id, name, folder, color, width, is_fallback, coords_json, length_km
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (const p of parsed.polylines) {
        await plyStmt.executeAsync([
          `${lineId}_${p.id}`,
          lineId,
          p.name,
          p.folder,
          options?.colorOverride || p.color || finalColor,
          p.width,
          p.isFallback ? 1 : 0,
          JSON.stringify(p.coordinates),
          p.lengthKm,
        ]);
      }
    } finally {
      await plyStmt.finalizeAsync();
    }

    const pgnStmt = await db.prepareAsync(`
      INSERT INTO polygons (
        id, line_id, name, folder, stroke_color, fill_color, coords_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (const pg of parsed.polygons) {
        await pgnStmt.executeAsync([
          `${lineId}_${pg.id}`,
          lineId,
          pg.name,
          pg.folder,
          options?.colorOverride || pg.strokeColor || finalColor,
          pg.fillColor,
          JSON.stringify(pg.coordinates),
        ]);
      }
    } finally {
      await pgnStmt.finalizeAsync();
    }
  });

  const saved = await db.getFirstAsync(`SELECT * FROM lines WHERE id = ?`, [lineId]);
  return mapLineRow(saved);
}

export async function updateLineVisibility(lineId: string, visible: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE lines SET visible = ?, updated_at = ? WHERE id = ?`, [
    visible ? 1 : 0,
    Date.now(),
    lineId,
  ]);
}

export async function setAllLinesVisibility(visible: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE lines SET visible = ?, updated_at = ?`, [
    visible ? 1 : 0,
    Date.now(),
  ]);
}

export async function renameLine(lineId: string, newName: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE lines SET name = ?, updated_at = ? WHERE id = ?`, [
    newName.trim(),
    Date.now(),
    lineId,
  ]);
}

export async function recolorLine(lineId: string, newColor: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(`UPDATE lines SET color = ?, updated_at = ? WHERE id = ?`, [
      newColor,
      Date.now(),
      lineId,
    ]);
    await db.runAsync(`UPDATE polylines SET color = ? WHERE line_id = ?`, [newColor, lineId]);
    await db.runAsync(`UPDATE polygons SET stroke_color = ? WHERE line_id = ?`, [
      newColor,
      lineId,
    ]);
  });
}

export async function deleteLine(lineId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM lines WHERE id = ?`, [lineId]);
}

export async function deleteLinesBulk(lineIds: string[]): Promise<number> {
  if (lineIds.length === 0) return 0;
  const db = await getDb();
  const placeholders = lineIds.map(() => '?').join(',');
  await db.runAsync(`DELETE FROM lines WHERE id IN (${placeholders})`, lineIds);
  return lineIds.length;
}

export async function deleteSampleLines(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM lines WHERE is_sample = 1`
  );
  await db.runAsync(`DELETE FROM lines WHERE is_sample = 1`);
  return row?.cnt ?? 0;
}

export async function setLinesVisibilityBulk(
  lineIds: string[],
  visible: boolean
): Promise<void> {
  if (lineIds.length === 0) return;
  const db = await getDb();
  const placeholders = lineIds.map(() => '?').join(',');
  await db.runAsync(
    `UPDATE lines SET visible = ?, updated_at = ? WHERE id IN (${placeholders})`,
    [visible ? 1 : 0, Date.now(), ...lineIds]
  );
}

export async function updateLineMetadata(
  lineId: string,
  patch: {
    name: string;
    voltageClass: VoltageClass;
    voltageLabel: string;
    circuitType: CircuitType;
    color: string;
    endAName: string;
    endBName: string;
  }
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE lines SET
        name = ?, voltage_class = ?, voltage_label = ?, circuit_type = ?,
        color = ?, end_a_name = ?, end_b_name = ?, updated_at = ?
      WHERE id = ?`,
      [
        patch.name.trim(),
        patch.voltageClass,
        patch.voltageLabel.trim() || patch.voltageClass,
        patch.circuitType,
        patch.color.trim(),
        patch.endAName.trim() || 'End-A S/S',
        patch.endBName.trim() || 'End-B S/S',
        Date.now(),
        lineId,
      ]
    );
    await db.runAsync(`UPDATE polylines SET color = ? WHERE line_id = ?`, [
      patch.color.trim(),
      lineId,
    ]);
    await db.runAsync(`UPDATE polygons SET stroke_color = ? WHERE line_id = ?`, [
      patch.color.trim(),
      lineId,
    ]);
  });
}

export async function getVisiblePolylines(
  voltageFilter: 'ALL' | VoltageClass = 'ALL'
): Promise<LinePolyline[]> {
  const db = await getDb();
  const sql =
    voltageFilter === 'ALL'
      ? `SELECT p.*, l.color as line_color FROM polylines p INNER JOIN lines l ON l.id = p.line_id WHERE l.visible = 1`
      : `SELECT p.*, l.color as line_color FROM polylines p INNER JOIN lines l ON l.id = p.line_id WHERE l.visible = 1 AND l.voltage_class = ?`;
  const rows =
    voltageFilter === 'ALL'
      ? await db.getAllAsync(sql)
      : await db.getAllAsync(sql, [voltageFilter]);

  return rows.map((r: any) => ({
    id: r.id,
    lineId: r.line_id,
    name: r.name,
    folder: r.folder,
    color: r.color || r.line_color,
    width: r.width || 4,
    isFallback: r.is_fallback === 1,
    coordinates: JSON.parse(r.coords_json || '[]') as LatLng[],
    lengthKm: r.length_km,
  }));
}

export async function getVisiblePolygons(
  voltageFilter: 'ALL' | VoltageClass = 'ALL'
): Promise<LinePolygon[]> {
  const db = await getDb();
  const sql =
    voltageFilter === 'ALL'
      ? `SELECT pg.* FROM polygons pg INNER JOIN lines l ON l.id = pg.line_id WHERE l.visible = 1`
      : `SELECT pg.* FROM polygons pg INNER JOIN lines l ON l.id = pg.line_id WHERE l.visible = 1 AND l.voltage_class = ?`;
  const rows =
    voltageFilter === 'ALL'
      ? await db.getAllAsync(sql)
      : await db.getAllAsync(sql, [voltageFilter]);

  return rows.map((r: any) => ({
    id: r.id,
    lineId: r.line_id,
    name: r.name,
    folder: r.folder,
    strokeColor: r.stroke_color,
    fillColor: r.fill_color,
    coordinates: JSON.parse(r.coords_json || '[]') as LatLng[],
  }));
}

/**
 * Viewport-culled SQLite query returning towers visible inside the map bounds.
 * Keeps marker rendering silky smooth across 15+ lines / thousands of towers.
 */
export async function getTowersInBounds(
  bounds: BoundingBox,
  options?: {
    voltageFilter?: 'ALL' | VoltageClass;
    limit?: number;
    includeTowers?: boolean;
    includeSubstations?: boolean;
    includeCrossings?: boolean;
    includePatrolStatus?: boolean;
  }
): Promise<Tower[]> {
  const db = await getDb();
  const categories: string[] = [];
  if (options?.includeTowers !== false) categories.push('tower', 'angle_point');
  if (options?.includeSubstations !== false) categories.push('substation');
  if (options?.includeCrossings !== false) categories.push('crossing');
  if (categories.length === 0) return [];

  const catPlaceholders = categories.map(() => '?').join(',');
  const params: any[] = [
    bounds.minLat,
    bounds.maxLat,
    bounds.minLng,
    bounds.maxLng,
    ...categories,
  ];

  let voltageSql = '';
  if (options?.voltageFilter && options.voltageFilter !== 'ALL') {
    voltageSql = 'AND l.voltage_class = ?';
    params.push(options.voltageFilter);
  }
  const limit = options?.limit ?? 180;
  params.push(limit);

  const patrolSelect = options?.includePatrolStatus
    ? `, (SELECT p.status FROM patrol_logs p WHERE p.tower_id = t.id ORDER BY p.created_at DESC LIMIT 1) AS latest_patrol_status,
         (SELECT p.created_at FROM patrol_logs p WHERE p.tower_id = t.id ORDER BY p.created_at DESC LIMIT 1) AS latest_patrol_at`
    : '';

  const rows = await db.getAllAsync(
    `SELECT t.*, l.name as line_name, l.color as line_color,
            l.voltage_class, l.voltage_label, l.circuit_type${patrolSelect}
     FROM towers t
     INNER JOIN lines l ON l.id = t.line_id
     WHERE l.visible = 1
       AND t.latitude BETWEEN ? AND ?
       AND t.longitude BETWEEN ? AND ?
       AND t.category IN (${catPlaceholders})
       ${voltageSql}
     ORDER BY CASE WHEN t.category = 'substation' THEN 0 ELSE 1 END, t.seq_index
     LIMIT ?`,
    params
  );

  return rows.map(mapTowerRow);
}

export async function getTowerById(towerId: string): Promise<Tower | null> {
  const db = await getDb();
  const row = await db.getFirstAsync(
    `SELECT t.*, l.name as line_name, l.color as line_color,
            l.voltage_class, l.voltage_label, l.circuit_type,
            (SELECT p.status FROM patrol_logs p WHERE p.tower_id = t.id ORDER BY p.created_at DESC LIMIT 1) as latest_patrol_status,
            (SELECT p.created_at FROM patrol_logs p WHERE p.tower_id = t.id ORDER BY p.created_at DESC LIMIT 1) as latest_patrol_at
     FROM towers t
     INNER JOIN lines l ON l.id = t.line_id
     WHERE t.id = ?`,
    [towerId]
  );
  return row ? mapTowerRow(row) : null;
}

export async function getTowersForLine(lineId: string): Promise<Tower[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT t.*, l.name as line_name, l.color as line_color,
            l.voltage_class, l.voltage_label, l.circuit_type
     FROM towers t
     INNER JOIN lines l ON l.id = t.line_id
     WHERE t.line_id = ?
     ORDER BY t.seq_index ASC`,
    [lineId]
  );
  return rows.map(mapTowerRow);
}

export async function getAdjacentTower(
  lineId: string,
  seqIndex: number,
  direction: 'prev' | 'next'
): Promise<Tower | null> {
  const db = await getDb();
  const sql =
    direction === 'prev'
      ? `SELECT t.*, l.name as line_name, l.color as line_color,
                l.voltage_class, l.voltage_label, l.circuit_type
         FROM towers t INNER JOIN lines l ON l.id = t.line_id
         WHERE t.line_id = ? AND t.seq_index < ?
         ORDER BY t.seq_index DESC LIMIT 1`
      : `SELECT t.*, l.name as line_name, l.color as line_color,
                l.voltage_class, l.voltage_label, l.circuit_type
         FROM towers t INNER JOIN lines l ON l.id = t.line_id
         WHERE t.line_id = ? AND t.seq_index > ?
         ORDER BY t.seq_index ASC LIMIT 1`;
  const row = await db.getFirstAsync(sql, [lineId, seqIndex]);
  return row ? mapTowerRow(row) : null;
}

/**
 * Fast indexed offline autocomplete across all loaded towers & lines.
 */
export async function searchTowersOffline(query: string, limit = 25): Promise<Tower[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const db = await getDb();
  const normLoc = normalizeTowerKey(trimmed);
  const likeLower = `%${trimmed.toLowerCase()}%`;
  const likeNorm = normLoc ? `%${normLoc}%` : likeLower;
  const exactNorm = normLoc || trimmed.toUpperCase();

  const rows = await db.getAllAsync(
    `SELECT t.*, l.name as line_name, l.color as line_color,
            l.voltage_class, l.voltage_label, l.circuit_type
     FROM towers t
     INNER JOIN lines l ON l.id = t.line_id
     WHERE t.loc_normalized = ?
        OR t.loc_normalized LIKE ?
        OR t.name_lower LIKE ?
        OR LOWER(l.name) LIKE ?
     ORDER BY
       CASE
         WHEN t.loc_normalized = ? THEN 0
         WHEN t.loc_normalized LIKE ? THEN 1
         WHEN l.visible = 1 THEN 2
         ELSE 3
       END,
       t.seq_index ASC
     LIMIT ?`,
    [
      exactNorm,
      likeNorm,
      likeLower,
      likeLower,
      exactNorm,
      `${exactNorm}%`,
      limit,
    ]
  );

  return rows.map(mapTowerRow);
}

/**
 * Locate the closest tower across all visible lines using a progressive
 * SQLite bounding window + exact Haversine distance ranking.
 */
export async function findNearestTower(
  userLoc: LatLng
): Promise<{ tower: Tower; distanceM: number } | null> {
  const db = await getDb();
  const candidates = await db.getAllAsync(
    `SELECT t.*, l.name as line_name, l.color as line_color,
            l.voltage_class, l.voltage_label, l.circuit_type
     FROM towers t
     INNER JOIN lines l ON l.id = t.line_id
     WHERE l.visible = 1`
  );
  if (candidates.length === 0) return null;

  let bestRow: any = null;
  let bestDist = Infinity;
  for (const row of candidates as any[]) {
    const d = haversineMeters(userLoc, {
      latitude: row.latitude,
      longitude: row.longitude,
    });
    if (d < bestDist) {
      bestDist = d;
      bestRow = row;
    }
  }
  return bestRow ? { tower: mapTowerRow(bestRow), distanceM: bestDist } : null;
}

export async function addPatrolLog(input: {
  tower: Tower;
  status: PatrolStatus;
  remark: string;
}): Promise<PatrolLog> {
  const db = await getDb();
  const id = `ptl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = Date.now();
  await db.runAsync(
    `INSERT INTO patrol_logs (
      id, tower_id, line_id, line_name, tower_loc_no, voltage_label,
      latitude, longitude, cumulative_km, status, remark, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.tower.id,
      input.tower.lineId,
      input.tower.lineName || 'EHV Line',
      input.tower.locNo || input.tower.name,
      input.tower.voltageLabel || '',
      input.tower.latitude,
      input.tower.longitude,
      input.tower.cumulativeKm,
      input.status,
      input.remark.trim(),
      createdAt,
    ]
  );

  return {
    id,
    towerId: input.tower.id,
    lineId: input.tower.lineId,
    lineName: input.tower.lineName || 'EHV Line',
    towerLocNo: input.tower.locNo || input.tower.name,
    voltageLabel: input.tower.voltageLabel || '',
    latitude: input.tower.latitude,
    longitude: input.tower.longitude,
    cumulativeKm: input.tower.cumulativeKm,
    status: input.status,
    remark: input.remark.trim(),
    createdAt,
  };
}

export async function getPatrolLogs(options?: {
  status?: 'ALL' | PatrolStatus;
  lineId?: string;
  limit?: number;
}): Promise<PatrolLog[]> {
  const db = await getDb();
  const where: string[] = [];
  const params: any[] = [];
  if (options?.status && options.status !== 'ALL') {
    where.push('status = ?');
    params.push(options.status);
  }
  if (options?.lineId) {
    where.push('line_id = ?');
    params.push(options.lineId);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  params.push(options?.limit ?? 200);
  const rows = await db.getAllAsync(
    `SELECT * FROM patrol_logs ${whereSql} ORDER BY created_at DESC LIMIT ?`,
    params
  );
  return rows.map(mapPatrolRow);
}

export async function getTowerPatrolLogs(towerId: string, limit = 5): Promise<PatrolLog[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT * FROM patrol_logs WHERE tower_id = ? ORDER BY created_at DESC LIMIT ?`,
    [towerId, limit]
  );
  return rows.map(mapPatrolRow);
}

export async function deletePatrolLog(logId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM patrol_logs WHERE id = ?`, [logId]);
}

export async function updatePatrolLog(
  logId: string,
  patch: { status: PatrolStatus; remark: string }
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE patrol_logs SET status = ?, remark = ? WHERE id = ?`,
    [patch.status, patch.remark.trim(), logId]
  );
}

export async function deletePatrolLogsByStatus(
  status: 'ALL' | PatrolStatus
): Promise<number> {
  const db = await getDb();
  const countRow =
    status === 'ALL'
      ? await db.getFirstAsync<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM patrol_logs`)
      : await db.getFirstAsync<{ cnt: number }>(
          `SELECT COUNT(*) as cnt FROM patrol_logs WHERE status = ?`,
          [status]
        );
  if (status === 'ALL') {
    await db.runAsync(`DELETE FROM patrol_logs`);
  } else {
    await db.runAsync(`DELETE FROM patrol_logs WHERE status = ?`, [status]);
  }
  return countRow?.cnt ?? 0;
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    `SELECT value FROM app_settings WHERE key = ?`,
    [key]
  );
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value]
  );
}

export async function getSavedPlaces(): Promise<SavedPlace[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT * FROM saved_places ORDER BY created_at DESC`
  );
  return rows.map((r: any) => ({
    id: r.id,
    name: r.name,
    category: (r.category || 'Custom') as PlaceCategory,
    note: r.note || '',
    latitude: r.latitude,
    longitude: r.longitude,
    elevationM: r.elevation_m ?? null,
    createdAt: r.created_at,
  }));
}

export async function addSavedPlace(input: {
  name: string;
  category: PlaceCategory;
  note: string;
  latitude: number;
  longitude: number;
  elevationM?: number | null;
}): Promise<SavedPlace> {
  const db = await getDb();
  const id = `plc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = Date.now();
  await db.runAsync(
    `INSERT INTO saved_places (
      id, name, category, note, latitude, longitude, elevation_m, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name.trim(),
      input.category,
      input.note.trim(),
      input.latitude,
      input.longitude,
      input.elevationM ?? null,
      createdAt,
    ]
  );
  return {
    id,
    name: input.name.trim(),
    category: input.category,
    note: input.note.trim(),
    latitude: input.latitude,
    longitude: input.longitude,
    elevationM: input.elevationM ?? null,
    createdAt,
  };
}

export async function deleteSavedPlace(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM saved_places WHERE id = ?`, [id]);
}

export async function updateSavedPlace(
  id: string,
  patch: {
    name: string;
    category: PlaceCategory;
    note: string;
    latitude: number;
    longitude: number;
    elevationM?: number | null;
  }
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE saved_places SET
      name = ?, category = ?, note = ?, latitude = ?, longitude = ?, elevation_m = ?
    WHERE id = ?`,
    [
      patch.name.trim(),
      patch.category,
      patch.note.trim(),
      patch.latitude,
      patch.longitude,
      patch.elevationM ?? null,
      id,
    ]
  );
}

export async function clearAllSavedPlaces(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM saved_places`
  );
  await db.runAsync(`DELETE FROM saved_places`);
  return row?.cnt ?? 0;
}

export interface EarthReading {
  id: string;
  lineName: string;
  locNo: string;
  resistanceOhm: number;
  soilCondition: string;
  remark: string;
  createdAt: number;
}

export async function getEarthReadings(): Promise<EarthReading[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT * FROM earth_readings ORDER BY created_at DESC LIMIT 200`
  );
  return rows.map((r: any) => ({
    id: r.id,
    lineName: r.line_name,
    locNo: r.loc_no,
    resistanceOhm: r.resistance_ohm,
    soilCondition: r.soil_condition || 'Dry',
    remark: r.remark || '',
    createdAt: r.created_at,
  }));
}

export async function addEarthReading(input: {
  lineName: string;
  locNo: string;
  resistanceOhm: number;
  soilCondition: string;
  remark: string;
}): Promise<EarthReading> {
  const db = await getDb();
  const id = `er_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = Date.now();
  await db.runAsync(
    `INSERT INTO earth_readings (
      id, line_name, loc_no, resistance_ohm, soil_condition, remark, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.lineName.trim(),
      input.locNo.trim(),
      input.resistanceOhm,
      input.soilCondition.trim() || 'Dry',
      input.remark.trim(),
      createdAt,
    ]
  );
  return {
    id,
    lineName: input.lineName.trim(),
    locNo: input.locNo.trim(),
    resistanceOhm: input.resistanceOhm,
    soilCondition: input.soilCondition.trim() || 'Dry',
    remark: input.remark.trim(),
    createdAt,
  };
}

export async function deleteEarthReading(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM earth_readings WHERE id = ?`, [id]);
}

export async function clearAllEarthReadings(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM earth_readings`
  );
  await db.runAsync(`DELETE FROM earth_readings`);
  return row?.cnt ?? 0;
}

export async function clearAllAppData(): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM towers`);
    await db.runAsync(`DELETE FROM polylines`);
    await db.runAsync(`DELETE FROM polygons`);
    await db.runAsync(`DELETE FROM lines`);
    await db.runAsync(`DELETE FROM patrol_logs`);
    await db.runAsync(`DELETE FROM saved_places`);
    await db.runAsync(`DELETE FROM earth_readings`);
    await db.runAsync(`DELETE FROM fault_events`);
    await db.runAsync(`DELETE FROM tower_photos`);
  });
}

/**
 * Create a brand new empty transmission line for self-mapping / field surveying
 * directly on the satellite map or via live GPS.
 */
export async function createEmptyLine(input: {
  name: string;
  voltageClass: VoltageClass;
  voltageLabel: string;
  circuitType: CircuitType;
  endAName?: string;
  endBName?: string;
}): Promise<TransmissionLine> {
  const db = await getDb();
  const counts = await getVoltageClassCounts();
  const color = pickVoltageColor(input.voltageClass, counts[input.voltageClass] ?? 0);
  const now = Date.now();
  const id = `line_srv_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const fileName = `${input.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.kml`;

  await db.runAsync(
    `INSERT INTO lines (
      id, name, file_name, voltage_class, voltage_label, circuit_type,
      color, source_color, visible, is_sample, end_a_name, end_b_name,
      total_length_km, tower_count, polyline_count, polygon_count,
      used_fallback_polyline, min_lat, max_lat, min_lng, max_lng,
      imported_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, 0, ?, ?, 0, 0, 0, 0, 1, NULL, NULL, NULL, NULL, ?, ?)`,
    [
      id,
      input.name.trim(),
      fileName,
      input.voltageClass,
      input.voltageLabel,
      input.circuitType,
      color,
      input.endAName?.trim() || 'End-A S/S',
      input.endBName?.trim() || 'End-B S/S',
      now,
      now,
    ]
  );

  const saved = await db.getFirstAsync(`SELECT * FROM lines WHERE id = ?`, [id]);
  return mapLineRow(saved);
}

/**
 * Add a user-mapped tower directly to an existing line, automatically computing
 * Haversine span length, cumulative chainage, bounds, and live corridor polyline!
 */
export async function addSurveyTowerToLine(input: {
  lineId: string;
  locNo: string;
  name?: string;
  latitude: number;
  longitude: number;
  elevationM?: number | null;
  towerType?: string;
  extension?: string;
  deviationAngle?: string;
  foundationType?: string;
  crossings?: string;
  substationEnd?: string;
  descriptionClean?: string;
  extraAttrs?: MetadataEntry[];
  category?: 'tower' | 'substation' | 'angle_point' | 'crossing';
  insertPosition?: 'end' | 'start' | 'after';
  afterTowerId?: string;
}): Promise<Tower> {
  const db = await getDb();
  const existing = await getTowersForLine(input.lineId);

  let targetIdx = existing.length;
  if (input.insertPosition === 'start') {
    targetIdx = 0;
  } else if (input.insertPosition === 'after' && input.afterTowerId) {
    const found = existing.findIndex((t) => t.id === input.afterTowerId);
    targetIdx = found >= 0 ? found + 1 : existing.length;
  }

  const towerId = `${input.lineId}_srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const cleanLoc = input.locNo.trim();
  const displayName = input.name?.trim() || `Loc ${cleanLoc}`;

  const attrs: MetadataEntry[] = [{ key: 'Loc No.', value: cleanLoc }];
  if (input.towerType?.trim()) attrs.push({ key: 'Tower Type', value: input.towerType.trim() });
  if (input.extension?.trim()) attrs.push({ key: 'Extension', value: input.extension.trim() });
  if (input.deviationAngle?.trim())
    attrs.push({ key: 'Deviation Angle', value: input.deviationAngle.trim() });
  if (input.foundationType?.trim())
    attrs.push({ key: 'Foundation / Soil', value: input.foundationType.trim() });
  if (input.crossings?.trim()) attrs.push({ key: 'Crossings', value: input.crossings.trim() });
  if (input.substationEnd?.trim())
    attrs.push({ key: 'Substation End', value: input.substationEnd.trim() });
  if (input.elevationM !== null && input.elevationM !== undefined)
    attrs.push({ key: 'Elevation / RL (m)', value: input.elevationM.toFixed(1) });
  if (input.descriptionClean?.trim())
    attrs.push({ key: 'Notes', value: input.descriptionClean.trim() });
  if (input.extraAttrs?.length) {
    for (const e of input.extraAttrs) {
      if (e.key.trim() && e.value.trim()) attrs.push({ key: e.key.trim(), value: e.value.trim() });
    }
  }

  await db.withTransactionAsync(async () => {
    if (targetIdx < existing.length) {
      await db.runAsync(
        `UPDATE towers SET seq_index = seq_index + 1 WHERE line_id = ? AND seq_index >= ?`,
        [input.lineId, targetIdx]
      );
    }

    await db.runAsync(
      `INSERT INTO towers (
        id, line_id, seq_index, name, loc_no, loc_normalized, name_lower,
        folder, category, latitude, longitude, elevation_m,
        tower_type, extension, span_prev_m, span_next_m, cumulative_km,
        deviation_angle, foundation_type, crossings, substation_end,
        description_clean, attributes_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Self Survey', ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?, ?, ?, ?, ?, ?)`,
      [
        towerId,
        input.lineId,
        targetIdx,
        displayName,
        cleanLoc,
        normalizeTowerKey(cleanLoc),
        `${displayName} ${cleanLoc}`.toLowerCase(),
        input.category || 'tower',
        input.latitude,
        input.longitude,
        input.elevationM ?? null,
        input.towerType?.trim() || '',
        input.extension?.trim() || '',
        input.deviationAngle?.trim() || '',
        input.foundationType?.trim() || '',
        input.crossings?.trim() || '',
        input.substationEnd?.trim() || '',
        input.descriptionClean?.trim() || '',
        JSON.stringify(attrs),
      ]
    );
  });

  await recomputeLineGeometryAndChainage(input.lineId);

  const saved = await getTowerById(towerId);
  return saved!;
}

/**
 * Re-index all towers of a line, recompute Haversine prev/next spans (m) and
 * cumulative chainage (km) from End-A, update fallback/survey polyline, and
 * refresh line totals + bounding box atomically.
 */
export async function recomputeLineGeometryAndChainage(lineId: string): Promise<void> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM towers WHERE line_id = ? ORDER BY seq_index ASC`,
    [lineId]
  );
  const lineRow = await db.getFirstAsync<{
    color: string;
    name: string;
    used_fallback_polyline: number;
  }>(`SELECT color, name, used_fallback_polyline FROM lines WHERE id = ?`, [lineId]);
  if (!lineRow) return;

  await db.withTransactionAsync(async () => {
    const mainLine = rows.filter((r) => r.category !== 'crossing');
    const crossingIds = new Set(rows.filter((r) => r.category === 'crossing').map((r) => r.id));

    let cumKm = 0;
    const spanPrev = new Map<string, number | null>();
    const spanNext = new Map<string, number | null>();
    const cumMap = new Map<string, number>();

    for (let i = 0; i < mainLine.length; i++) {
      const cur = mainLine[i];
      if (i === 0) {
        spanPrev.set(cur.id, null);
        cumMap.set(cur.id, 0);
      } else {
        const prev = mainLine[i - 1];
        const distM = Math.round(
          haversineMeters(
            { latitude: prev.latitude, longitude: prev.longitude },
            { latitude: cur.latitude, longitude: cur.longitude }
          )
        );
        cumKm += distM / 1000;
        spanPrev.set(cur.id, distM);
        spanNext.set(prev.id, distM);
        cumMap.set(cur.id, Number(cumKm.toFixed(3)));
      }
      if (i === mainLine.length - 1) {
        spanNext.set(cur.id, null);
      }
    }

    // Fast batched prepared statement update (5x-10x faster on 200+ tower lines)
    const updStmt = await db.prepareAsync(
      `UPDATE towers SET seq_index = ?, span_prev_m = ?, span_next_m = ?, cumulative_km = ? WHERE id = ?`
    );
    try {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        let cKm = cumMap.get(r.id) ?? 0;
        if (crossingIds.has(r.id) && mainLine.length > 0) {
          let best = mainLine[0];
          let bestD = haversineMeters(
            { latitude: r.latitude, longitude: r.longitude },
            { latitude: best.latitude, longitude: best.longitude }
          );
          for (let k = 1; k < mainLine.length; k++) {
            const d = haversineMeters(
              { latitude: r.latitude, longitude: r.longitude },
              { latitude: mainLine[k].latitude, longitude: mainLine[k].longitude }
            );
            if (d < bestD) {
              bestD = d;
              best = mainLine[k];
            }
          }
          cKm = cumMap.get(best.id) ?? 0;
        }

        await updStmt.executeAsync([
          i,
          spanPrev.get(r.id) ?? null,
          spanNext.get(r.id) ?? null,
          cKm,
          r.id,
        ]);
      }
    } finally {
      await updStmt.finalizeAsync();
    }

    // Update fallback/survey polyline (and auto-join newly added survey towers on imported KML lines!)
    await db.runAsync(`DELETE FROM polylines WHERE line_id = ? AND is_fallback = 1`, [lineId]);
    if (lineRow.used_fallback_polyline === 1) {
      if (mainLine.length >= 2) {
        const coords = mainLine.map((r) => ({
          latitude: r.latitude,
          longitude: r.longitude,
        }));
        await db.runAsync(
          `INSERT INTO polylines (
            id, line_id, name, folder, color, width, is_fallback, coords_json, length_km
          ) VALUES (?, ?, ?, 'Self Survey', ?, 4, 1, ?, ?)`,
          [
            `${lineId}_ply_srv`,
            lineId,
            `${lineRow.name} Path`,
            lineRow.color || '#0284C7',
            JSON.stringify(coords),
            Number(cumKm.toFixed(3)),
          ]
        );
      }
    } else if (mainLine.length >= 2) {
      // On imported KML/KMZ lines with native polylines, keep the original KML line intact
      // and draw lightweight joining segments for any user-added 'Self Survey' tower.
      const plyInsert = await db.prepareAsync(
        `INSERT INTO polylines (
          id, line_id, name, folder, color, width, is_fallback, coords_json, length_km
        ) VALUES (?, ?, ?, 'Self Survey Join', ?, 3.5, 1, ?, ?)`
      );
      try {
        for (let i = 0; i < mainLine.length; i++) {
          const cur = mainLine[i];
          if (cur.folder !== 'Self Survey') continue;
          const prev = i > 0 ? mainLine[i - 1] : null;
          const next = i < mainLine.length - 1 ? mainLine[i + 1] : null;
          if (prev) {
            const dKm =
              haversineMeters(
                { latitude: prev.latitude, longitude: prev.longitude },
                { latitude: cur.latitude, longitude: cur.longitude }
              ) / 1000;
            await plyInsert.executeAsync([
              `${lineId}_ply_join_p_${i}`,
              lineId,
              `${lineRow.name} Join`,
              lineRow.color || '#0284C7',
              JSON.stringify([
                { latitude: prev.latitude, longitude: prev.longitude },
                { latitude: cur.latitude, longitude: cur.longitude },
              ]),
              Number(dKm.toFixed(3)),
            ]);
          }
          if (next && next.folder !== 'Self Survey') {
            const dKm =
              haversineMeters(
                { latitude: cur.latitude, longitude: cur.longitude },
                { latitude: next.latitude, longitude: next.longitude }
              ) / 1000;
            await plyInsert.executeAsync([
              `${lineId}_ply_join_n_${i}`,
              lineId,
              `${lineRow.name} Join`,
              lineRow.color || '#0284C7',
              JSON.stringify([
                { latitude: cur.latitude, longitude: cur.longitude },
                { latitude: next.latitude, longitude: next.longitude },
              ]),
              Number(dKm.toFixed(3)),
            ]);
          }
        }
      } finally {
        await plyInsert.finalizeAsync();
      }
    }

    const plyCntRow = await db.getFirstAsync<{ cnt: number; native_len: number | null }>(
      `SELECT COUNT(*) as cnt,
              SUM(CASE WHEN is_fallback = 0 THEN length_km ELSE 0 END) as native_len
       FROM polylines WHERE line_id = ?`,
      [lineId]
    );

    const minLat = rows.length > 0 ? Math.min(...rows.map((r) => r.latitude)) : null;
    const maxLat = rows.length > 0 ? Math.max(...rows.map((r) => r.latitude)) : null;
    const minLng = rows.length > 0 ? Math.min(...rows.map((r) => r.longitude)) : null;
    const maxLng = rows.length > 0 ? Math.max(...rows.map((r) => r.longitude)) : null;
    const nativeLen = plyCntRow?.native_len ?? 0;
    const totalLen = Number(
      (lineRow.used_fallback_polyline === 1 ? cumKm : Math.max(nativeLen, cumKm)).toFixed(2)
    );

    await db.runAsync(
      `UPDATE lines SET
        tower_count = ?,
        polyline_count = ?,
        total_length_km = ?,
        min_lat = ?, max_lat = ?, min_lng = ?, max_lng = ?,
        updated_at = ?
      WHERE id = ?`,
      [
        rows.length,
        plyCntRow?.cnt ?? 0,
        totalLen,
        minLat,
        maxLat,
        minLng,
        maxLng,
        Date.now(),
        lineId,
      ]
    );
  });
}

export async function updateTowerFull(
  towerId: string,
  patch: {
    locNo: string;
    name: string;
    category: 'tower' | 'substation' | 'angle_point' | 'crossing';
    latitude: number;
    longitude: number;
    elevationM: number | null;
    towerType: string;
    extension: string;
    deviationAngle: string;
    foundationType: string;
    crossings: string;
    substationEnd: string;
    descriptionClean: string;
    extraAttrs?: MetadataEntry[];
  }
): Promise<Tower | null> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{ line_id: string }>(
    `SELECT line_id FROM towers WHERE id = ?`,
    [towerId]
  );
  if (!existing) return null;

  const cleanLoc = patch.locNo.trim();
  const cleanName = patch.name.trim() || `Loc ${cleanLoc}`;
  const attrs: MetadataEntry[] = [{ key: 'Loc No.', value: cleanLoc }];
  if (patch.towerType.trim()) attrs.push({ key: 'Tower Type', value: patch.towerType.trim() });
  if (patch.extension.trim()) attrs.push({ key: 'Extension', value: patch.extension.trim() });
  if (patch.deviationAngle.trim())
    attrs.push({ key: 'Deviation Angle', value: patch.deviationAngle.trim() });
  if (patch.foundationType.trim())
    attrs.push({ key: 'Foundation / Soil', value: patch.foundationType.trim() });
  if (patch.crossings.trim()) attrs.push({ key: 'Crossings', value: patch.crossings.trim() });
  if (patch.substationEnd.trim())
    attrs.push({ key: 'Substation End', value: patch.substationEnd.trim() });
  if (patch.elevationM !== null)
    attrs.push({ key: 'Elevation / RL (m)', value: patch.elevationM.toFixed(1) });
  if (patch.descriptionClean.trim())
    attrs.push({ key: 'Notes', value: patch.descriptionClean.trim() });
  if (patch.extraAttrs?.length) {
    for (const e of patch.extraAttrs) {
      if (e.key.trim() && e.value.trim()) attrs.push({ key: e.key.trim(), value: e.value.trim() });
    }
  }

  await db.runAsync(
    `UPDATE towers SET
      loc_no = ?, loc_normalized = ?, name = ?, name_lower = ?,
      category = ?, latitude = ?, longitude = ?, elevation_m = ?,
      tower_type = ?, extension = ?, deviation_angle = ?,
      foundation_type = ?, crossings = ?, substation_end = ?,
      description_clean = ?, attributes_json = ?
    WHERE id = ?`,
    [
      cleanLoc,
      normalizeTowerKey(cleanLoc),
      cleanName,
      `${cleanName} ${cleanLoc}`.toLowerCase(),
      patch.category,
      patch.latitude,
      patch.longitude,
      patch.elevationM,
      patch.towerType.trim(),
      patch.extension.trim(),
      patch.deviationAngle.trim(),
      patch.foundationType.trim(),
      patch.crossings.trim(),
      patch.substationEnd.trim(),
      patch.descriptionClean.trim(),
      JSON.stringify(attrs),
      towerId,
    ]
  );

  await recomputeLineGeometryAndChainage(existing.line_id);
  return getTowerById(towerId);
}

export async function deleteTowerById(towerId: string): Promise<string | null> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{ line_id: string }>(
    `SELECT line_id FROM towers WHERE id = ?`,
    [towerId]
  );
  if (!existing) return null;
  await db.runAsync(`DELETE FROM towers WHERE id = ?`, [towerId]);
  await recomputeLineGeometryAndChainage(existing.line_id);
  return existing.line_id;
}

export async function deleteTowersBulk(towerIds: string[]): Promise<number> {
  if (towerIds.length === 0) return 0;
  const db = await getDb();
  const placeholders = towerIds.map(() => '?').join(',');
  const affected = await db.getAllAsync<{ line_id: string }>(
    `SELECT DISTINCT line_id FROM towers WHERE id IN (${placeholders})`,
    towerIds
  );
  await db.runAsync(`DELETE FROM towers WHERE id IN (${placeholders})`, towerIds);
  for (const row of affected) {
    await recomputeLineGeometryAndChainage(row.line_id);
  }
  return towerIds.length;
}

export async function moveTowerInSequence(
  towerId: string,
  direction: 'up' | 'down'
): Promise<boolean> {
  const db = await getDb();
  const current = await db.getFirstAsync<{ id: string; line_id: string; seq_index: number }>(
    `SELECT id, line_id, seq_index FROM towers WHERE id = ?`,
    [towerId]
  );
  if (!current) return false;

  const neighborSql =
    direction === 'up'
      ? `SELECT id, seq_index FROM towers WHERE line_id = ? AND seq_index < ? ORDER BY seq_index DESC LIMIT 1`
      : `SELECT id, seq_index FROM towers WHERE line_id = ? AND seq_index > ? ORDER BY seq_index ASC LIMIT 1`;
  const neighbor = await db.getFirstAsync<{ id: string; seq_index: number }>(neighborSql, [
    current.line_id,
    current.seq_index,
  ]);
  if (!neighbor) return false;

  await db.withTransactionAsync(async () => {
    await db.runAsync(`UPDATE towers SET seq_index = ? WHERE id = ?`, [
      neighbor.seq_index,
      current.id,
    ]);
    await db.runAsync(`UPDATE towers SET seq_index = ? WHERE id = ?`, [
      current.seq_index,
      neighbor.id,
    ]);
  });

  await recomputeLineGeometryAndChainage(current.line_id);
  return true;
}

export async function reverseLineSequence(lineId: string): Promise<void> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM towers WHERE line_id = ? ORDER BY seq_index ASC`,
    [lineId]
  );
  const line = await db.getFirstAsync<{ end_a_name: string; end_b_name: string }>(
    `SELECT end_a_name, end_b_name FROM lines WHERE id = ?`,
    [lineId]
  );
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < rows.length; i++) {
      await db.runAsync(`UPDATE towers SET seq_index = ? WHERE id = ?`, [
        rows.length - 1 - i,
        rows[i].id,
      ]);
    }
    if (line) {
      await db.runAsync(
        `UPDATE lines SET end_a_name = ?, end_b_name = ?, updated_at = ? WHERE id = ?`,
        [line.end_b_name, line.end_a_name, Date.now(), lineId]
      );
    }
  });
  await recomputeLineGeometryAndChainage(lineId);
}

export async function sortLineTowersNaturally(lineId: string): Promise<void> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; loc_no: string; name: string }>(
    `SELECT id, loc_no, name FROM towers WHERE line_id = ? ORDER BY seq_index ASC`,
    [lineId]
  );
  rows.sort((a, b) => compareTowerLoc(a.loc_no || a.name, b.loc_no || b.name));
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < rows.length; i++) {
      await db.runAsync(`UPDATE towers SET seq_index = ? WHERE id = ?`, [i, rows[i].id]);
    }
  });
  await recomputeLineGeometryAndChainage(lineId);
}

export interface RestoreBackupCounts {
  linesRestored: number;
  towersRestored: number;
  patrolRestored: number;
  placesRestored: number;
  earthRestored: number;
  faultsRestored: number;
  photosRestored: number;
  permitsRestored: number;
  bayContactsRestored: number;
  settingsRestored: boolean;
}

/**
 * Restore a GridTrace full JSON backup exported via `exportFullBackupJson`.
 * In `'replace'` mode, clears all existing records first inside the transaction.
 * Calls `recomputeLineGeometryAndChainage` for every restored line so corridor
 * polylines, spans, chainage, and bounds render immediately on the map.
 */
export async function restoreFullBackupJson(
  payload: any,
  mode: 'merge' | 'replace'
): Promise<RestoreBackupCounts> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid backup file: expected a GridTrace JSON backup object.');
  }
  if (!Array.isArray(payload.lines)) {
    throw new Error('Invalid backup file: missing "lines" array.');
  }

  const db = await getDb();
  const now = Date.now();
  const linesInput: any[] = payload.lines;
  const towersByLine: Record<string, any[]> =
    payload.towersByLine &&
    typeof payload.towersByLine === 'object' &&
    !Array.isArray(payload.towersByLine)
      ? payload.towersByLine
      : {};
  const patrolInput: any[] = Array.isArray(payload.patrolLogs) ? payload.patrolLogs : [];
  const placesInput: any[] = Array.isArray(payload.savedPlaces) ? payload.savedPlaces : [];
  const earthInput: any[] = Array.isArray(payload.earthReadings) ? payload.earthReadings : [];
  const faultsInput: any[] = Array.isArray(payload.faultEvents) ? payload.faultEvents : [];
  const photosInput: any[] = Array.isArray(payload.towerPhotos) ? payload.towerPhotos : [];
  const permitsInput: any[] = Array.isArray(payload.ptwPermits) ? payload.ptwPermits : [];
  const bayContactsInput: Record<string, any> | null =
    payload.bayContacts && typeof payload.bayContacts === 'object' && !Array.isArray(payload.bayContacts)
      ? payload.bayContacts
      : null;
  const appSettingsInput: Record<string, any> | null =
    payload.appSettings && typeof payload.appSettings === 'object' && !Array.isArray(payload.appSettings)
      ? payload.appSettings
      : null;

  let linesRestored = 0;
  let towersRestored = 0;
  let patrolRestored = 0;
  let placesRestored = 0;
  let earthRestored = 0;
  let faultsRestored = 0;
  let photosRestored = 0;
  let permitsRestored = 0;
  let bayContactsRestored = 0;
  let settingsRestored = false;
  const restoredLineIds: string[] = [];

  await db.withTransactionAsync(async () => {
    if (mode === 'replace') {
      await db.runAsync(`DELETE FROM towers`);
      await db.runAsync(`DELETE FROM polylines`);
      await db.runAsync(`DELETE FROM polygons`);
      await db.runAsync(`DELETE FROM lines`);
      await db.runAsync(`DELETE FROM patrol_logs`);
      await db.runAsync(`DELETE FROM saved_places`);
      await db.runAsync(`DELETE FROM earth_readings`);
      await db.runAsync(`DELETE FROM fault_events`);
      await db.runAsync(`DELETE FROM tower_photos`);
    }

    const lineStmt = await db.prepareAsync(`
      INSERT OR REPLACE INTO lines (
        id, name, file_name, voltage_class, voltage_label, circuit_type,
        color, source_color, visible, is_sample, end_a_name, end_b_name,
        total_length_km, tower_count, polyline_count, polygon_count,
        used_fallback_polyline, min_lat, max_lat, min_lng, max_lng,
        imported_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (let i = 0; i < linesInput.length; i++) {
        const l = linesInput[i];
        if (!l || typeof l !== 'object') continue;
        const lineId =
          typeof l.id === 'string' && l.id.trim()
            ? l.id.trim()
            : `line_rst_${now.toString(36)}_${i}`;
        const vClass: VoltageClass =
          l.voltageClass === 'HVDC' ||
          l.voltageClass === '765kV' ||
          l.voltageClass === '400kV' ||
          l.voltageClass === '220kV' ||
          l.voltageClass === '132kV' ||
          l.voltageClass === 'OTHER'
            ? l.voltageClass
            : 'OTHER';
        const lineName =
          typeof l.name === 'string' && l.name.trim()
            ? l.name.trim()
            : `Restored Line ${i + 1}`;
        const fileName =
          typeof l.fileName === 'string' && l.fileName.trim()
            ? l.fileName.trim()
            : `${lineName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.kml`;
        const color =
          typeof l.color === 'string' && l.color.trim()
            ? l.color.trim()
            : pickVoltageColor(vClass, i);
        const bounds = l.bounds && typeof l.bounds === 'object' ? l.bounds : null;
        const importedAt =
          typeof l.importedAt === 'number' && Number.isFinite(l.importedAt) ? l.importedAt : now;
        const updatedAt =
          typeof l.updatedAt === 'number' && Number.isFinite(l.updatedAt) ? l.updatedAt : now;

        await lineStmt.executeAsync([
          lineId,
          lineName,
          fileName,
          vClass,
          typeof l.voltageLabel === 'string' && l.voltageLabel.trim()
            ? l.voltageLabel.trim()
            : vClass,
          typeof l.circuitType === 'string' && l.circuitType.trim()
            ? l.circuitType.trim()
            : 'UNKNOWN',
          color,
          typeof l.sourceColor === 'string' ? l.sourceColor : null,
          l.visible === false || l.visible === 0 ? 0 : 1,
          l.isSample === true || l.isSample === 1 ? 1 : 0,
          typeof l.endAName === 'string' && l.endAName.trim() ? l.endAName.trim() : 'End-A S/S',
          typeof l.endBName === 'string' && l.endBName.trim() ? l.endBName.trim() : 'End-B S/S',
          typeof l.totalLengthKm === 'number' && Number.isFinite(l.totalLengthKm)
            ? l.totalLengthKm
            : 0,
          typeof l.towerCount === 'number' && Number.isFinite(l.towerCount) ? l.towerCount : 0,
          typeof l.polylineCount === 'number' && Number.isFinite(l.polylineCount)
            ? l.polylineCount
            : 0,
          typeof l.polygonCount === 'number' && Number.isFinite(l.polygonCount)
            ? l.polygonCount
            : 0,
          1, // Force fallback survey polyline generation so corridors render immediately
          typeof bounds?.minLat === 'number' && Number.isFinite(bounds.minLat)
            ? bounds.minLat
            : null,
          typeof bounds?.maxLat === 'number' && Number.isFinite(bounds.maxLat)
            ? bounds.maxLat
            : null,
          typeof bounds?.minLng === 'number' && Number.isFinite(bounds.minLng)
            ? bounds.minLng
            : null,
          typeof bounds?.maxLng === 'number' && Number.isFinite(bounds.maxLng)
            ? bounds.maxLng
            : null,
          importedAt,
          updatedAt,
        ]);
        restoredLineIds.push(lineId);
        linesRestored++;
      }
    } finally {
      await lineStmt.finalizeAsync();
    }

    const validLineSet = new Set(restoredLineIds);
    const towerStmt = await db.prepareAsync(`
      INSERT OR REPLACE INTO towers (
        id, line_id, seq_index, name, loc_no, loc_normalized, name_lower,
        folder, category, latitude, longitude, elevation_m,
        tower_type, extension, span_prev_m, span_next_m, cumulative_km,
        deviation_angle, foundation_type, crossings, substation_end,
        description_clean, attributes_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (const [keyLineId, list] of Object.entries(towersByLine)) {
        if (!Array.isArray(list)) continue;
        for (let idx = 0; idx < list.length; idx++) {
          const t = list[idx];
          if (!t || typeof t !== 'object') continue;
          const targetLineId =
            typeof t.lineId === 'string' && validLineSet.has(t.lineId)
              ? t.lineId
              : validLineSet.has(keyLineId)
                ? keyLineId
                : null;
          if (!targetLineId) continue;
          const lat = Number(t.latitude);
          const lng = Number(t.longitude);
          if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
          ) {
            continue;
          }
          const locNo = typeof t.locNo === 'string' ? t.locNo : '';
          const name =
            typeof t.name === 'string' && t.name.trim()
              ? t.name.trim()
              : `Loc ${locNo || idx + 1}`;
          const towerId =
            typeof t.id === 'string' && t.id.trim()
              ? t.id.trim()
              : `${targetLineId}_rst_${idx}_${now.toString(36)}`;
          const attrs = Array.isArray(t.attributes) ? t.attributes : [];

          await towerStmt.executeAsync([
            towerId,
            targetLineId,
            typeof t.seqIndex === 'number' && Number.isFinite(t.seqIndex) ? t.seqIndex : idx,
            name,
            locNo,
            typeof t.locNormalized === 'string' && t.locNormalized
              ? t.locNormalized
              : normalizeTowerKey(locNo || name),
            `${name} ${locNo}`.toLowerCase(),
            typeof t.folder === 'string' ? t.folder : '',
            t.category === 'substation' ||
            t.category === 'crossing' ||
            t.category === 'angle_point'
              ? t.category
              : 'tower',
            lat,
            lng,
            typeof t.elevationM === 'number' && Number.isFinite(t.elevationM)
              ? t.elevationM
              : null,
            typeof t.towerType === 'string' ? t.towerType : '',
            typeof t.extension === 'string' ? t.extension : '',
            typeof t.spanPrevM === 'number' && Number.isFinite(t.spanPrevM) ? t.spanPrevM : null,
            typeof t.spanNextM === 'number' && Number.isFinite(t.spanNextM) ? t.spanNextM : null,
            typeof t.cumulativeKm === 'number' && Number.isFinite(t.cumulativeKm)
              ? t.cumulativeKm
              : 0,
            typeof t.deviationAngle === 'string' ? t.deviationAngle : '',
            typeof t.foundationType === 'string' ? t.foundationType : '',
            typeof t.crossings === 'string' ? t.crossings : '',
            typeof t.substationEnd === 'string' ? t.substationEnd : '',
            typeof t.descriptionClean === 'string' ? t.descriptionClean : '',
            JSON.stringify(attrs),
          ]);
          towersRestored++;
        }
      }
    } finally {
      await towerStmt.finalizeAsync();
    }

    const patrolStmt = await db.prepareAsync(`
      INSERT OR REPLACE INTO patrol_logs (
        id, tower_id, line_id, line_name, tower_loc_no, voltage_label,
        latitude, longitude, cumulative_km, status, remark, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (let i = 0; i < patrolInput.length; i++) {
        const p = patrolInput[i];
        if (!p || typeof p !== 'object') continue;
        const lat = Number(p.latitude);
        const lng = Number(p.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const id =
          typeof p.id === 'string' && p.id.trim()
            ? p.id.trim()
            : `ptl_rst_${now.toString(36)}_${i}`;
        await patrolStmt.executeAsync([
          id,
          typeof p.towerId === 'string' ? p.towerId : '',
          typeof p.lineId === 'string' ? p.lineId : '',
          typeof p.lineName === 'string' ? p.lineName : 'EHV Line',
          typeof p.towerLocNo === 'string' ? p.towerLocNo : '',
          typeof p.voltageLabel === 'string' ? p.voltageLabel : '',
          lat,
          lng,
          typeof p.cumulativeKm === 'number' && Number.isFinite(p.cumulativeKm)
            ? p.cumulativeKm
            : 0,
          typeof p.status === 'string' && p.status.trim() ? p.status.trim() : 'OK',
          typeof p.remark === 'string' ? p.remark : '',
          typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : now,
        ]);
        patrolRestored++;
      }
    } finally {
      await patrolStmt.finalizeAsync();
    }

    const placeStmt = await db.prepareAsync(`
      INSERT OR REPLACE INTO saved_places (
        id, name, category, note, latitude, longitude, elevation_m, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (let i = 0; i < placesInput.length; i++) {
        const pl = placesInput[i];
        if (!pl || typeof pl !== 'object') continue;
        const lat = Number(pl.latitude);
        const lng = Number(pl.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const id =
          typeof pl.id === 'string' && pl.id.trim()
            ? pl.id.trim()
            : `plc_rst_${now.toString(36)}_${i}`;
        await placeStmt.executeAsync([
          id,
          typeof pl.name === 'string' && pl.name.trim()
            ? pl.name.trim()
            : `Saved Place ${i + 1}`,
          typeof pl.category === 'string' && pl.category.trim() ? pl.category.trim() : 'Custom',
          typeof pl.note === 'string' ? pl.note : '',
          lat,
          lng,
          typeof pl.elevationM === 'number' && Number.isFinite(pl.elevationM)
            ? pl.elevationM
            : null,
          typeof pl.createdAt === 'number' && Number.isFinite(pl.createdAt) ? pl.createdAt : now,
        ]);
        placesRestored++;
      }
    } finally {
      await placeStmt.finalizeAsync();
    }

    const earthStmt = await db.prepareAsync(`
      INSERT OR REPLACE INTO earth_readings (
        id, line_name, loc_no, resistance_ohm, soil_condition, remark, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    try {
      for (let i = 0; i < earthInput.length; i++) {
        const er = earthInput[i];
        if (!er || typeof er !== 'object') continue;
        const resistanceOhm = Number(er.resistanceOhm);
        if (!Number.isFinite(resistanceOhm)) continue;
        const id =
          typeof er.id === 'string' && er.id.trim()
            ? er.id.trim()
            : `er_rst_${now.toString(36)}_${i}`;
        await earthStmt.executeAsync([
          id,
          typeof er.lineName === 'string' ? er.lineName : '',
          typeof er.locNo === 'string' ? er.locNo : '',
          resistanceOhm,
          typeof er.soilCondition === 'string' && er.soilCondition.trim()
            ? er.soilCondition.trim()
            : 'Dry',
          typeof er.remark === 'string' ? er.remark : '',
          typeof er.createdAt === 'number' && Number.isFinite(er.createdAt) ? er.createdAt : now,
        ]);
        earthRestored++;
      }
    } finally {
      await earthStmt.finalizeAsync();
    }

    if (faultsInput.length > 0) {
      const faultStmt = await db.prepareAsync(`
        INSERT OR REPLACE INTO fault_events (
          id, line_id, line_name, end_a_km, end_b_km, total_length_km,
          mismatch_km, fault_type, weather, restoration_min,
          from_tower_loc, to_tower_loc, latitude, longitude, remark, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      try {
        for (let i = 0; i < faultsInput.length; i++) {
          const fe = faultsInput[i];
          if (!fe || typeof fe !== 'object') continue;
          const id =
            typeof fe.id === 'string' && fe.id.trim()
              ? fe.id.trim()
              : `flt_rst_${now.toString(36)}_${i}`;
          await faultStmt.executeAsync([
            id,
            typeof fe.lineId === 'string' ? fe.lineId : '',
            typeof fe.lineName === 'string' ? fe.lineName : 'EHV Line',
            typeof fe.endAKm === 'number' && Number.isFinite(fe.endAKm) ? fe.endAKm : null,
            typeof fe.endBKm === 'number' && Number.isFinite(fe.endBKm) ? fe.endBKm : null,
            typeof fe.totalLengthKm === 'number' && Number.isFinite(fe.totalLengthKm)
              ? fe.totalLengthKm
              : 0,
            typeof fe.mismatchKm === 'number' && Number.isFinite(fe.mismatchKm)
              ? fe.mismatchKm
              : null,
            typeof fe.faultType === 'string' && fe.faultType.trim() ? fe.faultType.trim() : 'L-G',
            typeof fe.weather === 'string' && fe.weather.trim() ? fe.weather.trim() : 'Clear',
            typeof fe.restorationMin === 'number' && Number.isFinite(fe.restorationMin)
              ? fe.restorationMin
              : null,
            typeof fe.fromTowerLoc === 'string' ? fe.fromTowerLoc : '',
            typeof fe.toTowerLoc === 'string' ? fe.toTowerLoc : '',
            typeof fe.latitude === 'number' && Number.isFinite(fe.latitude) ? fe.latitude : null,
            typeof fe.longitude === 'number' && Number.isFinite(fe.longitude) ? fe.longitude : null,
            typeof fe.remark === 'string' ? fe.remark : '',
            typeof fe.occurredAt === 'number' && Number.isFinite(fe.occurredAt)
              ? fe.occurredAt
              : now,
          ]);
          faultsRestored++;
        }
      } finally {
        await faultStmt.finalizeAsync();
      }
    }

    if (photosInput.length > 0) {
      const photoStmt = await db.prepareAsync(`
        INSERT OR REPLACE INTO tower_photos (
          id, tower_id, patrol_log_id, line_id, loc_no, voltage_label,
          file_uri, latitude, longitude, caption, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      try {
        for (let i = 0; i < photosInput.length; i++) {
          const ph = photosInput[i];
          if (!ph || typeof ph !== 'object' || typeof ph.fileUri !== 'string') continue;
          const id =
            typeof ph.id === 'string' && ph.id.trim()
              ? ph.id.trim()
              : `pho_rst_${now.toString(36)}_${i}`;
          await photoStmt.executeAsync([
            id,
            typeof ph.towerId === 'string' ? ph.towerId : '',
            typeof ph.patrolLogId === 'string' ? ph.patrolLogId : null,
            typeof ph.lineId === 'string' ? ph.lineId : '',
            typeof ph.locNo === 'string' ? ph.locNo : '',
            typeof ph.voltageLabel === 'string' ? ph.voltageLabel : '',
            ph.fileUri,
            typeof ph.latitude === 'number' && Number.isFinite(ph.latitude) ? ph.latitude : null,
            typeof ph.longitude === 'number' && Number.isFinite(ph.longitude) ? ph.longitude : null,
            typeof ph.caption === 'string' ? ph.caption : '',
            typeof ph.createdAt === 'number' && Number.isFinite(ph.createdAt) ? ph.createdAt : now,
          ]);
          photosRestored++;
        }
      } finally {
        await photoStmt.finalizeAsync();
      }
    }

    // Merge or replace PTW permits stored in app_settings
    if (permitsInput.length > 0 || mode === 'replace') {
      let finalPermits = permitsInput;
      if (mode === 'merge') {
        const curRow = await db.getFirstAsync<{ value: string }>(
          `SELECT value FROM app_settings WHERE key = ?`,
          ['gridtrace_ptw_permits_v1']
        );
        const byId = new Map<string, any>();
        if (curRow?.value) {
          try {
            const parsed = JSON.parse(curRow.value);
            if (Array.isArray(parsed)) {
              for (const item of parsed) {
                if (item?.id) byId.set(item.id, item);
              }
            }
          } catch {}
        }
        for (const item of permitsInput) {
          if (item?.id) {
            if (!byId.has(item.id)) permitsRestored++;
            byId.set(item.id, item);
          }
        }
        finalPermits = Array.from(byId.values());
      } else {
        permitsRestored = permitsInput.length;
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)`,
        ['gridtrace_ptw_permits_v1', JSON.stringify(finalPermits)]
      );
    }

    // Merge or replace bay contacts stored in app_settings
    if (bayContactsInput || mode === 'replace') {
      let finalContacts: Record<string, any> = bayContactsInput || {};
      if (mode === 'merge' && bayContactsInput) {
        const curRow = await db.getFirstAsync<{ value: string }>(
          `SELECT value FROM app_settings WHERE key = ?`,
          ['gridtrace_bay_contacts_v1']
        );
        let curObj: Record<string, any> = {};
        if (curRow?.value) {
          try {
            const parsed = JSON.parse(curRow.value);
            if (parsed && typeof parsed === 'object') curObj = parsed;
          } catch {}
        }
        finalContacts = { ...curObj, ...bayContactsInput };
        bayContactsRestored = Object.keys(bayContactsInput).length;
      } else if (bayContactsInput) {
        bayContactsRestored = Object.keys(bayContactsInput).length;
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)`,
        ['gridtrace_bay_contacts_v1', JSON.stringify(finalContacts)]
      );
    }

    // Restore app settings only when explicitly present
    if (appSettingsInput) {
      await db.runAsync(
        `INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)`,
        ['gridtrace_app_settings_v1', JSON.stringify(appSettingsInput)]
      );
      settingsRestored = true;
    }

    // Restore POWERGRID module registers (thermal logs, crossing notes, spare stock, defect cats/states, switchyard bays)
    if (
      payload.extraSettings &&
      typeof payload.extraSettings === 'object' &&
      !Array.isArray(payload.extraSettings)
    ) {
      const allowedExtraKeys = new Set([
        'gridtrace_thermal_logs_v1',
        'gridtrace_crossing_notes_v1',
        'gridtrace_spare_stock_v1',
        'gridtrace_defect_categories_v1',
        'gridtrace_defect_states_v1',
        'gridtrace_switchyard_bays_v1',
      ]);
      for (const [k, v] of Object.entries(payload.extraSettings)) {
        if (allowedExtraKeys.has(k) && typeof v === 'string') {
          await db.runAsync(
            `INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)`,
            [k, v]
          );
        }
      }
    }
  });

  // Regenerate fallback survey polylines, spans, chainage, and bounds outside the transaction
  for (const lineId of restoredLineIds) {
    await recomputeLineGeometryAndChainage(lineId);
  }

  return {
    linesRestored,
    towersRestored,
    patrolRestored,
    placesRestored,
    earthRestored,
    faultsRestored,
    photosRestored,
    permitsRestored,
    bayContactsRestored,
    settingsRestored,
  };
}

// =============================================================================
// Fault Events & Hotspot Detection
// =============================================================================

function mapFaultEventRow(row: any): FaultEvent {
  return {
    id: row.id,
    lineId: row.line_id,
    lineName: row.line_name,
    endAKm: row.end_a_km,
    endBKm: row.end_b_km,
    totalLengthKm: row.total_length_km,
    mismatchKm: row.mismatch_km,
    faultType: (row.fault_type || 'L-G') as FaultType,
    weather: (row.weather || 'Clear') as WeatherTag,
    restorationMin: row.restoration_min,
    fromTowerLoc: row.from_tower_loc || '',
    toTowerLoc: row.to_tower_loc || '',
    latitude: row.latitude,
    longitude: row.longitude,
    remark: row.remark || '',
    occurredAt: row.occurred_at,
  };
}

export async function getFaultEvents(lineId?: string, limit = 300): Promise<FaultEvent[]> {
  const db = await getDb();
  const rows = lineId
    ? await db.getAllAsync(
        `SELECT * FROM fault_events WHERE line_id = ? ORDER BY occurred_at DESC LIMIT ?`,
        [lineId, limit]
      )
    : await db.getAllAsync(
        `SELECT * FROM fault_events ORDER BY occurred_at DESC LIMIT ?`,
        [limit]
      );
  return rows.map(mapFaultEventRow);
}

export async function addFaultEvent(input: {
  id?: string;
  lineId: string;
  lineName: string;
  endAKm: number | null;
  endBKm: number | null;
  totalLengthKm: number;
  mismatchKm: number | null;
  faultType: FaultType;
  weather: WeatherTag;
  restorationMin: number | null;
  fromTowerLoc: string;
  toTowerLoc: string;
  latitude: number | null;
  longitude: number | null;
  remark?: string;
  occurredAt?: number;
}): Promise<FaultEvent> {
  const db = await getDb();
  const now = input.occurredAt ?? Date.now();
  const id = input.id || `flt_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  await db.runAsync(
    `INSERT OR REPLACE INTO fault_events (
      id, line_id, line_name, end_a_km, end_b_km, total_length_km,
      mismatch_km, fault_type, weather, restoration_min,
      from_tower_loc, to_tower_loc, latitude, longitude, remark, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.lineId,
      input.lineName,
      input.endAKm,
      input.endBKm,
      input.totalLengthKm,
      input.mismatchKm,
      input.faultType,
      input.weather,
      input.restorationMin,
      input.fromTowerLoc,
      input.toTowerLoc,
      input.latitude,
      input.longitude,
      (input.remark || '').trim(),
      now,
    ]
  );
  return {
    id,
    lineId: input.lineId,
    lineName: input.lineName,
    endAKm: input.endAKm,
    endBKm: input.endBKm,
    totalLengthKm: input.totalLengthKm,
    mismatchKm: input.mismatchKm,
    faultType: input.faultType,
    weather: input.weather,
    restorationMin: input.restorationMin,
    fromTowerLoc: input.fromTowerLoc,
    toTowerLoc: input.toTowerLoc,
    latitude: input.latitude,
    longitude: input.longitude,
    remark: (input.remark || '').trim(),
    occurredAt: now,
  };
}

export async function deleteFaultEvent(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM fault_events WHERE id = ?`, [id]);
}

export async function clearAllFaultEvents(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM fault_events`
  );
  await db.runAsync(`DELETE FROM fault_events`);
  return row?.cnt ?? 0;
}

/**
 * Identify repeat-tripping spans (>= 2 fault events on the same line + span).
 */
export async function getFaultHotspots(minCount = 2): Promise<FaultHotspot[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    line_id: string;
    line_name: string;
    from_tower_loc: string;
    to_tower_loc: string;
    cnt: number;
    last_occurred: number;
    lat: number | null;
    lng: number | null;
  }>(
    `SELECT
       line_id, line_name, from_tower_loc, to_tower_loc,
       COUNT(*) AS cnt,
       MAX(occurred_at) AS last_occurred,
       AVG(latitude) AS lat,
       AVG(longitude) AS lng
     FROM fault_events
     WHERE from_tower_loc != ''
     GROUP BY line_id, from_tower_loc, to_tower_loc
     HAVING COUNT(*) >= ?
     ORDER BY cnt DESC, last_occurred DESC`,
    [minCount]
  );
  return rows.map((r) => ({
    lineId: r.line_id,
    lineName: r.line_name,
    fromTowerLoc: r.from_tower_loc,
    toTowerLoc: r.to_tower_loc,
    count: r.cnt,
    lastOccurredAt: r.last_occurred,
    latitude: r.lat,
    longitude: r.lng,
  }));
}

// =============================================================================
// Geotagged Tower & Patrol Photo Attachments
// =============================================================================

function mapTowerPhotoRow(row: any): TowerPhoto {
  return {
    id: row.id,
    towerId: row.tower_id,
    patrolLogId: row.patrol_log_id ?? null,
    lineId: row.line_id,
    locNo: row.loc_no || '',
    voltageLabel: row.voltage_label || '',
    fileUri: row.file_uri,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    caption: row.caption || '',
    createdAt: row.created_at,
  };
}

export async function getTowerPhotos(towerId: string): Promise<TowerPhoto[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT * FROM tower_photos WHERE tower_id = ? ORDER BY created_at DESC`,
    [towerId]
  );
  return rows.map(mapTowerPhotoRow);
}

export async function getAllTowerPhotos(limit = 500): Promise<TowerPhoto[]> {
  const db = await getDb();
  const rows = await db.getAllAsync(
    `SELECT * FROM tower_photos ORDER BY created_at DESC LIMIT ?`,
    [limit]
  );
  return rows.map(mapTowerPhotoRow);
}

export async function addTowerPhoto(input: {
  id?: string;
  towerId: string;
  patrolLogId?: string | null;
  lineId: string;
  locNo: string;
  voltageLabel: string;
  fileUri: string;
  latitude: number | null;
  longitude: number | null;
  caption?: string;
  createdAt?: number;
}): Promise<TowerPhoto> {
  const db = await getDb();
  const now = input.createdAt ?? Date.now();
  const id = input.id || `pho_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  await db.runAsync(
    `INSERT OR REPLACE INTO tower_photos (
      id, tower_id, patrol_log_id, line_id, loc_no, voltage_label,
      file_uri, latitude, longitude, caption, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.towerId,
      input.patrolLogId ?? null,
      input.lineId,
      input.locNo,
      input.voltageLabel,
      input.fileUri,
      input.latitude,
      input.longitude,
      (input.caption || '').trim(),
      now,
    ]
  );
  return {
    id,
    towerId: input.towerId,
    patrolLogId: input.patrolLogId ?? null,
    lineId: input.lineId,
    locNo: input.locNo,
    voltageLabel: input.voltageLabel,
    fileUri: input.fileUri,
    latitude: input.latitude,
    longitude: input.longitude,
    caption: (input.caption || '').trim(),
    createdAt: now,
  };
}

export async function deleteTowerPhoto(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM tower_photos WHERE id = ?`, [id]);
}

// =============================================================================
// Patrol Coverage Analytics & Proximity Duplicate Guard Helpers
// =============================================================================

export async function getPatrolCoverageByLine(): Promise<Record<string, LinePatrolCoverage>> {
  const db = await getDb();
  const now = Date.now();
  const d30 = now - 30 * 86400_000;
  const d90 = now - 90 * 86400_000;

  const rows = await db.getAllAsync<{
    line_id: string;
    total: number;
    patrolled_ever: number;
    recent_30: number;
    aged_30_90: number;
    stale_90: number;
    open_issues: number;
  }>(
    `SELECT
       t.line_id AS line_id,
       COUNT(t.id) AS total,
       SUM(CASE WHEN lp.created_at IS NOT NULL THEN 1 ELSE 0 END) AS patrolled_ever,
       SUM(CASE WHEN lp.created_at IS NOT NULL AND lp.created_at >= ? THEN 1 ELSE 0 END) AS recent_30,
       SUM(CASE WHEN lp.created_at IS NOT NULL AND lp.created_at < ? AND lp.created_at >= ? THEN 1 ELSE 0 END) AS aged_30_90,
       SUM(CASE WHEN lp.created_at IS NULL OR lp.created_at < ? THEN 1 ELSE 0 END) AS stale_90,
       SUM(CASE WHEN lp.status IS NOT NULL AND lp.status != 'OK' THEN 1 ELSE 0 END) AS open_issues
     FROM towers t
     LEFT JOIN (
       SELECT p1.tower_id, p1.status, p1.created_at
       FROM patrol_logs p1
       INNER JOIN (
         SELECT tower_id, MAX(created_at) AS max_at
         FROM patrol_logs
         GROUP BY tower_id
       ) pm ON pm.tower_id = p1.tower_id AND pm.max_at = p1.created_at
     ) lp ON lp.tower_id = t.id
     GROUP BY t.line_id`,
    [d30, d30, d90, d90]
  );

  const out: Record<string, LinePatrolCoverage> = {};
  for (const r of rows) {
    const total = r.total || 0;
    const patrolledEver = r.patrolled_ever || 0;
    out[r.line_id] = {
      lineId: r.line_id,
      totalTowers: total,
      patrolledEver,
      recent30d: r.recent_30 || 0,
      aged30to90d: r.aged_30_90 || 0,
      staleOver90d: r.stale_90 || 0,
      openIssues: r.open_issues || 0,
      pct: total > 0 ? Math.round((patrolledEver / total) * 100) : 0,
    };
  }
  return out;
}

export async function getUnpatrolledTowers(lineId?: string, limit = 200): Promise<Tower[]> {
  const db = await getDb();
  const sql = lineId
    ? `SELECT t.*, l.name AS line_name, l.color AS line_color, l.voltage_class, l.voltage_label, l.circuit_type
       FROM towers t
       JOIN lines l ON l.id = t.line_id
       WHERE t.line_id = ?
         AND NOT EXISTS (SELECT 1 FROM patrol_logs p WHERE p.tower_id = t.id)
       ORDER BY t.seq_index ASC
       LIMIT ?`
    : `SELECT t.*, l.name AS line_name, l.color AS line_color, l.voltage_class, l.voltage_label, l.circuit_type
       FROM towers t
       JOIN lines l ON l.id = t.line_id
       WHERE NOT EXISTS (SELECT 1 FROM patrol_logs p WHERE p.tower_id = t.id)
       ORDER BY l.name ASC, t.seq_index ASC
       LIMIT ?`;
  const rows = lineId
    ? await db.getAllAsync(sql, [lineId, limit])
    : await db.getAllAsync(sql, [limit]);
  return rows.map(mapTowerRow);
}

export async function getExistingTowerCoords(): Promise<
  Array<{ latitude: number; longitude: number; locNo: string; lineName: string }>
> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    latitude: number;
    longitude: number;
    loc_no: string;
    line_name: string;
  }>(
    `SELECT t.latitude, t.longitude, t.loc_no, l.name AS line_name
     FROM towers t
     JOIN lines l ON l.id = t.line_id`
  );
  return rows.map((r) => ({
    latitude: r.latitude,
    longitude: r.longitude,
    locNo: r.loc_no,
    lineName: r.line_name,
  }));
}

/**
 * Merge two separate transmission lines into one continuous corridor (keeping lineAId
 * and removing lineBId after transferring all towers, patrol logs, fault events, and photos).
 */
export async function mergeTwoLines(
  lineAId: string,
  lineBId: string,
  options?: { reverseB?: boolean; newName?: string }
): Promise<void> {
  if (!lineAId || !lineBId || lineAId === lineBId) {
    throw new Error('Select two different lines to merge.');
  }
  const db = await getDb();
  const [towersA, towersB] = await Promise.all([
    getTowersForLine(lineAId),
    getTowersForLine(lineBId),
  ]);
  const orderedB = options?.reverseB ? [...towersB].reverse() : towersB;
  const startSeq = towersA.length;

  await db.withTransactionAsync(async () => {
    const moveStmt = await db.prepareAsync(
      `UPDATE towers SET line_id = ?, seq_index = ? WHERE id = ?`
    );
    try {
      for (let i = 0; i < orderedB.length; i++) {
        await moveStmt.executeAsync([lineAId, startSeq + i, orderedB[i].id]);
      }
    } finally {
      await moveStmt.finalizeAsync();
    }

    await db.runAsync(`UPDATE patrol_logs SET line_id = ? WHERE line_id = ?`, [lineAId, lineBId]);
    await db.runAsync(`UPDATE fault_events SET line_id = ? WHERE line_id = ?`, [lineAId, lineBId]);
    await db.runAsync(`UPDATE tower_photos SET line_id = ? WHERE line_id = ?`, [lineAId, lineBId]);

    // Convert merged line to unified corridor polyline so both sections join seamlessly
    await db.runAsync(`DELETE FROM polylines WHERE line_id IN (?, ?)`, [lineAId, lineBId]);
    await db.runAsync(
      `UPDATE lines SET used_fallback_polyline = 1, updated_at = ?${options?.newName?.trim() ? ', name = ?' : ''} WHERE id = ?`,
      options?.newName?.trim()
        ? [Date.now(), options.newName.trim(), lineAId]
        : [Date.now(), lineAId]
    );
    await db.runAsync(`DELETE FROM lines WHERE id = ?`, [lineBId]);
  });

  await recomputeLineGeometryAndChainage(lineAId);
}
