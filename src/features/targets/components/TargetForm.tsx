'use client';

import { useMemo, useRef, useState } from 'react';

import { previewPlan, TARGET_KINDS, TARGET_STRATEGIES, type PlanPreview } from '@/lib/engine/targets';
import { ServiceError } from '@/lib/serviceContext';
import { TARGET_ICONS, type TargetIcon } from '@/types/targets';
import { formatINR, formatMonth } from '@/utils/format';
import type { ISODate } from '@/types/domain';
import {
  Button,
  Callout,
  Card,
  ChipSelect,
  DateField,
  Icon,
  KeyValue,
  MoneyField,
  NotesField,
  Row,
  Segmented,
  Stack,
  Text,
  TextField,
  focusFirstInvalid,
  space,
} from '@/components/ui';
import { ColorSwatches } from '@/features/notes/components/ColorSwatches';
import type { TargetInput } from '../schemas/targetSchemas';
import { readTargetForm, type TargetFormValues } from '../utils/form';
import { FREQUENCY_LABELS, MISSED_RULE_LABELS } from '../utils/targets';

export interface DebtOption {
  value: string;
  label: string;
}

const ICON_LABELS: Record<TargetIcon, string> = { flag: 'Flag', wallet: 'Wallet', calendar: 'Calendar', card: 'Card', note: 'Note', pin: 'Pin' };

/** Step 1: the target types as cards, each with a line on how it works and an example. */
export function TypePicker({ value, onChange }: { value: TargetFormValues['kind']; onChange: (kind: TargetFormValues['kind']) => void }) {
  return (
    <div className="type-cards" role="radiogroup" aria-label="Type of plan">
      {TARGET_KINDS.map((kind) => {
        const s = TARGET_STRATEGIES[kind];
        return (
          <button key={kind} type="button" role="radio" aria-checked={value === kind} className="type-card" onClick={() => onChange(kind)}>
            <Text variant="bodyStrong">{s.label}</Text>
            <Text variant="label" color="textMuted">
              {s.about}
            </Text>
            <Text variant="caption" color="textMuted" numeric>
              {`For example: ${s.example}`}
            </Text>
          </button>
        );
      })}
    </div>
  );
}

/** What the plan adds up to, updated as it is typed. */
export function LivePreview({ preview, frequency, cap }: { preview: PlanPreview; frequency: TargetFormValues['frequency']; cap: number | null }) {
  const monthly = frequency === 'monthly';
  return (
    <Card>
      <Stack gap={space.md}>
        <Text variant="heading" as="h2">
          Preview
        </Text>
        <div className="preview-grid" aria-live="polite">
          <Stack gap={0}>
            <Text variant="caption" color="textMuted">
              Total
            </Text>
            <Text variant="title" numeric>
              {formatINR(preview.total)}
            </Text>
          </Stack>
          <Stack gap={0}>
            <Text variant="caption" color="textMuted">
              First deposit
            </Text>
            <Text variant="bodyStrong" numeric>
              {formatINR(preview.first)}
            </Text>
          </Stack>
          <Stack gap={0}>
            <Text variant="caption" color="textMuted">
              Last deposit
            </Text>
            <Text variant="bodyStrong" numeric>
              {formatINR(preview.last)}
            </Text>
          </Stack>
          <Stack gap={0}>
            <Text variant="caption" color="textMuted">
              Ends
            </Text>
            <Text variant="bodyStrong" numeric>
              {formatMonth(preview.endDate)}
            </Text>
          </Stack>
        </div>
        <Stack gap={0}>
          <Text variant="label" color="textMuted">
            {monthly ? 'Each month, by quarter' : 'Saved each month, by quarter'}
          </Text>
          {preview.quarters.map((q) => (
            <KeyValue
              key={q.from}
              label={q.from === q.to ? formatMonth(`${q.from}-01` as ISODate) : `${formatMonth(`${q.from}-01` as ISODate)} to ${formatMonth(`${q.to}-01` as ISODate)}`}
              value={q.min === q.max ? formatINR(q.max) : `${formatINR(q.min)} to ${formatINR(q.max)}`}
            />
          ))}
        </Stack>
        {cap && preview.overCap.length > 0 ? (
          <Callout tone="warning" title={`More than ${formatINR(cap)} in ${preview.overCap.length === 1 ? 'one month' : `${preview.overCap.length} months`}`}>
            {`The most is ${formatINR(Math.max(...preview.overCap.map((m) => m.total)))} in ${formatMonth(`${preview.overCap.reduce((a, b) => (b.total > a.total ? b : a)).month}-01` as ISODate)}. Try a smaller step or more time.`}
          </Callout>
        ) : null}
      </Stack>
    </Card>
  );
}

/**
 * Create or edit a target: pick a type (skipped when editing), then the
 * numbers with a live preview. `fixedStart` locks the start date and
 * frequency once a deposit is recorded.
 */
export function TargetForm({ initial, startAtDetails, fixedStart, debts, submitLabel, onSubmit }: {
  initial: TargetFormValues;
  startAtDetails?: boolean;
  fixedStart?: boolean;
  debts: DebtOption[];
  submitLabel: string;
  onSubmit: (input: TargetInput, monthlyCap: number | null) => Promise<void>;
}) {
  const [step, setStep] = useState<1 | 2>(startAtDetails ? 2 : 1);
  const [v, setV] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (patch: Partial<TargetFormValues>) => {
    setV((s) => ({ ...s, ...patch }));
    setServerErrors({});
  };
  const result = useMemo(() => readTargetForm(v), [v]);
  const preview = useMemo(() => (result.plan ? previewPlan(result.plan, result.monthlyCap) : null), [result]);
  const errors = showErrors ? { ...result.errors, ...serverErrors } : serverErrors;
  const strategy = TARGET_STRATEGIES[v.kind];
  const noun = FREQUENCY_LABELS[v.frequency];

  const submit = async () => {
    setShowErrors(true);
    setFormError(null);
    if (!result.input) {
      focusFirstInvalid(null, { target: formRef.current });
      return;
    }
    setSaving(true);
    try {
      await onSubmit(result.input, result.monthlyCap);
    } catch (e) {
      if (e instanceof ServiceError) setServerErrors(e.fields);
      setFormError(e instanceof Error ? e.message : 'Could not save');
      focusFirstInvalid(null, { target: formRef.current });
    } finally {
      setSaving(false);
    }
  };

  if (step === 1) {
    return (
      <Stack gap={space.lg}>
        <Text color="textMuted">Step 1 of 2: how do you want to save?</Text>
        <TypePicker value={v.kind} onChange={(kind) => set({ kind })} />
        <Button title="Next" onClick={() => setStep(2)} />
      </Stack>
    );
  }

  return (
    <form
      ref={formRef}
      className="stack"
      style={{ gap: space.lg }}
      noValidate
      aria-label="Savings target"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {!startAtDetails ? (
        <Row justify="space-between" gap={space.md}>
          <Text color="textMuted">{`Step 2 of 2: ${strategy.label.toLowerCase()}`}</Text>
          <Button title="Change type" variant="ghost" size="sm" onClick={() => setStep(1)} />
        </Row>
      ) : null}
      <TextField label="Name" placeholder="e.g. New phone, Emergency fund" value={v.name} onChangeText={(name) => set({ name })} error={errors.name} autoCapitalize="sentences" />
      {fixedStart ? (
        <Callout tone="info">The start date and how often are fixed once a deposit is recorded.</Callout>
      ) : (
        <>
          <ChipSelect
            label="How often"
            options={[
              { value: 'weekly', label: 'Every week' },
              { value: 'monthly', label: 'Every month' },
            ]}
            value={v.frequency}
            onChange={(frequency) => set({ frequency })}
          />
          <DateField label="First deposit on" value={v.startDate} onChange={(startDate) => set({ startDate })} error={errors.startDate} hint={v.frequency === 'monthly' ? 'On the 29th to 31st, shorter months use their last day' : undefined} />
        </>
      )}
      <Stack gap={space.sm}>
        <Segmented
          label="End by"
          options={[
            { value: 'count', label: 'Number of deposits' },
            { value: 'date', label: 'End date' },
          ]}
          value={v.endMode}
          onChange={(endMode) => set({ endMode })}
        />
        {v.endMode === 'count' ? (
          <TextField label={`Number of deposits (${noun.plural})`} value={v.count} onChangeText={(count) => set({ count })} inputMode="numeric" error={errors.count} hint="Up to 520" />
        ) : (
          <DateField label="Last deposit by" value={v.endDate} onChange={(endDate) => set({ endDate })} error={errors.endDate} minimumDate={v.startDate} />
        )}
      </Stack>

      {v.kind === 'goal' ? (
        <>
          <MoneyField label="Total to save" value={v.goalTotal} onChangeText={(goalTotal) => set({ goalTotal })} error={errors.goalTotal} />
          {result.goal ? (
            <div className="type-cards" role="radiogroup" aria-label="How to reach it">
              <button type="button" role="radio" aria-checked={v.goalOption === 'flat'} className="type-card" onClick={() => set({ goalOption: 'flat' })}>
                <Text variant="bodyStrong" numeric>{`${formatINR(result.goal.flat.startAmount)} ${noun.every}`}</Text>
                <Text variant="caption" color="textMuted" numeric>
                  {`Flat. The last deposit is ${formatINR(result.goal.flat.last)}.`}
                </Text>
              </button>
              <button type="button" role="radio" aria-checked={v.goalOption === 'step_up'} className="type-card" disabled={!result.goal.stepUp} onClick={() => set({ goalOption: 'step_up' })}>
                <Text variant="bodyStrong" numeric>
                  {result.goal.stepUp ? `${formatINR(result.goal.stepUp.startAmount)}, adding ${formatINR(result.goal.stepUp.step)}` : 'Step up'}
                </Text>
                <Text variant="caption" color="textMuted" numeric>
                  {result.goal.stepUp ? `Starts small. The last deposit is ${formatINR(result.goal.stepUp.last)}.` : 'Not possible from this first deposit.'}
                </Text>
              </button>
            </div>
          ) : null}
          {v.goalOption === 'step_up' ? (
            <MoneyField
              label="First deposit (optional)"
              value={v.goalFirst}
              onChangeText={(goalFirst) => set({ goalFirst })}
              error={errors.goalFirst}
              hint={result.goal ? `Blank starts at ${formatINR(result.goal.stepUpStart)}` : undefined}
            />
          ) : null}
        </>
      ) : (
        <>
          <MoneyField label={v.kind === 'flat' ? `Amount ${noun.every}` : 'First deposit'} value={v.startAmount} onChangeText={(startAmount) => set({ startAmount })} error={errors.startAmount} />
          {v.kind !== 'flat' ? (
            <MoneyField
              label={v.kind === 'step_down' ? `Save less by, each ${noun.noun}` : `Add each ${noun.noun}`}
              value={v.step}
              onChangeText={(step) => set({ step })}
              error={errors.step}
            />
          ) : null}
        </>
      )}

      <MoneyField label="Most I can save in a month (optional)" value={v.monthlyCap} onChangeText={(monthlyCap) => set({ monthlyCap })} error={errors.monthlyCap} hint="The preview warns about months above it. Used for every target." />

      {preview ? <LivePreview preview={preview} frequency={v.frequency} cap={result.monthlyCap} /> : null}

      <ChipSelect
        label="If a deposit is missed"
        options={(['carry', 'spread', 'skip'] as const).map((r) => ({ value: r, label: MISSED_RULE_LABELS[r].label }))}
        value={v.missedRule}
        onChange={(missedRule) => set({ missedRule })}
      />
      <TextField label="Kept in (optional)" placeholder="e.g. IDFC RD, piggy bank" value={v.accountLabel} onChangeText={(accountLabel) => set({ accountLabel })} error={errors.accountLabel} autoCapitalize="words" />
      {debts.length > 0 ? (
        <ChipSelect label="Saving to pay off (optional)" options={[{ value: '', label: 'Nothing' }, ...debts]} value={v.saveFor} onChange={(saveFor) => set({ saveFor })} error={errors.allocDueId} />
      ) : null}
      <Stack gap={space.xs}>
        <Text variant="label" color="textMuted">
          Colour
        </Text>
        <ColorSwatches value={v.color} onChange={(color) => set({ color })} label="Target colour" />
      </Stack>
      <Stack gap={space.xs}>
        <Text variant="label" color="textMuted">
          Icon
        </Text>
        <div className="chips" role="radiogroup" aria-label="Icon">
          {TARGET_ICONS.map((icon) => (
            <button key={icon} type="button" role="radio" aria-checked={v.icon === icon} aria-label={ICON_LABELS[icon]} className="chip" onClick={() => set({ icon })}>
              <Icon name={icon} size={20} />
            </button>
          ))}
        </div>
      </Stack>
      <NotesField label="Notes (optional)" value={v.notes} onChangeText={(notes) => set({ notes })} />

      {formError ? <Callout tone="danger">{formError}</Callout> : showErrors && !result.input ? <Callout tone="danger">Check the fields marked above.</Callout> : null}
      <Button type="submit" title={submitLabel} loading={saving} />
    </form>
  );
}
