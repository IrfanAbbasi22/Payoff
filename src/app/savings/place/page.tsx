'use client';

import Link from 'next/link';
import { useState } from 'react';

import { to } from '@/config/routes';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { HistoryList } from '@/features/savings/components/HistoryList';
import { NameEditor } from '@/features/savings/components/NameEditor';
import { deletePlace, renamePlace } from '@/features/savings/services/savingsService';
import { historyItems } from '@/features/savings/utils/savings';
import { formatINR } from '@/utils/format';
import { Alert, Amount, Card, Divider, EmptyState, ListRow, SectionHeader, Stack, Text, space } from '@/components/ui';

export default function PlaceScreen() {
  const id = useParam('id');
  const savings = useAppStore((s) => s.savings);
  const nav = useNav();
  const [editing, setEditing] = useState(false);
  const summary = savings.summary.byPlace.find((p) => p.place.id === id);
  if (!id || !summary) {
    return (
      <Page title="Savings" back={to.savings}>
        <EmptyState icon="alert-circle" title="Place not found" body="It may have been deleted." />
      </Page>
    );
  }
  const { place } = summary;
  const confirmDelete = () =>
    Alert.alert(`Delete ${place.name}?`, 'The place is removed from the list.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void mutate((ctx) => deletePlace(ctx, place.id))
            .then(() => nav.replace(to.savings))
            .catch((e: unknown) => Alert.alert(`${place.name} can't be deleted yet`, e instanceof Error ? e.message : String(e))),
      },
    ]);

  return (
    <Page title={place.name} back={to.savings} actions={<HeaderAction label={editing ? 'Done' : 'Edit'} ariaLabel="Rename or delete" onClick={() => setEditing((e) => !e)} />}>
      {editing ? (
        <NameEditor name={place.name} deleteLabel="Delete place" onSave={(name) => mutate((ctx) => renamePlace(ctx, place.id, name))} onDelete={confirmDelete} onDone={() => setEditing(false)} />
      ) : null}
      <section className="hero" aria-label={`Money in the ${place.name}`}>
        <Stack gap={6}>
          <Amount paise={summary.total} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted">
            {summary.people.length === 0 ? `in the ${place.name}. It's empty.` : `in the ${place.name}. This is what should be there.`}
          </Text>
        </Stack>
      </section>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: space.sm }}>
        <Link href={to.newMoney({ kind: 'in', placeId: place.id })} className="btn btn-primary btn-sm">
          Add money
        </Link>
        <Link href={to.newMoney({ kind: 'out', placeId: place.id })} className="btn btn-secondary btn-sm">
          Take out
        </Link>
        <Link href={to.newMoney({ kind: 'move', placeId: place.id })} className="btn btn-secondary btn-sm">
          Move
        </Link>
      </div>

      {summary.people.length > 0 ? (
        <>
          <SectionHeader title="Whose money" />
          <Card list>
            {summary.people.map((h, i) => (
              <div key={h.item.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  href={to.person(h.item.id)}
                  title={h.item.name}
                  right={
                    <Text variant="bodyStrong" numeric>
                      {formatINR(h.balance)}
                    </Text>
                  }
                />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="History" />
      <HistoryList items={historyItems(savings.entries, { placeId: place.id })} savings={savings} context={{ placeId: place.id }} />
    </Page>
  );
}
