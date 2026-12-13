import type { ColorKey } from './theme';

/** Line icons on a 24×24 grid, drawn with the current text colour. */
const PATHS = {
  'chevron-back': 'M15 18l-6-6 6-6',
  'chevron-forward': 'M9 18l6-6-6-6',
  add: 'M12 5v14M5 12h14',
  close: 'M18 6L6 18M6 6l12 12',
  'pie-chart': 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5a9 9 0 0 1 5.5 5.5H15z',
  wallet: 'M5.5 5h13A2.5 2.5 0 0 1 21 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10A2.5 2.5 0 0 1 5.5 5zM21 10h-4.5a2.5 2.5 0 0 0 0 5H21M6 5l9-2.5 1 2.5',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  settings: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM9 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM17 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  'information-circle': 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v5M12 8h.01',
  warning: 'M12 3.5l9.5 16.5h-19zM12 10v4M12 17h.01',
  'alert-circle': 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7.5v5M12 16h.01',
  'checkmark-circle': 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8 12.5l2.5 2.5L16 9.5',
  'add-circle': 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 8v8M8 12h8',
  checkmark: 'M5 12.5l4.5 4.5L19 7.5',
  time: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7.5V12l3 2',
  'checkmark-done': 'M2 13l4 4 8-9M10 15.5l1.5 1.5 8-9',
  'trending-down': 'M3 7l6 6 4-4 8 8M21 11v6h-6',
  calculator: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01',
  'bar-chart': 'M4 20h16M7 16v-5M12 16V6M17 16V9',
  archive: 'M4 4h16a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  create: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  ellipse: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  'swap-vertical': 'M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4',
  card: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M7 15h4',
  grid: 'M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
  repeat: 'M17 3l3 3-3 3M4 12V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 12v3a3 3 0 0 1-3 3H4',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  cloud: 'M7 19h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 4.75 4.75 0 0 0 7 19z',
  'cloud-done': 'M7 19h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 4.75 4.75 0 0 0 7 19zM9.5 14l2 2 3.5-3.5',
  'cloud-upload': 'M7 19h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 4.75 4.75 0 0 0 7 19zM12 17v-5M9.5 14.5L12 12l2.5 2.5',
  'cloud-alert': 'M7 19h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 4.75 4.75 0 0 0 7 19zM12 11.5v3M12 16.8h.01',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  bold: 'M7 5h5.5a3.5 3.5 0 0 1 0 7H7zM7 12h6.5a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M11 5h7M6 19h7M15 5l-6 14',
  strikethrough: 'M5 12h14M16 7a4 3 0 0 0-4-2c-2.2 0-4 1.2-4 3 0 1 .5 1.8 1.5 2.4M8 17a4 3 0 0 0 4 2c2.2 0 4-1.2 4-3 0-.6-.2-1.1-.5-1.5',
  note: 'M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM20 14h-5a1 1 0 0 0-1 1v5',
  pin: 'M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  list: 'M10 6h10M10 12h10M10 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  'list-numbered': 'M11 6h9M11 12h9M11 18h9M4 4.5L5.5 4v5M4 9h3M4 14.8a1.6 1.6 0 0 1 3 .6c0 1.4-3 2.1-3 3.6h3',
  logo: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM8.5 12.3l2.4 2.4 4.7-5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, color, strokeWidth = 2 }: { name: IconName; size?: number; color?: ColorKey; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ color: color ? `var(--${color})` : undefined, flexShrink: 0, display: 'block' }}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

// The seal's geometry. The app icons in public/icons and src/app are rendered
// from these same shapes, so change them together.
const SEAL_RING =
  'M56.75 15.86A29.55 29.55 0 0 0 26.41 2.98L27.46 7.16A25.25 25.25 0 0 1 53.02 18.01ZM23.31 3.76A29.55 29.55 0 0 0 2.57 29.37L6.87 29.52A25.25 25.25 0 0 1 24.35 7.94ZM2.46 32.57A29.55 29.55 0 0 0 9.66 51.35L12.76 48.35A25.25 25.25 0 0 1 6.76 32.72ZM11.89 53.65A29.55 29.55 0 0 0 49.74 55.63L46.97 52.33A25.25 25.25 0 0 1 14.98 50.66ZM52.19 53.57A29.55 29.55 0 0 0 58.35 18.63L54.62 20.79A25.25 25.25 0 0 1 49.42 50.28Z';
/** The ₹'s two bars and its leg. */
const RUPEE_FILL = 'M22.28 18.4L43.42 18.4L42.12 21.8L20.98 21.8ZM22.28 24.8L43.42 24.8L42.12 28.2L20.98 28.2ZM22.6 32.5L24.43 32.5L39.33 47.4L33.87 47.4L22.6 36.13Z';
/** The ₹'s bowl, a centre line stroked 4.2 wide. */
const RUPEE_BOWL = 'M23 34.2H30A6 7.05 0 0 0 30 20.1';

/**
 * The Payoff mark: a round rubber stamp around a ₹. The outer ring has small
 * gaps like an uneven ink impression. Drawn in the current text colour.
 * Filled shapes carry a thin same-colour stroke that softens their corners.
 */
export function LogoMark({ size = 32, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" style={{ display: 'block', flexShrink: 0 }}>
      <g fill="currentColor" stroke="currentColor" strokeLinejoin="round">
        <path d={SEAL_RING} strokeWidth="0.8" />
        <circle cx="32" cy="32" r="21.8" fill="none" strokeWidth="2.3" />
        <path d={RUPEE_FILL} strokeWidth="0.8" />
        <path d={RUPEE_BOWL} fill="none" strokeWidth="4.2" />
      </g>
    </svg>
  );
}
