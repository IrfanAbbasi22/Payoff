import type { Metadata, Viewport } from 'next';
import { Anek_Latin } from 'next/font/google';
import { Suspense, type ReactNode } from 'react';

import { App } from '@/components/layout/App';
import { Boot } from '@/components/layout/Boot';
import { PAPER } from '@/components/ui/theme';
import './globals.css';

// Anek Latin (Ek Type, Mumbai): one family, used at two widths. The width axis
// gives the big amounts and titles their expanded cut; latin-ext carries ₹.
const anek = Anek_Latin({
  subsets: ['latin', 'latin-ext'],
  axes: ['wdth'],
  display: 'swap',
  variable: '--font-anek',
});

export const metadata: Metadata = {
  title: 'Payoff',
  description: 'Every EMI, stamped paid. Track loans, EMIs and prepayments; your data stays in your own Google Drive.',
  applicationName: 'Payoff',
  appleWebApp: { capable: true, title: 'Payoff', statusBarStyle: 'default' },
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: PAPER.light },
    { media: '(prefers-color-scheme: dark)', color: PAPER.dark },
  ],
};

// Runs before the first paint so a dark-mode user never sees a white flash.
const THEME_SCRIPT = `try{var p=localStorage.getItem('payoff.theme')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={anek.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Everything below needs the browser (local database, Google sign-in), so the static HTML is just the loading screen. */}
        <Suspense fallback={<Boot />}>
          <App>{children}</App>
        </Suspense>
      </body>
    </html>
  );
}
