import * as Linking from 'expo-linking';
import { Alert, Platform, Share } from 'react-native';

import { LatLng, Tower } from '@/src/types/grid';
import { formatDD, formatDMS } from '@/src/utils/geo';

/**
 * Launch turn-by-turn navigation in Google Maps on Android using the native
 * free `google.navigation:` intent with HTTPS Google Maps directions fallback.
 * (No API key or billing required.)
 */
export async function launchGoogleMapsNavigation(
  latitude: number,
  longitude: number,
  label?: string
): Promise<void> {
  const latStr = latitude.toFixed(6);
  const lngStr = longitude.toFixed(6);
  const navUrl = `google.navigation:q=${latStr},${lngStr}`;
  const webFallback = `https://www.google.com/maps/dir/?api=1&destination=${latStr},${lngStr}&travelmode=driving`;

  try {
    if (Platform.OS === 'android') {
      const canOpenNav = await Linking.canOpenURL(navUrl);
      if (canOpenNav) {
        await Linking.openURL(navUrl);
        return;
      }
    }
    await Linking.openURL(webFallback);
  } catch {
    Alert.alert(
      'Unable to Open Navigation',
      `Could not launch Google Maps for ${label || 'this location'} (${latStr}, ${lngStr}).`
    );
  }
}

export function buildGoogleMapsLink(latitude: number, longitude: number): string {
  return `https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

/**
 * Clean, structured dispatch message ready for WhatsApp / SMS sharing during
 * line patrolling or emergency tripping restoration.
 */
export function buildPatrolShareMessage(
  tower: Tower,
  options?: { status?: string | null; remark?: string | null }
): string {
  const lines: string[] = [];
  lines.push(`*POWERGRID Patrol Dispatch*`);
  lines.push(`Line: ${tower.lineName || 'EHV Line'}`);
  if (tower.voltageLabel) {
    lines.push(
      `Voltage/Ckt: ${tower.voltageLabel}${
        tower.circuitType && tower.circuitType !== 'UNKNOWN' ? ` ${tower.circuitType}` : ''
      }`
    );
  }
  lines.push(`Loc No.: ${tower.locNo || tower.name}`);
  if (tower.towerType) {
    lines.push(
      `Tower Type: ${tower.towerType}${tower.extension ? ` (${tower.extension})` : ''}`
    );
  }
  lines.push(`Chainage: ${tower.cumulativeKm.toFixed(2)} km from S/S End-A`);
  if (tower.crossings) {
    lines.push(`Crossings: ${tower.crossings}`);
  }
  if (options?.status) {
    lines.push(`Status: ${options.status}`);
  }
  if (options?.remark && options.remark.trim()) {
    lines.push(`Remark: ${options.remark.trim()}`);
  }
  lines.push(`DD: ${formatDD(tower.latitude, tower.longitude)}`);
  lines.push(`DMS: ${formatDMS(tower.latitude, tower.longitude)}`);
  lines.push(`Map: ${buildGoogleMapsLink(tower.latitude, tower.longitude)}`);
  return lines.join('\n');
}

export async function sharePatrolInfo(
  tower: Tower,
  options?: { status?: string | null; remark?: string | null }
): Promise<void> {
  const message = buildPatrolShareMessage(tower, options);
  try {
    await Share.share({
      title: `Loc ${tower.locNo} — ${tower.lineName || 'POWERGRID'}`,
      message,
    });
  } catch (err: any) {
    Alert.alert('Share Failed', err?.message || 'Could not open share sheet.');
  }
}

export interface RoadRoutePreview {
  coordinates: LatLng[];
  distanceText: string;
  durationText: string;
}

function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
}

/**
 * 100% FREE in-app driving route preview using public OSRM routing
 * (no API key, no credit card). Sends only origin/destination coordinates
 * when user explicitly taps "Road Route".
 */
export async function fetchRoadRoutePreview(
  origin: LatLng,
  destination: LatLng
): Promise<RoadRoutePreview> {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${origin.longitude.toFixed(6)},${origin.latitude.toFixed(6)};` +
    `${destination.longitude.toFixed(6)},${destination.latitude.toFixed(6)}` +
    `?overview=full&geometries=geojson`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Free routing service returned HTTP ${res.status}.`);
  }
  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new Error('No road route found between your GPS position and this tower.');
  }
  const route = data.routes[0];
  const rawCoords: [number, number][] = route.geometry?.coordinates || [];
  if (rawCoords.length < 2) {
    throw new Error('Route geometry missing in response.');
  }

  const distKm = (route.distance || 0) / 1000;
  return {
    coordinates: rawCoords.map(([lng, lat]) => ({ latitude: lat, longitude: lng })),
    distanceText: distKm < 1 ? `${Math.round(route.distance || 0)} m` : `${distKm.toFixed(1)} km`,
    durationText: formatDuration(route.duration || 0),
  };
}
