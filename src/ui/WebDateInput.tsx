import { createElement } from 'react';

import { radius, space, type, useColors } from './theme';

/** Browser build: the native <input type="date"> (calendar popup in every desktop browser). */
export function WebDateInput({ label, value, onChange, minimumDate, maximumDate, error }: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  error?: string;
}) {
  const colors = useColors();
  return createElement('input', {
    type: 'date',
    value,
    min: minimumDate,
    max: maximumDate,
    'aria-label': label,
    onChange: (e: { target: { value: string } }) => {
      if (e.target.value) onChange(e.target.value);
    },
    style: {
      minHeight: 48,
      boxSizing: 'border-box',
      width: '100%',
      borderWidth: 1,
      borderStyle: 'solid',
      borderRadius: radius.md,
      borderColor: error ? colors.danger : colors.borderStrong,
      backgroundColor: colors.surface,
      color: colors.text,
      paddingLeft: space.md,
      paddingRight: space.md,
      fontSize: type.body.fontSize,
      fontFamily: 'inherit',
      colorScheme: 'light dark',
    },
  });
}
