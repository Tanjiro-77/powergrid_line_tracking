import { BoundingBox, FaultEstimate, LatLng, Tower } from '@/src/types/grid';

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance between two coordinates in meters.
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function haversineKm(a: LatLng, b: LatLng): number {
  return haversineMeters(a, b) / 1000;
}

export function polylineLengthKm(coords: LatLng[]): number {
  if (coords.length < 2) return 0;
  let totalM = 0;
  for (let i = 1; i < coords.length; i++) {
    totalM += haversineMeters(coords[i - 1], coords[i]);
  }
  return totalM / 1000;
}

export function formatDD(lat: number, lng: number, decimals = 6): string {
  return `${lat.toFixed(decimals)}, ${lng.toFixed(decimals)}`;
}

function toDMSPart(degValue: number, posLabel: string, negLabel: string): string {
  const hemi = degValue >= 0 ? posLabel : negLabel;
  const abs = Math.abs(degValue);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = (mFloat - m) * 60;
  return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(2).padStart(5, '0')}"${hemi}`;
}

export function formatDMS(lat: number, lng: number): string {
  return `${toDMSPart(lat, 'N', 'S')} ${toDMSPart(lng, 'E', 'W')}`;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * Parse pasted latitude, longitude coordinates (e.g. "29.01234, 77.71234"
 * or "29.01234 77.71234" or with optional degree symbol).
 */
export function parseLatLngInput(text: string): LatLng | null {
  const cleaned = text.trim().replace(/[°]/g, '');
  const match = cleaned.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/
  );
  if (!match) return null;
  const latitude = Number.parseFloat(match[1]);
  const longitude = Number.parseFloat(match[2]);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function computeBounds(coords: LatLng[]): BoundingBox | null {
  if (coords.length === 0) return null;
  let minLat = coords[0].latitude;
  let maxLat = coords[0].latitude;
  let minLng = coords[0].longitude;
  let maxLng = coords[0].longitude;
  for (let i = 1; i < coords.length; i++) {
    const c = coords[i];
    if (c.latitude < minLat) minLat = c.latitude;
    if (c.latitude > maxLat) maxLat = c.latitude;
    if (c.longitude < minLng) minLng = c.longitude;
    if (c.longitude > maxLng) maxLng = c.longitude;
  }
  return { minLat, maxLat, minLng, maxLng };
}

export function mergeBounds(list: (BoundingBox | null | undefined)[]): BoundingBox | null {
  let out: BoundingBox | null = null;
  for (const b of list) {
    if (!b) continue;
    if (!out) {
      out = { ...b };
    } else {
      out.minLat = Math.min(out.minLat, b.minLat);
      out.maxLat = Math.max(out.maxLat, b.maxLat);
      out.minLng = Math.min(out.minLng, b.minLng);
      out.maxLng = Math.max(out.maxLng, b.maxLng);
    }
  }
  return out;
}

export function boundsCenterAndZoom(bounds: BoundingBox): {
  coordinates: LatLng;
  zoom: number;
} {
  const latitude = (bounds.minLat + bounds.maxLat) / 2;
  const longitude = (bounds.minLng + bounds.maxLng) / 2;
  const latSpan = Math.max(bounds.maxLat - bounds.minLat, 0.002);
  const lngSpan = Math.max(bounds.maxLng - bounds.minLng, 0.002);
  const maxSpan = Math.max(latSpan, lngSpan);
  // Rough Google Maps zoom estimate with comfortable padding
  const zoom = Math.max(5, Math.min(17.5, Math.log2(360 / maxSpan) - 0.8));
  return { coordinates: { latitude, longitude }, zoom };
}

/**
 * Estimate viewport bounding box from GoogleMaps camera center + zoom level.
 * Used for fast viewport culling of tower markers on mid-range Android devices.
 */
export function cameraToViewportBounds(
  center: LatLng,
  zoom: number,
  padFactor = 1.4
): BoundingBox {
  const safeZoom = Math.max(2, Math.min(21, zoom));
  const lngDelta = ((360 / Math.pow(2, safeZoom)) * 1.15 * padFactor) / 2;
  const latCos = Math.max(0.25, Math.cos(toRad(center.latitude)));
  const latDelta = lngDelta * latCos * 1.65;
  return {
    minLat: center.latitude - latDelta,
    maxLat: center.latitude + latDelta,
    minLng: center.longitude - lngDelta,
    maxLng: center.longitude + lngDelta,
  };
}

/**
 * Walk cumulative chainage along ordered towers of a line to estimate
 * fault location from End-A or End-B TWFL relay distance reading.
 */
export function estimateFaultLocation(
  lineId: string,
  lineName: string,
  towers: Tower[],
  referenceEnd: 'A' | 'B',
  inputDistanceKm: number
): FaultEstimate | null {
  if (towers.length === 0 || !Number.isFinite(inputDistanceKm) || inputDistanceKm < 0) {
    return null;
  }

  const ordered = [...towers].sort((a, b) => a.seqIndex - b.seqIndex);
  if (ordered.length === 1) {
    const t = ordered[0];
    return {
      lineId,
      lineName,
      referenceEnd,
      inputDistanceKm,
      totalLengthKm: t.cumulativeKm,
      fromTower: t,
      toTower: t,
      fromKm: 0,
      toKm: 0,
      interpolatedCoord: { latitude: t.latitude, longitude: t.longitude },
      distanceFromFromTowerM: 0,
      distanceFromToTowerM: 0,
      spanLengthM: 0,
      clamped: inputDistanceKm > 0,
    };
  }

  // Build cumulative distance array from End-A using stored cumulativeKm if monotonic,
  // otherwise compute directly via Haversine between ordered towers.
  let useStored = true;
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].cumulativeKm < ordered[i - 1].cumulativeKm) {
      useStored = false;
      break;
    }
  }
  const cumA: number[] = [0];
  if (useStored && ordered[ordered.length - 1].cumulativeKm > 0) {
    for (let i = 0; i < ordered.length; i++) {
      cumA[i] = ordered[i].cumulativeKm;
    }
  } else {
    for (let i = 1; i < ordered.length; i++) {
      const seg = haversineKm(ordered[i - 1], ordered[i]);
      cumA.push(cumA[i - 1] + seg);
    }
  }

  const totalKm = cumA[cumA.length - 1];
  const targetFromA = referenceEnd === 'A' ? inputDistanceKm : totalKm - inputDistanceKm;
  const clamped = targetFromA < 0 || targetFromA > totalKm;
  const clampedFromA = Math.max(0, Math.min(totalKm, targetFromA));

  let segIdx = 0;
  for (let i = 0; i < cumA.length - 1; i++) {
    if (clampedFromA >= cumA[i] && clampedFromA <= cumA[i + 1]) {
      segIdx = i;
      break;
    }
    if (i === cumA.length - 2) segIdx = i;
  }

  const fromTower = ordered[segIdx];
  const toTower = ordered[segIdx + 1];
  const segStartA = cumA[segIdx];
  const segEndA = cumA[segIdx + 1];
  const segLenKm = Math.max(0.0001, segEndA - segStartA);
  const ratio = Math.max(0, Math.min(1, (clampedFromA - segStartA) / segLenKm));

  const interpolatedCoord: LatLng = {
    latitude: fromTower.latitude + (toTower.latitude - fromTower.latitude) * ratio,
    longitude: fromTower.longitude + (toTower.longitude - fromTower.longitude) * ratio,
  };

  const spanLengthM = haversineMeters(fromTower, toTower);
  const distanceFromFromTowerM = spanLengthM * ratio;
  const distanceFromToTowerM = spanLengthM * (1 - ratio);

  return {
    lineId,
    lineName,
    referenceEnd,
    inputDistanceKm,
    totalLengthKm: totalKm,
    fromTower,
    toTower,
    fromKm: referenceEnd === 'A' ? segStartA : Math.max(0, totalKm - segEndA),
    toKm: referenceEnd === 'A' ? segEndA : Math.max(0, totalKm - segStartA),
    interpolatedCoord,
    distanceFromFromTowerM,
    distanceFromToTowerM,
    spanLengthM,
    clamped,
  };
}

/**
 * Initial forward compass bearing (0°–360°) from point A to point B.
 */
export function bearingDegrees(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

export function bearingToCompass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/**
 * Spherical-excess approximation of polygon area in square meters
 * (accurate for substations, tower footings, RoW corridors, and plots).
 */
export function polygonAreaSqMeters(coords: LatLng[]): number {
  if (coords.length < 3) return 0;
  let total = 0;
  const n = coords.length;
  for (let i = 0; i < n; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % n];
    total += toRad(p2.longitude - p1.longitude) * (2 + Math.sin(toRad(p1.latitude)) + Math.sin(toRad(p2.latitude)));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

export function formatArea(sqMeters: number): string {
  if (!Number.isFinite(sqMeters) || sqMeters <= 0) return '0 m²';
  if (sqMeters >= 1_000_000) return `${(sqMeters / 1_000_000).toFixed(3)} km²`;
  if (sqMeters >= 10_000) return `${(sqMeters / 10_000).toFixed(2)} ha (${(sqMeters / 4046.856).toFixed(2)} ac)`;
  return `${Math.round(sqMeters).toLocaleString()} m²`;
}

/**
 * 100% FREE elevation / RL lookup (Copernicus DEM 90m via Open-Meteo).
 * No API key, no credit card. Sends only one lat/lng point on explicit tap.
 */
export async function fetchFreeElevationM(coord: LatLng): Promise<number> {
  const url =
    `https://api.open-meteo.com/v1/elevation` +
    `?latitude=${coord.latitude.toFixed(5)}&longitude=${coord.longitude.toFixed(5)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Elevation service returned HTTP ${res.status}.`);
  }
  const data = await res.json();
  const elev = Array.isArray(data?.elevation) ? data.elevation[0] : data?.elevation;
  if (typeof elev !== 'number' || !Number.isFinite(elev)) {
    throw new Error('Elevation data unavailable for this coordinate.');
  }
  return elev;
}

/**
 * Configurable reference RoW corridor widths (meters, total width) by voltage class.
 * Users can override per preference in Settings.
 */
export const DEFAULT_ROW_WIDTH_M: Record<string, number> = {
  HVDC: 69,
  '765kV': 67,
  '400kV': 46,
  '220kV': 35,
  '132kV': 27,
  OTHER: 20,
};

/**
 * Build a closed polygon representing a uniform corridor buffer of `totalWidthM`
 * centered on a polyline (fast equirectangular projection accurate for <1 km widths).
 */
export function buildCorridorPolygonCoords(
  coords: LatLng[],
  totalWidthM: number
): LatLng[] {
  if (coords.length < 2 || !Number.isFinite(totalWidthM) || totalWidthM <= 0) {
    return [];
  }
  const halfM = totalWidthM / 2;
  const metersPerDegLat = 111320;
  const leftSide: LatLng[] = [];
  const rightSide: LatLng[] = [];

  for (let i = 0; i < coords.length; i++) {
    const cur = coords[i];
    const prev = coords[Math.max(0, i - 1)];
    const next = coords[Math.min(coords.length - 1, i + 1)];
    const cosLat = Math.max(0.2, Math.cos(toRad(cur.latitude)));
    const metersPerDegLng = metersPerDegLat * cosLat;

    const dx = (next.longitude - prev.longitude) * metersPerDegLng;
    const dy = (next.latitude - prev.latitude) * metersPerDegLat;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) continue;

    // Perpendicular unit normal (left/right)
    const nx = -dy / len;
    const ny = dx / len;
    const dLng = (nx * halfM) / metersPerDegLng;
    const dLat = (ny * halfM) / metersPerDegLat;

    leftSide.push({ latitude: cur.latitude + dLat, longitude: cur.longitude + dLng });
    rightSide.push({ latitude: cur.latitude - dLat, longitude: cur.longitude - dLng });
  }

  if (leftSide.length < 2) return [];
  return [...leftSide, ...rightSide.reverse(), leftSide[0]];
}

/**
 * Compare End-A and End-B TWFL relay fault readings against total line length.
 * Returns absolute mismatch in km (null if either reading is missing).
 */
export function computeTwoEndMismatchKm(
  endAKm: number | null,
  endBKm: number | null,
  totalLengthKm: number
): number | null {
  if (
    endAKm === null ||
    endBKm === null ||
    !Number.isFinite(endAKm) ||
    !Number.isFinite(endBKm) ||
    !Number.isFinite(totalLengthKm) ||
    totalLengthKm <= 0
  ) {
    return null;
  }
  return Math.abs(endAKm + endBKm - totalLengthKm);
}

/**
 * Detect incoming towers that lie within `thresholdM` meters of any existing coordinate.
 * Returns indices of duplicates and human-readable warning strings.
 */
export function findProximityDuplicates(
  incoming: Array<{ latitude: number; longitude: number; locNo?: string; name?: string }>,
  existing: Array<{ latitude: number; longitude: number; locNo?: string; lineName?: string }>,
  thresholdM = 15
): { duplicateIndices: number[]; matches: Array<{ index: number; distanceM: number; withLabel: string }> } {
  const duplicateIndices: number[] = [];
  const matches: Array<{ index: number; distanceM: number; withLabel: string }> = [];
  if (incoming.length === 0 || existing.length === 0) {
    return { duplicateIndices, matches };
  }

  // Fast coarse degree bounding check (~15 m ≈ 0.00014 deg lat)
  const latTol = (thresholdM / 111000) * 1.4;
  for (let i = 0; i < incoming.length; i++) {
    const a = incoming[i];
    if (!isValidLatLng(a.latitude, a.longitude)) continue;
    const lngTol = latTol / Math.max(0.2, Math.cos(toRad(a.latitude)));
    for (let j = 0; j < existing.length; j++) {
      const b = existing[j];
      if (
        Math.abs(a.latitude - b.latitude) > latTol ||
        Math.abs(a.longitude - b.longitude) > lngTol
      ) {
        continue;
      }
      const d = haversineMeters(a, b);
      if (d <= thresholdM) {
        duplicateIndices.push(i);
        const label = [b.lineName, b.locNo ? `Loc ${b.locNo}` : ''].filter(Boolean).join(' · ') || 'existing tower';
        matches.push({ index: i, distanceM: d, withLabel: label });
        break;
      }
    }
  }
  return { duplicateIndices, matches };
}
