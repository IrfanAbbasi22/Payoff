'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate } from '@/hooks/useAppStore';
import { useNav } from '@/hooks/useNav';
import { CardForm, emptyCardForm } from '@/features/cards/components/CardForm';
import { createCard } from '@/features/cards/services/cardsService';

export default function NewCardScreen() {
  const nav = useNav();
  return (
    <Page title="Add a card" back={to.cards}>
      <CardForm
        initial={emptyCardForm()}
        submitLabel="Save"
        onSubmit={async (input) => {
          await mutate((ctx) => createCard(ctx, input));
          nav.back(to.cards);
        }}
      />
    </Page>
  );
}
