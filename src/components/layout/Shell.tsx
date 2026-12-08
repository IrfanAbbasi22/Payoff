'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { to } from '@/config/routes';
import { useNavTracker } from '@/hooks/useNav';
import { Button, Icon, LogoMark, Text, type IconName } from '@/components/ui';
import { DialogHost } from '@/components/ui/dialog';
import { applyUpdate, useUpdateStore } from '@/lib/pwa/serviceWorker';

// The pages in app/(tabs). They get the bottom tab bar on phones.
const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: to.dashboard, label: 'Dashboard', icon: 'pie-chart' },
  { href: to.loans, label: 'Loans', icon: 'wallet' },
  { href: to.calendar, label: 'Calendar', icon: 'calendar' },
  { href: to.payments, label: 'Payments', icon: 'receipt' },
  { href: to.settings, label: 'Settings', icon: 'settings' },
];

const TOOLS: { href: string; label: string; icon: IconName }[] = [
  { href: to.reports, label: 'Reports', icon: 'bar-chart' },
  { href: to.simulator, label: 'Prepayment simulator', icon: 'calculator' },
  { href: to.cashbook, label: 'Cash book', icon: 'receipt' },
  { href: to.savings, label: 'Savings', icon: 'wallet' },
  { href: to.dues, label: 'Dues', icon: 'swap-vertical' },
  { href: to.cards, label: 'Credit cards', icon: 'card' },
];

const strip = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/** Record pages keep the tab bar, with the tab they belong to marked. */
const SECTIONS: { path: string; tab: string }[] = [
  { path: '/loan', tab: to.loans },
  { path: '/payment', tab: to.payments },
  { path: '/prepayment', tab: to.payments },
  { path: '/reports', tab: to.dashboard },
  { path: '/simulator', tab: to.dashboard },
  { path: '/cashbook', tab: to.dashboard },
  { path: '/savings', tab: to.dashboard },
  { path: '/dues', tab: to.dashboard },
  { path: '/cards', tab: to.dashboard },
];
const inside = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/** Forms take the whole screen, so there's no tab to tap away from unsaved input. */
const isForm = (path: string) => path === '/add' || /\/(new|edit|close|correct)$/.test(path);

function UpdateBanner() {
  const waiting = useUpdateStore((s) => s.waiting);
  if (!waiting) return null;
  return (
    <div className="callout" role="status" style={{ background: 'var(--primarySoft)', margin: '8px 16px 0', alignItems: 'center' }}>
      <Icon name="refresh" color="primary" />
      <Text variant="label" style={{ flex: 1 }}>
        A new version of Payoff is ready.
      </Text>
      <Button title="Reload" size="sm" onClick={applyUpdate} />
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  useNavTracker();
  const pathname = strip(usePathname());
  const isTab = TABS.some((t) => strip(t.href) === pathname);
  const active = (href: string) => strip(href) === pathname;
  const section = isTab || isForm(pathname) ? undefined : SECTIONS.find((s) => inside(pathname, s.path))?.tab;
  const showTabs = isTab || section !== undefined;

  return (
    <div className={`shell${showTabs ? ' has-tabs' : ''}`}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <nav className="sidebar" aria-label="Main">
        <Link href={to.dashboard} className="sidebar-brand" aria-label="Payoff, dashboard">
          <span style={{ color: 'var(--gold)' }}>
            <LogoMark size={34} />
          </span>
          Payoff
        </Link>
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className="side-link" aria-current={active(t.href) ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.label}
          </Link>
        ))}
        <div className="sidebar-group">Tools</div>
        {TOOLS.map((t) => (
          <Link key={t.href} href={t.href} className="side-link" aria-current={active(t.href) ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="main">
        <UpdateBanner />
        {children}
      </div>
      {showTabs ? (
        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`tab${section === t.href ? ' in-section' : ''}`}
              aria-current={active(t.href) ? 'page' : section === t.href ? 'true' : undefined}
            >
              <Icon name={t.icon} size={22} strokeWidth={active(t.href) || section === t.href ? 2.3 : 1.8} />
              <span className="tab-label">{t.label}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      <DialogHost />
    </div>
  );
}
