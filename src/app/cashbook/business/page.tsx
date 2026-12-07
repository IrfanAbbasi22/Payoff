'use client';

import { useState } from 'react';

import { to } from '@/config/routes';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useCashbook } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { CycleView } from '@/features/cashbook/components/CycleView';
import { deleteBusiness, renameBusiness } from '@/features/cashbook/services/cashbookService';
import { countedAt, cycleRange } from '@/features/cashbook/utils/cashbook';
import type { CashbookState } from '@/types/cashbook';
import { formatINR } from '@/utils/format';
import { Alert, Button, Callout, Card, Divider, EmptyState, ListRow, Row, SectionHeader, Stack, Text, TextField, space } from '@/components/ui';

function EditBusiness({ book, onDone }: { book: CashbookState; onDone: () => void }) {
  const nav = useNav();
  const [name, setName] = useState(book.business.name);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      await mutate((ctx) => renameBusiness(ctx, book.business.id, name));
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };
  const confirmDelete = () =>
    Alert.alert(`Delete ${book.business.name}?`, 'Every cycle and every income and expense entry in this cash book will be permanently removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void mutate((ctx) => deleteBusiness(ctx, book.business.id)).then(() => nav.replace(to.cashbook)),
      },
    ]);
  return (
    <Card>
      <Stack gap={space.md}>
        <TextField label="Business name" value={name} onChangeText={setName} autoCapitalize="words" />
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm} wrap>
          <Button title="Save" size="sm" onClick={() => void save()} />
          <Button title="Cancel" size="sm" variant="ghost" onClick={onDone} />
          <Button title="Delete business" size="sm" variant="danger" onClick={confirmDelete} />
        </Row>
      </Stack>
    </Card>
  );
}

export default function BusinessScreen() {
  const id = useParam('id');
  const book = useCashbook(id);
  const [editing, setEditing] = useState(false);
  if (!book) {
    return (
      <Page title="Cash book" back={to.cashbook}>
        <EmptyState icon="alert-circle" title="Business not found" body="It may have been deleted." />
      </Page>
    );
  }
  const past = book.cycles.slice(0, -1).reverse();
  return (
    <Page title={book.business.name} back={to.cashbook} actions={<HeaderAction label={editing ? 'Done' : 'Edit'} ariaLabel="Edit business" onClick={() => setEditing((e) => !e)} />}>
      {editing ? <EditBusiness book={book} onDone={() => setEditing(false)} /> : null}
      <CycleView key={book.current.cycle.id} book={book} summary={book.current} />
      {past.length > 0 ? (
        <>
          <SectionHeader title="Past cycles" />
          <Card list>
            {past.map((s, i) => (
              <div key={s.cycle.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  href={to.cycle(s.cycle.id)}
                  title={cycleRange(s)}
                  subtitle={countedAt(s) ? `Counted ${countedAt(s)}` : 'Not counted'}
                  right={
                    <Text variant="bodyStrong" numeric>
                      {formatINR(s.available)}
                    </Text>
                  }
                />
              </div>
            ))}
          </Card>
        </>
      ) : null}
    </Page>
  );
}
