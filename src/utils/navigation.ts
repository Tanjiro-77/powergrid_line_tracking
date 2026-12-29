import * as Linking from 'expo-linking';
import { Alert, Platform, Share } from 'react-native';

import { LatLng, Tower } from '@/src/types/grid';
import { formatDD, formatDMS } from '@/src/utils/geo';

/**
 * Launch turn-by-turn navigation in Google Maps on Android using the native
 * `google.navigation:` intent with HTTPS Google Maps directions fallback.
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
    const canOpenWeb = await Linking.canOpenURL(webFallback);
    if (canOpenWeb) {
      await Linking.openURL(webFallback);
      return;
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

function decodePolyline(encoded: string): LatLng[] {
  const coords: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return coords;
}

/**
 * Optional in-app driving route preview using Google Directions API.
 * Strictly opt-in (only invoked when user taps "Preview Route").
 * Sends only user origin & target destination lat/lng, never line files.
 */
export async function fetchRoadRoutePreview(
  origin: LatLng,
  destination: LatLng
): Promise<RoadRoutePreview> {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_DIRECTIONS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Road route preview requires EXPO_PUBLIC_GOOGLE_DIRECTIONS_API_KEY in .env. You can still use "Navigate in Google Maps" directly.'
    );
  }
  const url =
    `https://maps.googleapis.com/maps/api/directions/json` +
    `?origin=${origin.latitude.toFixed(6)},${origin.longitude.toFixed(6)}` +
    `&destination=${destination.latitude.toFixed(6)},${destination.longitude.toFixed(6)}` +
    `&mode=driving&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Directions request failed (HTTP ${res.status}).`);
  }
  const data = await res.json();
  if (data.status !== 'OK' || !data.routes?.length) {
    throw new Error(data.error_message || `No road route found (${data.status}).`);
  }
  const route = data.routes[0];
  const leg = route.legs?.[0];
  const encoded = route.overview_polyline?.points;
  if (!encoded) {
    throw new Error('Route geometry missing in response.');
  }
  return {
    coordinates: decodePolyline(encoded),
    distanceText: leg?.distance?.text || '—',
    durationText: leg?.duration?.text || '—',
  };
}
