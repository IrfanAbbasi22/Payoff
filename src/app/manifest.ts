import type { MetadataRoute } from 'next';

import { PAPER } from '@/components/ui/theme';

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export const dynamic = 'force-static';

/** Web app manifest: lets phones and desktop browsers install Payoff to the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${base}/`,
    name: 'Payoff',
    short_name: 'Payoff',
    description: 'Every EMI, stamped paid. Track loans, EMIs and prepayments.',
    start_url: `${base}/`,
    scope: `${base}/`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: PAPER.light,
    theme_color: PAPER.light,
    categories: ['finance', 'productivity'],
    // "any" icons are a rounded tile, shown as is on desktop. The maskable one
    // fills the square so Android can crop it to its own shape.
    icons: [
      { src: `${base}/icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${base}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${base}/icons/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Record EMI payment', url: `${base}/payment/new/`, icons: [{ src: `${base}/icons/icon-192.png`, sizes: '192x192' }] },
      { name: 'Add loan', url: `${base}/loan/new/`, icons: [{ src: `${base}/icons/icon-192.png`, sizes: '192x192' }] },
    ],
  };
}
