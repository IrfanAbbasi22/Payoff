'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { emptyMoneyForm, MoneyForm, type MoneyKind } from '@/features/savings/components/MoneyForm';
import { saveMoney } from '@/features/savings/services/savingsService';

const TITLE: Record<MoneyKind, string> = { in: 'Add money', out: 'Take out', move: 'Move money' };

export default function NewMoneyScreen() {
  const kindParam = useParam('kind');
  const kind: MoneyKind = kindParam === 'out' || kindParam === 'move' ? kindParam : 'in';
  const personId = useParam('personId');
  const placeId = useParam('placeId');
  const savings = useAppStore((s) => s.savings);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const back = personId ? to.person(personId) : placeId ? to.place(placeId) : to.savings;
  return (
    <Page title={TITLE[kind]} back={back}>
      <MoneyForm
        initial={emptyMoneyForm(kind, asOf, savings, { personId, placeId })}
        savings={savings}
        today={asOf}
        submitLabel="Save"
        onSubmit={async (input) => {
          await mutate((ctx) => saveMoney(ctx, input));
          nav.back(back);
        }}
      />
    </Page>
  );
}
