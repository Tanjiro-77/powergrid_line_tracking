import { PatrolStatus, VoltageClass } from '@/src/types/grid';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemePalette {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceFloating: string;
  border: string;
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

export const LIGHT_THEME: ThemePalette = {
  isDark: false,
  bg: '#EFF2F6',
  surface: 'rgba(255, 255, 255, 0.86)',
  surfaceAlt: 'rgba(229, 234, 241, 0.88)',
  surfaceFloating: 'rgba(255, 255, 255, 0.88)',
  border: 'rgba(255, 255, 255, 0.92)',
  text: '#0B0F17',
  textSecondary: '#3C4657',
  textMuted: '#687385',
  primary: '#007AFF',
  primaryText: '#FFFFFF',
  danger: '#FF3B30',
  dangerSoft: 'rgba(255, 59, 48, 0.12)',
  success: '#34C759',
  successSoft: 'rgba(52, 199, 89, 0.13)',
  warning: '#FF9500',
  warningSoft: 'rgba(255, 149, 0, 0.14)',
  info: '#007AFF',
  infoSoft: 'rgba(0, 122, 255, 0.12)',
  badgeBg: 'rgba(229, 234, 241, 0.90)',
  shadow: '#0B0F17',
  tabBar: 'rgba(255, 255, 255, 0.92)',
  overlay: 'rgba(11, 15, 23, 0.44)',
};

export const DARK_THEME: ThemePalette = {
  isDark: true,
  bg: '#080B10',
  surface: 'rgba(22, 27, 36, 0.86)',
  surfaceAlt: 'rgba(34, 41, 54, 0.88)',
  surfaceFloating: 'rgba(20, 25, 34, 0.88)',
  border: 'rgba(255, 255, 255, 0.13)',
  text: '#F5F7FA',
  textSecondary: '#C7CFDC',
  textMuted: '#8B96A8',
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
  badgeBg: 'rgba(34, 41, 54, 0.90)',
  shadow: '#000000',
  tabBar: 'rgba(16, 20, 28, 0.94)',
  overlay: 'rgba(0, 0, 0, 0.62)',
};

/**
 * Smart POWERGRID voltage color palette with distinct shades so multiple
 * lines at the same voltage remain visually separable on satellite imagery.
 */
export const VOLTAGE_COLOR_PALETTES: Record<VoltageClass, string[]> = {
  HVDC: ['#A855F7', '#D946EF', '#9333EA', '#E879F9', '#C026D3', '#7E22CE'],
  '765kV': ['#EF4444', '#F43F5E', '#DC2626', '#FB7185', '#E11D48', '#B91C1C'],
  '400kV': ['#0EA5E9', '#3B82F6', '#06B6D4', '#38BDF8', '#2563EB', '#0284C7'],
  '220kV': ['#10B981', '#22C55E', '#14B8A6', '#34D399', '#16A34A', '#059669'],
  '132kV': ['#F59E0B', '#F97316', '#EAB308', '#FB923C', '#D97706', '#EA580C'],
  OTHER: ['#64748B', '#94A3B8', '#0F766E', '#6366F1', '#8B5CF6', '#EC4899'],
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
  '#EF4444',
  '#F43F5E',
  '#A855F7',
  '#D946EF',
  '#0EA5E9',
  '#2563EB',
  '#06B6D4',
  '#10B981',
  '#16A34A',
  '#F59E0B',
  '#F97316',
  '#EAB308',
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
    color: '#059669',
    bgLight: '#D1FAE5',
    bgDark: 'rgba(5, 150, 105, 0.25)',
    icon: 'checkmark-circle',
  },
  'Tripping/Flashover': {
    label: 'Tripping/Flashover',
    color: '#DC2626',
    bgLight: '#FEE2E2',
    bgDark: 'rgba(220, 38, 38, 0.28)',
    icon: 'flash',
  },
  'RoW/Tree': {
    label: 'RoW/Tree',
    color: '#D97706',
    bgLight: '#FEF3C7',
    bgDark: 'rgba(217, 119, 6, 0.28)',
    icon: 'leaf',
  },
  Foundation: {
    label: 'Foundation',
    color: '#7C3AED',
    bgLight: '#EDE9FE',
    bgDark: 'rgba(124, 58, 237, 0.28)',
    icon: 'construct',
  },
  'Insulator/Hardware': {
    label: 'Insulator/Hardware',
    color: '#EA580C',
    bgLight: '#FFEDD5',
    bgDark: 'rgba(234, 88, 12, 0.28)',
    icon: 'hardware-chip',
  },
  'Crossing Check': {
    label: 'Crossing Check',
    color: '#0284C7',
    bgLight: '#E0F2FE',
    bgDark: 'rgba(2, 132, 199, 0.28)',
    icon: 'warning',
  },
};

export const PATROL_STATUS_LIST: PatrolStatus[] = [
  'OK',
  'Tripping/Flashover',
  'RoW/Tree',
  'Foundation',
  'Insulator/Hardware',
  'Crossing Check',
];
