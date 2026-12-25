'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { to } from '@/config/routes';
import { useNavTracker } from '@/hooks/useNav';
import { Button, Icon, LogoMark, Text } from '@/components/ui';
import { DialogHost } from '@/components/ui/dialog';
import { ToastHost } from '@/components/ui/toast';
import { applyUpdate, useUpdateStore } from '@/lib/pwa/serviceWorker';
import { SIDEBAR, TABS, strip, tabFor } from './nav';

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
  const active = (href: string) => strip(href) === pathname;
  // The tab marked in the bottom bar: the page itself, or the tab a record page belongs to.
  const tab = tabFor(pathname);
  const showTabs = tab !== undefined;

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
        {SIDEBAR.main.map((t) => (
          <Link key={t.href} href={t.href} className="side-link" aria-current={active(t.href) ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.label}
          </Link>
        ))}
        <div className="sidebar-group">Tools</div>
        {SIDEBAR.tools.map((t) => (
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
              className={`tab${tab === t.href && !active(t.href) ? ' in-section' : ''}`}
              aria-current={active(t.href) ? 'page' : tab === t.href ? 'true' : undefined}
            >
              <Icon name={t.icon} size={22} strokeWidth={tab === t.href ? 2.3 : 1.8} />
              <span className="tab-label">{t.label}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      <DialogHost />
      <ToastHost />
    </div>
  );
}
