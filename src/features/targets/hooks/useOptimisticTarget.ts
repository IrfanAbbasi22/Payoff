'use client';

import { useCallback, useMemo, useState } from 'react';

import { summarizeTarget } from '@/lib/engine/targets';
import type { ISODate } from '@/types/domain';
import type { Target, TargetDeposit, TargetPause, TargetPayout, TargetSummary } from '@/types/targets';

export interface OptimisticTarget {
  /** The target with any deposits still being saved shown as paid. */
  summary: TargetSummary;
  /** Periods whose save is in flight. */
  saving: ReadonlySet<number>;
  /** Show the period paid at once, then save; on failure the dot goes back and `onError` hears why. */
  markPaid: (seq: number) => Promise<void>;
}

/**
 * "Mark paid" that answers in the same frame: the period shows as paid while
 * the save runs, and goes back if the save fails. The real row replaces the
 * stand-in once the store reloads.
 */
export function useOptimisticTarget({ target, deposits, pauses, payouts, asOf, save, onError }: {
  target: Target;
  deposits: readonly TargetDeposit[];
  pauses: readonly TargetPause[];
  payouts: readonly TargetPayout[];
  asOf: ISODate;
  save: (seq: number) => Promise<void>;
  onError: (error: unknown) => void;
}): OptimisticTarget {
  const [pending, setPending] = useState<ReadonlyMap<number, TargetDeposit>>(new Map());

  const real = useMemo(() => summarizeTarget(target, deposits, pauses, payouts, asOf), [target, deposits, pauses, payouts, asOf]);
  const summary = useMemo(() => {
    if (pending.size === 0) return real;
    const ids = new Set([...pending.values()].map((d) => d.id));
    return summarizeTarget(target, [...deposits.filter((d) => !ids.has(d.id)), ...pending.values()], pauses, payouts, asOf);
  }, [real, pending, target, deposits, pauses, payouts, asOf]);

  const markPaid = useCallback(
    async (seq: number) => {
      const period = summary.periods.find((p) => p.seq === seq);
      if (!period || pending.has(seq)) return;
      const now = new Date().toISOString();
      const standIn: TargetDeposit = {
        id: `${target.id}#${seq}`,
        targetId: target.id,
        seq,
        kind: 'period',
        planned: period.planned,
        amount: period.planned,
        paidOn: asOf,
        source: null,
        note: null,
        createdAt: now,
        updatedAt: now,
      };
      setPending((m) => new Map(m).set(seq, standIn));
      try {
        await save(seq);
      } catch (e) {
        onError(e);
      } finally {
        setPending((m) => {
          const next = new Map(m);
          next.delete(seq);
          return next;
        });
      }
    },
    [summary, pending, target.id, asOf, save, onError],
  );

  return { summary, saving: useMemo(() => new Set(pending.keys()), [pending]), markPaid };
}
