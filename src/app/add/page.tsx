'use client';

import type { ReactNode } from 'react';

import { to } from '@/config/routes';
import { useNav } from '@/hooks/useNav';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { Card, Divider, Icon, ListRow, type IconName } from '@/components/ui';

function Option({ icon, title, body, onClick, disabled }: { icon: IconName; title: string; body: string; onClick: () => void; disabled?: boolean }): ReactNode {
  return (
    <div style={{ opacity: disabled ? 0.5 : 1 }}>
      <ListRow
        onClick={disabled ? undefined : onClick}
        left={
          <span className="empty-icon" style={{ width: 40, height: 40, borderRadius: 20 }}>
            <Icon name={icon} />
          </span>
        }
        title={title}
        subtitle={body}
      />
    </div>
  );
}

export default function AddScreen() {
  const hasActive = useAppStore((s) => s.loans.some((l) => l.loan.status === 'active'));
  const nav = useNav();
  // Replace, so "back" from the chosen form returns to where Add was opened from.
  const go = (path: string) => nav.replace(path);
  return (
    <Page title="Add" back={to.dashboard}>
      <Card list>
        <Option icon="add-circle" title="Add a loan" body="Personal loan, credit card EMI, consumer loan" onClick={() => go(to.newLoan)} />
        <Divider />
        <Option
          icon="checkmark-circle"
          title="Record an EMI payment"
          body={hasActive ? 'Full or partial payment against an EMI' : 'Add a loan first'}
          onClick={() => go(to.newPayment())}
          disabled={!hasActive}
        />
        <Divider />
        <Option
          icon="trending-down"
          title="Record a prepayment"
          body={hasActive ? 'Extra payment toward principal' : 'Add a loan first'}
          onClick={() => go(to.newPrepayment())}
          disabled={!hasActive}
        />
        <Divider />
        <Option icon="calculator" title="Prepayment simulator" body="Compare reducing EMI vs tenure" onClick={() => go(to.simulator)} />
      </Card>
    </Page>
  );
}
