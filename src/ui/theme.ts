import { createContext, useContext } from 'react';

/** Design tokens. Every colour, space and radius in the app comes from here. */
export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  /** Categorical series for charts, in order. */
  chart: readonly string[];
  overlay: string;
}

const light: Palette = {
  background: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF1F4',
  border: '#E3E7EC',
  borderStrong: '#CBD2DA',
  text: '#0E1726',
  textMuted: '#5B6778',
  textFaint: '#8A95A5',
  primary: '#0B7A6B',
  primarySoft: '#DDF2EE',
  onPrimary: '#FFFFFF',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  danger: '#C62828',
  dangerSoft: '#FDE4E4',
  info: '#2563EB',
  infoSoft: '#DBEAFE',
  chart: ['#0B7A6B', '#2563EB', '#D97706', '#9333EA', '#DB2777', '#0891B2', '#65A30D', '#64748B'],
  overlay: 'rgba(14, 23, 38, 0.45)',
};

const dark: Palette = {
  background: '#0A0E13',
  surface: '#121821',
  surfaceAlt: '#19212C',
  border: '#222C38',
  borderStrong: '#334051',
  text: '#E8EDF2',
  textMuted: '#9AA6B5',
  textFaint: '#6B7787',
  primary: '#2CC5AE',
  primarySoft: '#0F2E2A',
  onPrimary: '#04110F',
  success: '#4ADE80',
  successSoft: '#10291A',
  warning: '#FBBF24',
  warningSoft: '#2E2410',
  danger: '#F87171',
  dangerSoft: '#341717',
  info: '#60A5FA',
  infoSoft: '#132339',
  chart: ['#2CC5AE', '#60A5FA', '#FBBF24', '#C084FC', '#F472B6', '#22D3EE', '#A3E635', '#94A3B8'],
  overlay: 'rgba(0, 0, 0, 0.6)',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

export const type = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const, letterSpacing: 0.6, textTransform: 'uppercase' as const },
};

export type TypeVariant = keyof typeof type;

export interface Theme {
  scheme: 'light' | 'dark';
  colors: Palette;
}

export const themes: Record<'light' | 'dark', Theme> = {
  light: { scheme: 'light', colors: light },
  dark: { scheme: 'dark', colors: dark },
};

export const ThemeContext = createContext<Theme>(themes.light);

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export function useColors(): Palette {
  return useContext(ThemeContext).colors;
}
