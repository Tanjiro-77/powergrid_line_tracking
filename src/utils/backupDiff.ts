import {
  getAllLines,
  getAllTowerPhotos,
  getEarthReadings,
  getFaultEvents,
  getPatrolLogs,
  getSavedPlaces,
  getSetting,
} from '@/src/db/database';

export interface BackupDiffSummary {
  newLines: number;
  existingLines: number;
  newPatrolLogs: number;
  newPlaces: number;
  newEarthReadings: number;
  newFaultEvents: number;
  newTowerPhotos: number;
  newPtwPermits: number;
  bayContactLines: number;
  hasAppSettings: boolean;
  totalIncomingLines: number;
}

/**
 * Inspects an incoming GridTrace JSON backup payload against the current
 * local SQLite database so users can review exact additions before merging.
 */
export async function computeBackupDiff(payload: any): Promise<BackupDiffSummary> {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.lines)) {
    throw new Error('Invalid backup JSON file: missing "lines" array.');
  }

  const [curLines, curLogs, curPlaces, curEarth, curFaults, curPhotos, curPermitsRaw] =
    await Promise.all([
      getAllLines(),
      getPatrolLogs({ limit: 5000 }),
      getSavedPlaces(),
      getEarthReadings(),
      getFaultEvents(undefined, 5000),
      getAllTowerPhotos(5000),
      getSetting('gridtrace_ptw_permits_v1'),
    ]);

  const lineIds = new Set(curLines.map((l) => l.id));
  const logIds = new Set(curLogs.map((l) => l.id));
  const placeIds = new Set(curPlaces.map((p) => p.id));
  const earthIds = new Set(curEarth.map((e) => e.id));
  const faultIds = new Set(curFaults.map((f) => f.id));
  const photoIds = new Set(curPhotos.map((p) => p.id));
  const permitIds = new Set<string>();
  if (curPermitsRaw) {
    try {
      const parsed = JSON.parse(curPermitsRaw);
      if (Array.isArray(parsed)) {
        for (const p of parsed) if (p?.id) permitIds.add(p.id);
      }
    } catch {}
  }

  const incomingLines: any[] = payload.lines || [];
  const newLines = incomingLines.filter((l) => l?.id && !lineIds.has(l.id)).length;
  const existingLines = incomingLines.length - newLines;

  const incomingLogs: any[] = Array.isArray(payload.patrolLogs) ? payload.patrolLogs : [];
  const incomingPlaces: any[] = Array.isArray(payload.savedPlaces) ? payload.savedPlaces : [];
  const incomingEarth: any[] = Array.isArray(payload.earthReadings) ? payload.earthReadings : [];
  const incomingFaults: any[] = Array.isArray(payload.faultEvents) ? payload.faultEvents : [];
  const incomingPhotos: any[] = Array.isArray(payload.towerPhotos) ? payload.towerPhotos : [];
  const incomingPermits: any[] = Array.isArray(payload.ptwPermits) ? payload.ptwPermits : [];
  const incomingContacts =
    payload.bayContacts && typeof payload.bayContacts === 'object' && !Array.isArray(payload.bayContacts)
      ? Object.keys(payload.bayContacts).length
      : 0;

  return {
    newLines,
    existingLines,
    newPatrolLogs: incomingLogs.filter((x) => x?.id && !logIds.has(x.id)).length,
    newPlaces: incomingPlaces.filter((x) => x?.id && !placeIds.has(x.id)).length,
    newEarthReadings: incomingEarth.filter((x) => x?.id && !earthIds.has(x.id)).length,
    newFaultEvents: incomingFaults.filter((x) => x?.id && !faultIds.has(x.id)).length,
    newTowerPhotos: incomingPhotos.filter((x) => x?.id && !photoIds.has(x.id)).length,
    newPtwPermits: incomingPermits.filter((x) => x?.id && !permitIds.has(x.id)).length,
    bayContactLines: incomingContacts,
    hasAppSettings: Boolean(payload.appSettings && typeof payload.appSettings === 'object'),
    totalIncomingLines: incomingLines.length,
  };
}
