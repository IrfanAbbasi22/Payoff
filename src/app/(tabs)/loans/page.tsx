'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { LoanCard } from '@/features/loans/components/LoanCard';
import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { EmptyState, Fab, Segmented, Stack, space } from '@/components/ui';

type Filter = 'active' | 'closed' | 'archived';

export default function LoansScreen() {
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const [filter, setFilter] = useState<Filter>('active');
  const shown = useMemo(
    () => loans.filter((l) => l.loan.status === filter).sort((a, b) => b.snapshot.outstanding - a.snapshot.outstanding),
    [loans, filter],
  );
  const counts = useMemo(() => {
    const c = { active: 0, closed: 0, archived: 0 };
    for (const l of loans) c[l.loan.status]++;
    return c;
  }, [loans]);

  return (
    <Page title="Loans" large sync fab={<Fab href={to.newLoan} label="Add loan" />}>
      <Segmented
        label="Loan status"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'active', label: `Active (${counts.active})` },
          { value: 'closed', label: `Closed (${counts.closed})` },
          { value: 'archived', label: `Archived (${counts.archived})` },
        ]}
      />
      {shown.length === 0 ? (
        <EmptyState
          icon={filter === 'active' ? 'wallet' : filter === 'closed' ? 'checkmark-done' : 'archive'}
          title={filter === 'active' ? 'No active loans' : filter === 'closed' ? 'No closed loans yet' : 'Nothing archived'}
          body={
            filter === 'active'
              ? 'Add a loan to start tracking EMIs and your progress.'
              : filter === 'closed'
                ? 'Loans you finish paying off will appear here with their full history.'
                : 'Archived loans are hidden from the dashboard but keep all their records.'
          }
          action={
            filter === 'active' ? (
              <Link href={to.newLoan} className="btn btn-primary">
                Add a loan
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Stack gap={space.md}>
          {shown.map((l) => (
            <LoanCard key={l.loan.id} state={l} asOf={asOf} />
          ))}
        </Stack>
      )}
    </Page>
  );
}
