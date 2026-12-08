'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { CardForm, cardToForm } from '@/features/cards/components/CardForm';
import { deleteCard, updateCard } from '@/features/cards/services/cardsService';
import { Alert, Button, EmptyState } from '@/components/ui';

export default function EditCardScreen() {
  const id = useParam('id');
  const card = useAppStore((s) => s.cards.cards.find((c) => c.id === id));
  const nav = useNav();
  if (!card) {
    return (
      <Page title="Credit cards" back={to.cards}>
        <EmptyState icon="alert-circle" title="Not found" body="It may have been deleted." />
      </Page>
    );
  }
  const confirmDelete = () =>
    Alert.alert('Delete this card?', 'Its limit and outstanding are removed from Payoff.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deleteCard(ctx, card.id)).then(() => nav.back(to.cards)) },
    ]);
  return (
    <Page title={card.name} back={to.cards}>
      <CardForm
        key={card.id}
        initial={cardToForm(card)}
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await mutate((ctx) => updateCard(ctx, card.id, input));
          nav.back(to.cards);
        }}
      />
      <Button title="Delete card" variant="ghost" onClick={confirmDelete} />
    </Page>
  );
}
