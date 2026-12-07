'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

import { useNav } from '@/hooks/useNav';
import { Icon } from '@/components/ui';
import { SyncPill } from '@/features/sync/components/SyncPill';

// The path of the page shown last, so focus moves only on an actual navigation.
let lastPath: string | null = null;

/**
 * One screen: sticky header (back button, title, actions) and the page body.
 * `back` is where the back button goes when there's no in-app history (the
 * page was opened directly, e.g. from a home-screen shortcut).
 */
export function Page({ title, back, actions, children, fab, large, sync }: {
  title: string;
  back?: string;
  actions?: ReactNode;
  children: ReactNode;
  fab?: ReactNode;
  /** Large title, for the main tabs. */
  large?: boolean;
  /** Show the Google Drive status in the header. */
  sync?: boolean;
}) {
  const nav = useNav();
  const pathname = usePathname();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // After navigating, start screen readers at the new page's title.
  useEffect(() => {
    if (lastPath !== null && lastPath !== pathname) titleRef.current?.focus({ preventScroll: true });
    lastPath = pathname;
  }, [pathname]);
  useEffect(() => {
    document.title = title === 'Payoff' ? 'Payoff' : `${title} – Payoff`;
  }, [title]);
  return (
    <>
      <header className="header">
        <div className="header-inner">
          {back !== undefined ? (
            <button type="button" className="icon-btn" onClick={() => nav.back(back)} aria-label="Back">
              <Icon name="chevron-back" size={24} />
            </button>
          ) : null}
          <h1 ref={titleRef} tabIndex={-1} className={`header-title${large ? ' large' : ''}`}>
            {title}
          </h1>
          {sync ? <SyncPill /> : null}
          {actions}
        </div>
      </header>
      <main className="page" id="main" tabIndex={-1}>
        {children}
      </main>
      {fab}
    </>
  );
}

/** A text button for the header's right side, e.g. "Edit". */
export function HeaderAction({ label, onClick, ariaLabel }: { label: string; onClick: () => void; ariaLabel?: string }) {
  return (
    <button type="button" className="icon-btn" onClick={onClick} aria-label={ariaLabel}>
      {label}
    </button>
  );
}
