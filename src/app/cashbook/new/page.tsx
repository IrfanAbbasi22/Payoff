'use client';

import { useState } from 'react';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav } from '@/hooks/useNav';
import { createBusiness } from '@/features/cashbook/services/cashbookService';
import { OpeningInput, openingToPaise, type OpeningValue } from '@/features/cashbook/components/OpeningInput';
import { ServiceError } from '@/lib/serviceContext';
import { Button, Callout, DateField, TextField, space } from '@/components/ui';

export default function NewBusinessScreen() {
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const [name, setName] = useState('');
  const [openedOn, setOpenedOn] = useState<string>(asOf);
  const [opening, setOpening] = useState<OpeningValue>({ sign: 'in_hand', amount: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setErrors({});
    setFormError(null);
    const openingBalance = openingToPaise(opening);
    if (openingBalance === null) {
      setErrors({ openingBalance: 'Enter the amount in ₹' });
      return;
    }
    setSaving(true);
    try {
      const id = await mutate((ctx) => createBusiness(ctx, { name, openedOn, openingBalance }));
      nav.replace(to.business(id));
    } catch (e) {
      if (e instanceof ServiceError && Object.keys(e.fields).length > 0) setErrors(e.fields);
      else setFormError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title="Create a business" back={to.cashbook}>
      <form
        className="stack"
        style={{ gap: space.lg }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextField label="Business name" placeholder="e.g. Paradise Boutique" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" />
        <DateField label="First cycle starts on" value={openedOn} onChange={setOpenedOn} error={errors.openedOn} />
        <OpeningInput
          label="Cash at the start (optional)"
          hint="The balance from your last count, if you have one."
          value={opening}
          onChange={setOpening}
          error={errors.openingBalance}
        />
        {formError ? <Callout tone="danger">{formError}</Callout> : null}
        <Button type="submit" title="Create business" loading={saving} />
      </form>
    </Page>
  );
}
