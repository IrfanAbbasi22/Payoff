'use client';

import { useMemo } from 'react';

import { useAppStore } from '@/hooks/useAppStore';
import { formatINR } from '@/utils/format';
import type { DebtOption } from '../components/TargetForm';

/** What a target can save for: open "You owe" entries and active loans, with what is left on each. */
export function useDebtOptions(keep?: string): DebtOption[] {
  const byMe = useAppStore((s) => s.dues.summary.byMe.items);
  const loans = useAppStore((s) => s.loans);
  return useMemo(() => {
    const options: DebtOption[] = [
      ...byMe.map((d) => ({ value: `due:${d.due.id}`, label: `${d.due.personName}, ${formatINR(d.left)} left` })),
      ...loans.filter((l) => l.loan.status === 'active').map((l) => ({ value: `loan:${l.loan.id}`, label: `${l.loan.name} loan, ${formatINR(l.snapshot.outstanding)} left` })),
    ];
    // Keep the current link selectable even if that debt is now settled or closed.
    if (keep && !options.some((o) => o.value === keep)) options.push({ value: keep, label: 'Current link (settled or closed)' });
    return options;
  }, [byMe, loans, keep]);
}
