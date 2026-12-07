'use client';

import { useState } from 'react';

import { Button, Callout, Card, Row, Stack, TextField, space } from '@/components/ui';

/** Rename a person or place inline, with a delete button that confirms through `onDelete`. */
export function NameEditor({ name, onSave, onDelete, onDone, deleteLabel }: {
  name: string;
  onSave: (name: string) => Promise<void>;
  onDelete: () => void;
  onDone: () => void;
  deleteLabel: string;
}) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      await onSave(value);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };
  return (
    <Card>
      <Stack gap={space.md}>
        <TextField label="Name" value={value} onChangeText={setValue} autoCapitalize="words" />
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm} wrap>
          <Button title="Save" size="sm" onClick={() => void save()} />
          <Button title="Cancel" size="sm" variant="ghost" onClick={onDone} />
          <Button title={deleteLabel} size="sm" variant="danger" onClick={onDelete} />
        </Row>
      </Stack>
    </Card>
  );
}
