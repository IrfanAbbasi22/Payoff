'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { TargetForm } from '@/features/targets/components/TargetForm';
import { useDebtOptions } from '@/features/targets/hooks/useDebtOptions';
import { updateTarget } from '@/features/targets/services/targetsService';
import { toFormValues } from '@/features/targets/utils/form';
import { EmptyState, Toast } from '@/components/ui';

export default function EditTargetScreen() {
  const id = useParam('id');
  const state = useAppStore((s) => s.targets);
  const cap = useAppStore((s) => s.settings.targetMonthlyCap);
  const setSetting = useAppStore((s) => s.setSetting);
  const nav = useNav();
  const target = state.targets.find((t) => t.id === id);
  const link = target?.allocDueId ? `due:${target.allocDueId}` : target?.allocLoanId ? `loan:${target.allocLoanId}` : undefined;
  const debts = useDebtOptions(link);
  if (!target || !id) {
    return (
      <Page title="Edit target" back={to.targets}>
        <EmptyState icon="alert-circle" title="Not found" body="It may have been deleted." />
      </Page>
    );
  }
  const recorded = state.deposits.some((d) => d.targetId === id && d.seq !== null);
  return (
    <Page title="Edit target" back={to.target(id)}>
      <TargetForm
        initial={toFormValues(target, cap)}
        startAtDetails
        fixedStart={recorded}
        debts={debts}
        submitLabel="Save"
        onSubmit={async (input, monthlyCap) => {
          await mutate((ctx) => updateTarget(ctx, id, input));
          if (monthlyCap !== cap) await setSetting('targetMonthlyCap', monthlyCap);
          Toast.show('Saved');
          nav.back(to.target(id));
        }}
      />
    </Page>
  );
}
