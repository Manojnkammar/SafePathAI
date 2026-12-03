import { Platform } from 'react-native';

export const LIGHT_COLORS = {
  bg: '#FFFFFF',
  bg2: '#F2F2F7',
  panel: '#FFFFFF',
  panel2: '#E5E5EA',
  blue: '#007AFF',
  blueLight: '#007AFF',
  red: '#FF3B30',
  redDark: '#FCE8E7',
  orange: '#FF9500',
  green: '#34C759',
  yellow: '#FFCC00',
  white: '#000000',
  muted: '#666666',
  border: '#D1D1D6',
  tertiaryLabel: '#B3B3B3',
  quaternaryLabel: '#D1D1D1',
} as const;

export const DARK_COLORS = {
  bg: '#000000',
  bg2: '#1C1C1E',
  panel: '#1C1C1E',
  panel2: '#2C2C2E',
  blue: '#0A84FF',
  blueLight: '#0A84FF',
  red: '#FF453A',
  redDark: '#3A1D1D',
  orange: '#FF9F0A',
  green: '#30D158',
  yellow: '#FFD60A',
  white: '#F5F5F7',
  muted: '#999999',
  border: '#38383A',
  tertiaryLabel: '#4D4D4D',
  quaternaryLabel: '#2E2E2E',
} as const;

export type ThemeMode = 'Off' | 'On' | 'System';
export const C: Record<keyof typeof DARK_COLORS, string> = { ...DARK_COLORS };

export function applyColorScheme(mode: ThemeMode, systemDark: boolean) {
  const colors = mode === 'System' ? (systemDark ? DARK_COLORS : LIGHT_COLORS) : mode === 'On' ? DARK_COLORS : LIGHT_COLORS;
  Object.assign(C, colors);
}

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { sm: 8, md: 10, lg: 12, sheet: 18 } as const;
export const TYPE = { caption: 11, bodySmall: 13, body: 15, section: 18, title: 26, brand: 30 } as const;
export const ELEVATION = { none: 0, low: 2, medium: 4 } as const;
export const FONT = Platform.select({ ios: 'System', android: 'Roboto', default: 'sans-serif' });
