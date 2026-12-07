import { useId, type HTMLAttributes, type ReactNode } from 'react';

import { Text } from './primitives';

export function FieldShell({ label, error, hint, children, htmlFor, as = 'label' }: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
  /** `div` for groups (chips) that are labelled with aria instead. */
  as?: 'label' | 'div';
}) {
  const labelEl =
    as === 'label' ? (
      <label htmlFor={htmlFor} className="t t-label" style={{ color: 'var(--text)', fontWeight: 560 }}>
        {label}
      </label>
    ) : (
      <Text variant="label" id={htmlFor} style={{ fontWeight: 560 }}>
        {label}
      </Text>
    );
  const helpId = htmlFor ? `${htmlFor}-help` : undefined;
  return (
    <div className="field">
      {labelEl}
      {children}
      {error ? (
        <Text variant="caption" color="danger" id={helpId}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textFaint" id={helpId}>
          {hint}
        </Text>
      ) : null}
    </div>
  );
}

/**
 * After a failed submit, move focus to the first field with an error so its
 * message is announced. Pass it as react-hook-form's onInvalid handler.
 */
export function focusFirstInvalid(_errors: unknown, event?: { target?: EventTarget | null } | null): void {
  const scope = event?.target instanceof HTMLElement ? event.target : document;
  requestAnimationFrame(() => {
    const el = scope.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!el) return;
    const target = el.getAttribute('role') === 'radiogroup' ? (el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>('[role="radio"]')) : el;
    target?.focus();
  });
}

export interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: string;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  multiline?: boolean;
  autoCapitalize?: 'none' | 'characters' | 'words' | 'sentences';
  autoComplete?: string;
  type?: 'text' | 'search' | 'time';
}

export function TextField({ label, value, onChangeText, onBlur, error, hint, prefix, suffix, placeholder, inputMode, multiline, autoCapitalize, autoComplete = 'off', type = 'text' }: TextFieldProps) {
  const id = useId();
  const describedBy = error || hint ? `${id}-help` : undefined;
  return (
    <div className="field">
      <label htmlFor={id} className="t t-label" style={{ color: 'var(--text)', fontWeight: 560 }}>
        {label}
      </label>
      <div className={`input-box${error ? ' has-error' : ''}`}>
        {prefix ? <span className="input-affix">{prefix}</span> : null}
        {multiline ? (
          <textarea
            id={id}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChangeText(e.target.value)}
            onBlur={onBlur}
            aria-invalid={!!error || undefined}
            aria-describedby={describedBy}
            rows={3}
          />
        ) : (
          <input
            id={id}
            type={type}
            value={value}
            placeholder={placeholder}
            inputMode={inputMode}
            autoCapitalize={autoCapitalize}
            autoComplete={autoComplete}
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => onChangeText(e.target.value)}
            onBlur={onBlur}
            aria-invalid={!!error || undefined}
            aria-describedby={describedBy}
          />
        )}
        {suffix ? <span className="input-affix">{suffix}</span> : null}
      </div>
      {error ? (
        <Text variant="caption" color="danger" id={describedBy}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textFaint" id={describedBy}>
          {hint}
        </Text>
      ) : null}
    </div>
  );
}

export function MoneyField(props: Omit<TextFieldProps, 'prefix' | 'inputMode'>) {
  return <TextField prefix="₹" inputMode="decimal" placeholder="0" {...props} />;
}

/** Calendar-date field: the browser's date picker, value as YYYY-MM-DD. */
export function DateField({ label, value, onChange, error, hint, minimumDate, maximumDate }: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  error?: string;
  hint?: string;
  minimumDate?: string;
  maximumDate?: string;
}) {
  const id = useId();
  return (
    <FieldShell label={label} error={error} hint={hint} htmlFor={id}>
      <div className={`input-box${error ? ' has-error' : ''}`}>
        <input
          id={id}
          type="date"
          value={value}
          min={minimumDate}
          max={maximumDate}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
          aria-invalid={!!error || undefined}
          aria-describedby={error || hint ? `${id}-help` : undefined}
        />
      </div>
    </FieldShell>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

/** Wrapping chips for picking one of a few options. */
export function ChipSelect<T extends string>({ label, options, value, onChange, error }: {
  label?: string;
  options: readonly ChoiceOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
}) {
  const id = useId();
  const chips = (
    <div
      className="chips"
      role="radiogroup"
      aria-labelledby={label ? id : undefined}
      aria-invalid={!!error || undefined}
      aria-describedby={label && error ? `${id}-help` : undefined}
    >
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="chip" onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
  if (!label) return chips;
  return (
    <FieldShell label={label} error={error} htmlFor={id} as="div">
      {chips}
    </FieldShell>
  );
}

/** Full-width segmented control for switching views. */
export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} className="segment" onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On/off switch. */
export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        width: 46,
        height: 28,
        borderRadius: 14,
        border: 0,
        padding: 3,
        background: checked ? 'var(--primary)' : 'var(--borderStrong)',
        display: 'flex',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        flexShrink: 0,
      }}
    >
      <span style={{ width: 22, height: 22, borderRadius: 11, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)' }} />
    </button>
  );
}
