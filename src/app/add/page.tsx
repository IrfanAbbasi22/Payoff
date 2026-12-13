'use client';

import type { ReactNode } from 'react';

import { to } from '@/config/routes';
import { useNav } from '@/hooks/useNav';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { Card, Divider, Icon, ListRow, SectionHeader, type IconName } from '@/components/ui';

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
  const cashbooks = useAppStore((s) => s.cashbooks);
  const cards = useAppStore((s) => s.cards.cards);
  const oneCard = cards.length === 1 ? cards[0] : undefined;
  // Replace, so "back" from the chosen form returns to where Add was opened from.
  const go = (path: string) => nav.replace(path);
  // One business: straight into its current cycle. Several: pick one first. None: create it.
  const only = cashbooks.length === 1 ? cashbooks[0] : undefined;
  const goCash = (kind: 'in' | 'out') =>
    go(only ? to.newEntry({ cycleId: only.current.cycle.id, kind }) : cashbooks.length > 1 ? to.cashbook : to.newBusiness);
  const cashBody = only ? only.business.name : cashbooks.length > 1 ? 'Choose the business' : 'Create a business first';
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
      <SectionHeader title="Cash book" />
      <Card list>
        <Option icon="add-circle" title="Record income" body={cashBody} onClick={() => goCash('in')} />
        <Divider />
        <Option icon="receipt" title="Record an expense" body={cashBody} onClick={() => goCash('out')} />
      </Card>
      <SectionHeader title="Savings" />
      <Card list>
        <Option icon="add-circle" title="Add money" body="Money kept in a place, for you or someone else" onClick={() => go(to.newMoney({ kind: 'in' }))} />
        <Divider />
        <Option icon="trending-down" title="Take out" body="Money spent or given back" onClick={() => go(to.newMoney({ kind: 'out' }))} />
        <Divider />
        <Option icon="swap-vertical" title="Move" body="From one place or person to another" onClick={() => go(to.newMoney({ kind: 'move' }))} />
      </Card>
      <SectionHeader title="Dues" />
      <Card list>
        <Option icon="add-circle" title="Someone owes me" body="Lent money or bought something for them" onClick={() => go(to.newDue({ direction: 'to_me' }))} />
        <Divider />
        <Option icon="flag" title="I owe someone" body="Money to pay back in one go" onClick={() => go(to.newDue({ direction: 'by_me' }))} />
        <Divider />
        <Option icon="checkmark-circle" title="Record money received or paid" body="Pick the due on the next screen" onClick={() => go(to.dues)} />
      </Card>
      <SectionHeader title="Credit cards" />
      <Card list>
        <Option icon="add-circle" title="Add a card" body="Its limit and what you owe on it now" onClick={() => go(to.newCard)} />
        <Divider />
        <Option
          icon="card"
          title="Update outstanding"
          body={oneCard ? oneCard.name : cards.length > 1 ? 'Pick the card on the next screen' : 'Add a card first'}
          onClick={() => go(oneCard ? to.editCard(oneCard.id) : to.cards)}
          disabled={cards.length === 0}
        />
      </Card>
      <SectionHeader title="Sticky notes" />
      <Card list>
        <Option icon="note" title="New note" body="A quick note in colour" onClick={() => go(to.note())} />
      </Card>
    </Page>
  );
}
