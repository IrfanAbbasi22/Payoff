'use client';

import { parseSignedAmount } from '@/utils/parse';
import { ChipSelect, MoneyField, Stack, space } from '@/components/ui';

export interface OpeningValue {
  /** 'short' when the business owes money (a negative balance). */
  sign: 'in_hand' | 'short';
  amount: string;
}

export function openingFromPaise(paise: number): OpeningValue {
  return { sign: paise < 0 ? 'short' : 'in_hand', amount: paise === 0 ? '' : String(Math.abs(paise) / 100) };
}

/** Paise from the input; a blank amount is 0, an unreadable one null. A typed minus also means short. */
export function openingToPaise(v: OpeningValue): number | null {
  if (v.amount.trim() === '') return 0;
  const n = parseSignedAmount(v.amount);
  if (n === null) return null;
  const paise = Math.round(Math.abs(n) * 100);
  return n < 0 || v.sign === 'short' ? -paise : paise;
}

/**
 * An opening balance that may be negative. Phone number pads often have no
 * minus key, so "In hand" / "Short" carries the sign.
 */
export function OpeningInput({ label, value, onChange, error, hint }: {
  label: string;
  value: OpeningValue;
  onChange: (v: OpeningValue) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <Stack gap={space.sm}>
      <MoneyField label={label} value={value.amount} onChangeText={(amount) => onChange({ ...value, amount })} error={error} hint={hint} />
      <ChipSelect
        value={value.sign}
        onChange={(sign) => onChange({ ...value, sign })}
        options={[
          { value: 'in_hand', label: 'In hand' },
          { value: 'short', label: 'Short' },
        ]}
      />
    </Stack>
  );
}
