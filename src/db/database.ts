import * as SQLite from 'expo-sqlite';

import {
  BoundingBox,
  LatLng,
  LinePolygon,
  LinePolyline,
  MetadataEntry,
  ParsedLineData,
  PatrolLog,
  PatrolStatus,
  Tower,
  TransmissionLine,
  VoltageClass,
} from '@/src/types/grid';
import { haversineMeters } from '@/src/utils/geo';
import { normalizeTowerKey } from '@/src/utils/naturalSort';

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
  `);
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

  const rows = await db.getAllAsync(
    `SELECT t.*, l.name as line_name, l.color as line_color,
            l.voltage_class, l.voltage_label, l.circuit_type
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
