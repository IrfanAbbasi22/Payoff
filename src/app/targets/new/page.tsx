'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { TargetForm } from '@/features/targets/components/TargetForm';
import { useDebtOptions } from '@/features/targets/hooks/useDebtOptions';
import { createTarget } from '@/features/targets/services/targetsService';
import { emptyFormValues, toFormValues } from '@/features/targets/utils/form';
import { isPreset, presetInput } from '@/features/targets/utils/targets';
import { Toast } from '@/components/ui';

export default function NewTargetScreen() {
  const preset = useParam('preset');
  const asOf = useAppStore((s) => s.asOf);
  const cap = useAppStore((s) => s.settings.targetMonthlyCap);
  const setSetting = useAppStore((s) => s.setSetting);
  const debts = useDebtOptions();
  const nav = useNav();
  const fromPreset = isPreset(preset);
  const initial = fromPreset ? toFormValues(presetInput(preset, asOf), cap) : { ...emptyFormValues(asOf), monthlyCap: cap ? String(cap / 100) : '' };
  return (
    <Page title="New savings target" back={to.targets}>
      <TargetForm
        key={preset ?? 'blank'}
        initial={initial}
        startAtDetails={fromPreset}
        debts={debts}
        submitLabel="Create target"
        onSubmit={async (input, monthlyCap) => {
          const id = await mutate((ctx) => createTarget(ctx, input));
          if (monthlyCap !== cap) await setSetting('targetMonthlyCap', monthlyCap);
          Toast.show('Target created');
          nav.replace(to.target(id));
        }}
      />
    </Page>
  );
}
