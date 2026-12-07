'use client';

import Link from 'next/link';
import { useState } from 'react';

import { to } from '@/config/routes';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { HistoryList } from '@/features/savings/components/HistoryList';
import { NameEditor } from '@/features/savings/components/NameEditor';
import { deletePerson, renamePerson } from '@/features/savings/services/savingsService';
import { historyItems } from '@/features/savings/utils/savings';
import { formatINR } from '@/utils/format';
import { Alert, Amount, Card, Divider, EmptyState, ListRow, SectionHeader, Stack, Text, space } from '@/components/ui';

export default function PersonScreen() {
  const id = useParam('id');
  const savings = useAppStore((s) => s.savings);
  const nav = useNav();
  const [editing, setEditing] = useState(false);
  const summary = savings.summary.byPerson.find((p) => p.person.id === id);
  if (!id || !summary) {
    return (
      <Page title="Savings" back={to.savings}>
        <EmptyState icon="alert-circle" title="Person not found" body="They may have been deleted." />
      </Page>
    );
  }
  const { person } = summary;
  const confirmDelete = () =>
    Alert.alert(`Delete ${person.name}?`, `Every entry of ${person.name}'s money is removed for good, including moves with other people.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deletePerson(ctx, person.id)).then(() => nav.replace(to.savings)) },
    ]);

  return (
    <Page title={person.name} back={to.savings} actions={<HeaderAction label={editing ? 'Done' : 'Edit'} ariaLabel="Rename or delete" onClick={() => setEditing((e) => !e)} />}>
      {editing ? (
        <NameEditor name={person.name} deleteLabel="Delete person" onSave={(name) => mutate((ctx) => renamePerson(ctx, person.id, name))} onDelete={confirmDelete} onDone={() => setEditing(false)} />
      ) : null}
      <section className="hero" aria-label={`${person.name}'s money`}>
        <Stack gap={6}>
          <Amount paise={summary.total} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted">
            {`of ${person.name}'s money, in ${summary.places.length === 1 ? '1 place' : `${summary.places.length} places`}.`}
          </Text>
        </Stack>
      </section>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: space.sm }}>
        <Link href={to.newMoney({ kind: 'in', personId: person.id })} className="btn btn-primary btn-sm">
          Add money
        </Link>
        <Link href={to.newMoney({ kind: 'out', personId: person.id })} className="btn btn-secondary btn-sm">
          Take out
        </Link>
        <Link href={to.newMoney({ kind: 'move', personId: person.id })} className="btn btn-secondary btn-sm">
          Move
        </Link>
      </div>

      {summary.places.length > 0 ? (
        <>
          <SectionHeader title="Where it is" />
          <Card list>
            {summary.places.map((h, i) => (
              <div key={h.item.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  href={to.place(h.item.id)}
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
      <HistoryList items={historyItems(savings.entries, { personId: person.id })} savings={savings} context={{ personId: person.id }} />
    </Page>
  );
}
