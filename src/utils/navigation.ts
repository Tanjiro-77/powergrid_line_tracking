import * as Linking from 'expo-linking';
import { Alert, Platform, Share } from 'react-native';

import { Tower } from '@/src/types/grid';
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
