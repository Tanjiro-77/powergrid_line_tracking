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
  bg: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceAlt: '#E2E8F0',
  surfaceFloating: 'rgba(255, 255, 255, 0.96)',
  border: '#CBD5E1',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#0284C7',
  primaryText: '#FFFFFF',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  success: '#059669',
  successSoft: '#D1FAE5',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  info: '#2563EB',
  infoSoft: '#DBEAFE',
  badgeBg: '#E2E8F0',
  shadow: '#0F172A',
  tabBar: '#FFFFFF',
  overlay: 'rgba(15, 23, 42, 0.5)',
};

export const DARK_THEME: ThemePalette = {
  isDark: true,
  bg: '#0B1220',
  surface: '#111C30',
  surfaceAlt: '#1E293B',
  surfaceFloating: 'rgba(15, 23, 42, 0.94)',
  border: '#334155',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  primary: '#38BDF8',
  primaryText: '#082F49',
  danger: '#F87171',
  dangerSoft: 'rgba(220, 38, 38, 0.22)',
  success: '#34D399',
  successSoft: 'rgba(5, 150, 105, 0.22)',
  warning: '#FBBF24',
  warningSoft: 'rgba(217, 119, 6, 0.22)',
  info: '#60A5FA',
  infoSoft: 'rgba(37, 99, 235, 0.24)',
  badgeBg: '#1E293B',
  shadow: '#000000',
  tabBar: '#0F172A',
  overlay: 'rgba(2, 6, 23, 0.72)',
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
