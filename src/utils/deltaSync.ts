import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Alert, Share } from 'react-native';

import {
  addFaultEvent,
  addSavedPlace,
  addTowerPhoto,
  getAllTowerPhotos,
  getDb,
  getEarthReadings,
  getFaultEvents,
  getPatrolLogs,
  getSavedPlaces,
  getSetting,
  setSetting,
} from '@/src/db/database';

export type DeltaLookbackDays = 1 | 7 | 30 | 0; // 0 = all records

export interface DeltaSyncPayload {
  app: 'GridTrace POWERGRID Offline GIS';
  kind: 'delta_sync';
  schemaVersion: 2;
  sinceMs: number;
  exportedAt: string;
  patrolLogs: any[];
  earthReadings: any[];
  faultEvents: any[];
  savedPlaces: any[];
  towerPhotos: any[];
  ptwPermits: any[];
}

export interface DeltaImportResult {
  fileName: string;
  addedPatrol: number;
  addedEarth: number;
  addedFaults: number;
  addedPlaces: number;
  addedPhotos: number;
  addedPermits: number;
  skippedDuplicates: number;
}

/**
 * Pure helper to merge arrays by `id` without duplicates (also testable in Node).
 */
export function filterNewById<T extends { id?: string }>(
  incoming: T[],
  existingIds: Set<string>
): { fresh: T[]; skipped: number } {
  const fresh: T[] = [];
  let skipped = 0;
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    if (item.id && existingIds.has(item.id)) {
      skipped++;
    } else {
      fresh.push(item);
      if (item.id) existingIds.add(item.id);
    }
  }
  return { fresh, skipped };
}

/**
 * Export only field records created/updated within the last `lookbackDays`
 * (0 = everything) as a compact `.gridtrace.json` file for WhatsApp/Telegram team sync.
 */
export async function exportDeltaSyncFile(lookbackDays: DeltaLookbackDays): Promise<number> {
  const sinceMs = lookbackDays > 0 ? Date.now() - lookbackDays * 86400_000 : 0;

  const [patrolLogs, earthReadings, faultEvents, savedPlaces, towerPhotos, permitsRaw] =
    await Promise.all([
      getPatrolLogs({ limit: 5000 }),
      getEarthReadings(),
      getFaultEvents(undefined, 5000),
      getSavedPlaces(),
      getAllTowerPhotos(2000),
      getSetting('gridtrace_ptw_permits_v1'),
    ]);

  let ptwPermits: any[] = [];
  try {
    const parsed = permitsRaw ? JSON.parse(permitsRaw) : [];
    if (Array.isArray(parsed)) ptwPermits = parsed;
  } catch {}

  const payload: DeltaSyncPayload = {
    app: 'GridTrace POWERGRID Offline GIS',
    kind: 'delta_sync',
    schemaVersion: 2,
    sinceMs,
    exportedAt: new Date().toISOString(),
    patrolLogs: patrolLogs.filter((x) => x.createdAt >= sinceMs),
    earthReadings: earthReadings.filter((x) => x.createdAt >= sinceMs),
    faultEvents: faultEvents.filter((x) => x.occurredAt >= sinceMs),
    savedPlaces: savedPlaces.filter((x) => x.createdAt >= sinceMs),
    towerPhotos: towerPhotos.filter((x) => x.createdAt >= sinceMs),
    ptwPermits: ptwPermits.filter((x) => (x?.issuedAt || 0) >= sinceMs || (x?.closedAt || 0) >= sinceMs),
  };

  const totalCount =
    payload.patrolLogs.length +
    payload.earthReadings.length +
    payload.faultEvents.length +
    payload.savedPlaces.length +
    payload.towerPhotos.length +
    payload.ptwPermits.length;

  if (totalCount === 0) return 0;

  const tag = lookbackDays === 0 ? 'all' : `${lookbackDays}d`;
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `GridTrace_Delta_${tag}_${stamp}.gridtrace.json`;
  const file = new File(Paths.cache, fileName);
  file.write(JSON.stringify(payload, null, 2));

  await Share.share({
    title: fileName,
    url: file.uri,
    message: `GridTrace Team Sync (${tag}): ${totalCount} record(s) — Patrol: ${payload.patrolLogs.length}, Faults: ${payload.faultEvents.length}, Earth: ${payload.earthReadings.length}, Permits: ${payload.ptwPermits.length}.`,
  });
  return totalCount;
}

/**
 * Pick a `.gridtrace.json` delta sync file, preview new vs duplicate items,
 * and merge cleanly into the local database with zero cloud servers.
 */
export async function pickAndMergeDeltaSync(): Promise<DeltaImportResult | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: false,
    type: '*/*',
  });
  if (picked.canceled || !picked.assets?.length) return null;

  const asset = picked.assets[0];
  const fileName = asset.name || 'delta.gridtrace.json';
  const f = new File(asset.uri);
  let text = '';
  try {
    text = await f.text();
  } catch {
    const res = await fetch(asset.uri);
    text = await res.text();
  }

  let payload: any;
  try {
    payload = JSON.parse(text.replace(/^\uFEFF/, '').trim());
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }
  if (!payload || typeof payload !== 'object' || payload.kind !== 'delta_sync') {
    throw new Error('Not a GridTrace Delta Sync file. Use Backup Restore for full backups.');
  }

  const [curPatrol, curEarth, curFaults, curPlaces, curPhotos, curPermitsRaw] =
    await Promise.all([
      getPatrolLogs({ limit: 5000 }),
      getEarthReadings(),
      getFaultEvents(undefined, 5000),
      getSavedPlaces(),
      getAllTowerPhotos(5000),
      getSetting('gridtrace_ptw_permits_v1'),
    ]);

  let curPermits: any[] = [];
  try {
    const parsed = curPermitsRaw ? JSON.parse(curPermitsRaw) : [];
    if (Array.isArray(parsed)) curPermits = parsed;
  } catch {}

  const pDiff = filterNewById<any>(Array.isArray(payload.patrolLogs) ? payload.patrolLogs : [], new Set(curPatrol.map((x) => x.id)));
  const eDiff = filterNewById<any>(Array.isArray(payload.earthReadings) ? payload.earthReadings : [], new Set(curEarth.map((x) => x.id)));
  const fDiff = filterNewById<any>(Array.isArray(payload.faultEvents) ? payload.faultEvents : [], new Set(curFaults.map((x) => x.id)));
  const plDiff = filterNewById<any>(Array.isArray(payload.savedPlaces) ? payload.savedPlaces : [], new Set(curPlaces.map((x) => x.id)));
  const phDiff = filterNewById<any>(Array.isArray(payload.towerPhotos) ? payload.towerPhotos : [], new Set(curPhotos.map((x) => x.id)));
  const ptDiff = filterNewById<any>(Array.isArray(payload.ptwPermits) ? payload.ptwPermits : [], new Set(curPermits.map((x) => x?.id).filter(Boolean)));

  const skippedDuplicates =
    pDiff.skipped + eDiff.skipped + fDiff.skipped + plDiff.skipped + phDiff.skipped + ptDiff.skipped;
  const totalNew =
    pDiff.fresh.length +
    eDiff.fresh.length +
    fDiff.fresh.length +
    plDiff.fresh.length +
    phDiff.fresh.length +
    ptDiff.fresh.length;

  const confirmed = await new Promise<boolean>((resolve) => {
    Alert.alert(
      'Team Delta Sync Preview',
      `File: ${fileName}\n\n• New Patrol Logs: ${pDiff.fresh.length}\n• New Fault Events: ${fDiff.fresh.length}\n• New Earth Ω Readings: ${eDiff.fresh.length}\n• New PTW Permits: ${ptDiff.fresh.length}\n• New Saved Places: ${plDiff.fresh.length}\n• New Photo Refs: ${phDiff.fresh.length}\n• Duplicates Skipped: ${skippedDuplicates}\n\n${totalNew > 0 ? 'Merge new records now?' : 'Everything in this file is already on your device.'}`,
      totalNew > 0
        ? [
            { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Merge', onPress: () => resolve(true) },
          ]
        : [{ text: 'OK', onPress: () => resolve(false) }],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });

  if (!confirmed) return null;

  const db = await getDb();
  const now = Date.now();
  for (const x of pDiff.fresh) {
    const id = typeof x.id === 'string' && x.id.trim() ? x.id : `ptl_ds_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    await db.runAsync(
      `INSERT OR IGNORE INTO patrol_logs (
        id, tower_id, line_id, line_name, tower_loc_no, voltage_label,
        latitude, longitude, cumulative_km, status, remark, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        x.towerId || '',
        x.lineId || '',
        x.lineName || 'EHV Line',
        x.towerLocNo || '',
        x.voltageLabel || '',
        Number(x.latitude) || 0,
        Number(x.longitude) || 0,
        Number(x.cumulativeKm) || 0,
        x.status || 'OK',
        x.remark || '',
        typeof x.createdAt === 'number' && Number.isFinite(x.createdAt) ? x.createdAt : now,
      ]
    );
  }
  for (const x of eDiff.fresh) {
    const id = typeof x.id === 'string' && x.id.trim() ? x.id : `er_ds_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    await db.runAsync(
      `INSERT OR IGNORE INTO earth_readings (
        id, line_name, loc_no, resistance_ohm, soil_condition, remark, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        x.lineName || '',
        x.locNo || '',
        Number(x.resistanceOhm) || 0,
        x.soilCondition || 'Dry',
        x.remark || '',
        typeof x.createdAt === 'number' && Number.isFinite(x.createdAt) ? x.createdAt : now,
      ]
    );
  }
  for (const x of fDiff.fresh) {
    await addFaultEvent({
      id: x.id,
      lineId: x.lineId || '',
      lineName: x.lineName || 'EHV Line',
      endAKm: typeof x.endAKm === 'number' ? x.endAKm : null,
      endBKm: typeof x.endBKm === 'number' ? x.endBKm : null,
      totalLengthKm: Number(x.totalLengthKm) || 0,
      mismatchKm: typeof x.mismatchKm === 'number' ? x.mismatchKm : null,
      faultType: x.faultType || 'L-G',
      weather: x.weather || 'Clear',
      restorationMin: typeof x.restorationMin === 'number' ? x.restorationMin : null,
      fromTowerLoc: x.fromTowerLoc || '',
      toTowerLoc: x.toTowerLoc || '',
      latitude: typeof x.latitude === 'number' ? x.latitude : null,
      longitude: typeof x.longitude === 'number' ? x.longitude : null,
      remark: x.remark || '',
      occurredAt: x.occurredAt,
    });
  }
  for (const x of plDiff.fresh) {
    await addSavedPlace({
      name: x.name || 'Shared Place',
      category: x.category || 'Custom',
      note: x.note || '',
      latitude: Number(x.latitude) || 0,
      longitude: Number(x.longitude) || 0,
      elevationM: typeof x.elevationM === 'number' ? x.elevationM : null,
    });
  }
  for (const x of phDiff.fresh) {
    if (!x.fileUri) continue;
    await addTowerPhoto({
      id: x.id,
      towerId: x.towerId || '',
      patrolLogId: x.patrolLogId ?? null,
      lineId: x.lineId || '',
      locNo: x.locNo || '',
      voltageLabel: x.voltageLabel || '',
      fileUri: x.fileUri,
      latitude: typeof x.latitude === 'number' ? x.latitude : null,
      longitude: typeof x.longitude === 'number' ? x.longitude : null,
      caption: x.caption || '',
      createdAt: x.createdAt,
    });
  }
  if (ptDiff.fresh.length > 0) {
    await setSetting(
      'gridtrace_ptw_permits_v1',
      JSON.stringify([...curPermits, ...ptDiff.fresh])
    );
  }

  return {
    fileName,
    addedPatrol: pDiff.fresh.length,
    addedEarth: eDiff.fresh.length,
    addedFaults: fDiff.fresh.length,
    addedPlaces: plDiff.fresh.length,
    addedPhotos: phDiff.fresh.length,
    addedPermits: ptDiff.fresh.length,
    skippedDuplicates,
  };
}
