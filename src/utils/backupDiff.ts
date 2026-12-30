import { getAllLines, getEarthReadings, getPatrolLogs, getSavedPlaces } from '@/src/db/database';

export interface BackupDiffSummary {
  newLines: number;
  existingLines: number;
  newPatrolLogs: number;
  newPlaces: number;
  newEarthReadings: number;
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

  const [curLines, curLogs, curPlaces, curEarth] = await Promise.all([
    getAllLines(),
    getPatrolLogs({ limit: 5000 }),
    getSavedPlaces(),
    getEarthReadings(),
  ]);

  const lineIds = new Set(curLines.map((l) => l.id));
  const logIds = new Set(curLogs.map((l) => l.id));
  const placeIds = new Set(curPlaces.map((p) => p.id));
  const earthIds = new Set(curEarth.map((e) => e.id));

  const incomingLines: any[] = payload.lines || [];
  const newLines = incomingLines.filter((l) => l?.id && !lineIds.has(l.id)).length;
  const existingLines = incomingLines.length - newLines;

  const incomingLogs: any[] = Array.isArray(payload.patrolLogs) ? payload.patrolLogs : [];
  const incomingPlaces: any[] = Array.isArray(payload.savedPlaces) ? payload.savedPlaces : [];
  const incomingEarth: any[] = Array.isArray(payload.earthReadings) ? payload.earthReadings : [];

  return {
    newLines,
    existingLines,
    newPatrolLogs: incomingLogs.filter((x) => x?.id && !logIds.has(x.id)).length,
    newPlaces: incomingPlaces.filter((x) => x?.id && !placeIds.has(x.id)).length,
    newEarthReadings: incomingEarth.filter((x) => x?.id && !earthIds.has(x.id)).length,
    totalIncomingLines: incomingLines.length,
  };
}
