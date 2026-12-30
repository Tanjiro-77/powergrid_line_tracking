import { PatrolStatus, VoltageClass } from '@/src/types/grid';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemePalette {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceFloating: string;
  border: string;
  separator: string;
  glassFill: string;
  glassFillStrong: string;
  glassRim: string;
  glassRimTop: string;
  glassOuter: string;
  glassTrack: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  badgeBg: string;
  shadow: string;
  tabBar: string;
  overlay: string;
}

/**
 * Authentic Apple iOS 26 Grouped / Liquid Glass Light Palette.
 * High contrast for bright outdoor substation & field sunlight.
 */
export const LIGHT_THEME: ThemePalette = {
  isDark: false,
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceAlt: 'rgba(118, 118, 128, 0.12)',
  surfaceFloating: 'rgba(255, 255, 255, 0.88)',
  border: 'rgba(60, 60, 67, 0.14)',
  separator: 'rgba(60, 60, 67, 0.16)',
  glassFill: 'rgba(255, 255, 255, 0.82)',
  glassFillStrong: 'rgba(255, 255, 255, 0.94)',
  glassRim: 'rgba(255, 255, 255, 0.92)',
  glassRimTop: 'rgba(255, 255, 255, 1)',
  glassOuter: 'rgba(0, 0, 0, 0.08)',
  glassTrack: 'rgba(118, 118, 128, 0.14)',
  text: '#000000',
  textSecondary: '#2C2C30',
  textMuted: '#515155',
  primary: '#007AFF',
  primaryText: '#FFFFFF',
  danger: '#D70015',
  dangerSoft: 'rgba(255, 59, 48, 0.12)',
  success: '#1D7D35',
  successSoft: 'rgba(52, 199, 89, 0.14)',
  warning: '#B25000',
  warningSoft: 'rgba(255, 149, 0, 0.15)',
  info: '#007AFF',
  infoSoft: 'rgba(0, 122, 255, 0.12)',
  badgeBg: 'rgba(118, 118, 128, 0.12)',
  shadow: '#000000',
  tabBar: 'rgba(255, 255, 255, 0.92)',
  overlay: 'rgba(0, 0, 0, 0.36)',
};

/**
 * Authentic Apple iOS 26 OLED / Smoked Liquid Glass Dark Palette.
 * Pitch OLED canvas with specular-rimmed charcoal glass layers.
 */
export const DARK_THEME: ThemePalette = {
  isDark: true,
  bg: '#000000',
  surface: '#1C1C1E',
  surfaceAlt: 'rgba(118, 118, 128, 0.24)',
  surfaceFloating: 'rgba(28, 28, 30, 0.84)',
  border: 'rgba(255, 255, 255, 0.12)',
  separator: 'rgba(84, 84, 88, 0.52)',
  glassFill: 'rgba(28, 28, 30, 0.82)',
  glassFillStrong: 'rgba(28, 28, 30, 0.94)',
  glassRim: 'rgba(255, 255, 255, 0.14)',
  glassRimTop: 'rgba(255, 255, 255, 0.24)',
  glassOuter: 'rgba(255, 255, 255, 0.08)',
  glassTrack: 'rgba(118, 118, 128, 0.28)',
  text: '#FFFFFF',
  textSecondary: 'rgba(235, 235, 245, 0.88)',
  textMuted: 'rgba(235, 235, 245, 0.70)',
  primary: '#0A84FF',
  primaryText: '#FFFFFF',
  danger: '#FF453A',
  dangerSoft: 'rgba(255, 69, 58, 0.18)',
  success: '#30D158',
  successSoft: 'rgba(48, 209, 88, 0.18)',
  warning: '#FF9F0A',
  warningSoft: 'rgba(255, 159, 10, 0.20)',
  info: '#0A84FF',
  infoSoft: 'rgba(10, 132, 255, 0.18)',
  badgeBg: 'rgba(118, 118, 128, 0.24)',
  shadow: '#000000',
  tabBar: 'rgba(22, 22, 24, 0.94)',
  overlay: 'rgba(0, 0, 0, 0.62)',
};

/**
 * Smart POWERGRID voltage color palette with distinct shades so multiple
 * lines at the same voltage remain visually separable on satellite imagery.
 */
export const VOLTAGE_COLOR_PALETTES: Record<VoltageClass, string[]> = {
  HVDC: ['#AF52DE', '#BF5AF2', '#9333EA', '#DA8FFF', '#C026D3', '#7E22CE'],
  '765kV': ['#FF3B30', '#FF453A', '#E11D48', '#FF6961', '#DC2626', '#B91C1C'],
  '400kV': ['#0A84FF', '#007AFF', '#32ADE6', '#5AC8FA', '#2563EB', '#0284C7'],
  '220kV': ['#30D158', '#34C759', '#00C7BE', '#10B981', '#16A34A', '#059669'],
  '132kV': ['#FF9F0A', '#FF9500', '#FFD60A', '#F97316', '#D97706', '#EA580C'],
  OTHER: ['#8E8E93', '#AEAEB2', '#30B0C7', '#5E5CE6', '#A78BFA', '#FF375F'],
};

export const VOLTAGE_FILTERS: { key: 'ALL' | VoltageClass; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'HVDC', label: 'HVDC' },
  { key: '765kV', label: '765kV' },
  { key: '400kV', label: '400kV' },
  { key: '220kV', label: '220kV' },
  { key: '132kV', label: '132kV' },
];

export const PICKER_COLORS = [
  '#FF3B30',
  '#FF375F',
  '#AF52DE',
  '#5E5CE6',
  '#007AFF',
  '#0A84FF',
  '#32ADE6',
  '#34C759',
  '#30B0C7',
  '#FF9500',
  '#FF9F0A',
  '#FFD60A',
];

export function pickVoltageColor(voltageClass: VoltageClass, existingCount: number): string {
  const palette = VOLTAGE_COLOR_PALETTES[voltageClass] ?? VOLTAGE_COLOR_PALETTES.OTHER;
  return palette[existingCount % palette.length];
}

export const PATROL_STATUS_META: Record<
  PatrolStatus,
  { label: string; color: string; bgLight: string; bgDark: string; icon: string }
> = {
  OK: {
    label: 'OK',
    color: '#248A3D',
    bgLight: 'rgba(52, 199, 89, 0.14)',
    bgDark: 'rgba(48, 209, 88, 0.20)',
    icon: 'checkmark-circle',
  },
  'Tripping/Flashover': {
    label: 'Tripping/Flashover',
    color: '#FF3B30',
    bgLight: 'rgba(255, 59, 48, 0.13)',
    bgDark: 'rgba(255, 69, 58, 0.22)',
    icon: 'flash',
  },
  'RoW/Tree': {
    label: 'RoW/Tree',
    color: '#C97A00',
    bgLight: 'rgba(255, 149, 0, 0.14)',
    bgDark: 'rgba(255, 159, 10, 0.22)',
    icon: 'leaf',
  },
  Foundation: {
    label: 'Foundation',
    color: '#8944AB',
    bgLight: 'rgba(175, 82, 222, 0.13)',
    bgDark: 'rgba(191, 90, 242, 0.22)',
    icon: 'construct',
  },
  'Insulator/Hardware': {
    label: 'Insulator/Hardware',
    color: '#D95300',
    bgLight: 'rgba(255, 115, 0, 0.13)',
    bgDark: 'rgba(255, 149, 0, 0.22)',
    icon: 'hardware-chip',
  },
  'Crossing Check': {
    label: 'Crossing Check',
    color: '#007AFF',
    bgLight: 'rgba(0, 122, 255, 0.13)',
    bgDark: 'rgba(10, 132, 255, 0.22)',
    icon: 'warning',
  },
};

/**
 * Returns crisp #000000 or #FFFFFF text guaranteed readable on any badge color.
 */
export function getReadableOnColor(hex: string): '#000000' | '#FFFFFF' {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length !== 6) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return '#FFFFFF';
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.62 ? '#000000' : '#FFFFFF';
}

export const PATROL_STATUS_DARK_TEXT: Record<PatrolStatus, string> = {
  OK: '#30D158',
  'Tripping/Flashover': '#FF6961',
  'RoW/Tree': '#FFD60A',
  Foundation: '#BF5AF2',
  'Insulator/Hardware': '#FF9F0A',
  'Crossing Check': '#64D2FF',
};

export const PATROL_STATUS_LIST: PatrolStatus[] = [
  'OK',
  'Tripping/Flashover',
  'RoW/Tree',
  'Foundation',
  'Insulator/Hardware',
  'Crossing Check',
];
