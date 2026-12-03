/**
 * Design tokens for TypeScript. The values live as CSS custom properties in
 * src/app/globals.css (light and dark), so components refer to them by name
 * and switching theme is just a `data-theme` attribute on <html>.
 *
 * The look, "passbook navy": a passbook's navy cover, trust blue for every
 * action and progress mark, and gold for the brand mark only.
 */
export const PALETTE_KEYS = [
  'background',
  'surface',
  'surfaceAlt',
  'border',
  'borderStrong',
  /** 3:1 boundary for inputs and unpaid EMI rings. */
  'control',
  'text',
  'textMuted',
  'textFaint',
  'primary',
  'primarySoft',
  'onPrimary',
  /** Brand mark only. */
  'gold',
  'success',
  'successSoft',
  'warning',
  'warningSoft',
  'danger',
  'dangerSoft',
  'info',
  'infoSoft',
  'overlay',
  // The dashboard's passbook-cover block.
  'hero',
  'onHero',
  'onHeroMuted',
  'heroAccent',
  'heroTrack',
  // Status marks (dots, strip cells). Never used for a data series.
  'statusGood',
  'statusWarning',
  'statusCritical',
  'statusNeutral',
] as const;

export type ColorKey = (typeof PALETTE_KEYS)[number];

export type Palette = Record<ColorKey, string> & {
  /**
   * Categorical series for charts, in this fixed order (validated for colour
   * vision deficiency in both themes). Give each loan a slot by a stable order,
   * never by its rank, so a loan keeps its colour.
   */
  chart: readonly string[];
};

const colors = Object.fromEntries(PALETTE_KEYS.map((k) => [k, `var(--${k})`])) as Record<ColorKey, string>;

export const palette: Palette = {
  ...colors,
  chart: Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`),
};

/** CSS colour for a token, e.g. color('primary') -> 'var(--primary)'. */
export function color(key: ColorKey): string {
  return colors[key];
}

/** Colours as CSS variables; usable in any `style` prop, including SVG. */
export function useColors(): Palette {
  return palette;
}

/** Page colour per theme, for the browser chrome (theme-color) and the manifest. */
export const PAPER = { light: '#f4f6fa', dark: '#0b1222' } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

export type TypeVariant = 'hero' | 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'label' | 'caption' | 'overline';

export const THEME_STORAGE_KEY = 'payoff.theme';
