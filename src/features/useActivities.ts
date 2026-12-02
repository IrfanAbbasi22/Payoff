import { useEffect, useState } from 'react';

import { activitiesRepo, type Activity } from '../db/repositories/activities';
import { useAppStore } from '../stores/appStore';

/** Activity timeline for a loan; reloads whenever app data is refreshed. */
export function useActivities(loanId: string | undefined): Activity[] {
  const ctx = useAppStore((s) => s.ctx);
  const loans = useAppStore((s) => s.loans);
  const [items, setItems] = useState<Activity[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!ctx || !loanId) return;
    void activitiesRepo.listForLoan(ctx.db, loanId).then((rows) => {
      if (!cancelled) setItems(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [ctx, loanId, loans]);
  return items;
}
