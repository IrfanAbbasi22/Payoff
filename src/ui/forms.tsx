import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { format } from 'date-fns';
import { useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { isValidISODate, parts } from '../engine/dates';
import { formatDate } from '../lib/format';
import { Button, Row, Text } from './primitives';
import { radius, space, type, useColors } from './theme';
import { WebDateInput } from './WebDateInput';

export function FieldShell({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      {children}
      {error ? (
        <Text variant="caption" color="danger">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textFaint">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string;
  hint?: string;
  prefix?: string;
  suffix?: string;
}

export function TextField({ label, error, hint, prefix, suffix, ...rest }: TextFieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell label={label} error={error} hint={hint}>
      <View
        style={[
          styles.input,
          { backgroundColor: colors.surface, borderColor: error ? colors.danger : focused ? colors.primary : colors.borderStrong },
        ]}
      >
        {prefix ? (
          <Text variant="body" color="textMuted">
            {prefix}
          </Text>
        ) : null}
        <TextInput
          placeholderTextColor={colors.textFaint}
          {...rest}
          accessibilityLabel={label}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[type.body, styles.inputText, { color: colors.text }]}
        />
        {suffix ? (
          <Text variant="body" color="textMuted">
            {suffix}
          </Text>
        ) : null}
      </View>
    </FieldShell>
  );
}

export function MoneyField(props: Omit<TextFieldProps, 'prefix' | 'keyboardType'>) {
  return <TextField prefix="₹" keyboardType="decimal-pad" placeholder="0" {...props} />;
}

function toDate(iso: string): Date {
  if (!isValidISODate(iso)) return new Date();
  const { y, m, d } = parts(iso as never);
  return new Date(y, m - 1, d);
}

/** Calendar-date field: native picker, value as YYYY-MM-DD. */
export function DateField({ label, value, onChange, error, hint, minimumDate, maximumDate }: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  error?: string;
  hint?: string;
  minimumDate?: string;
  maximumDate?: string;
}) {
  const colors = useColors();
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(toDate(value));
  const bounds = {
    minimumDate: minimumDate ? toDate(minimumDate) : undefined,
    maximumDate: maximumDate ? toDate(maximumDate) : undefined,
  };
  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: toDate(value),
        mode: 'date',
        ...bounds,
        onChange: (event: DateTimePickerEvent, date?: Date) => {
          if (event.type === 'set' && date) onChange(format(date, 'yyyy-MM-dd'));
        },
      });
    } else {
      setDraft(toDate(value));
      setIosOpen(true);
    }
  };
  if (Platform.OS === 'web') {
    return (
      <FieldShell label={label} error={error} hint={hint}>
        <WebDateInput label={label} value={value} onChange={onChange} minimumDate={minimumDate} maximumDate={maximumDate} error={error} />
      </FieldShell>
    );
  }
  return (
    <FieldShell label={label} error={error} hint={hint}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${isValidISODate(value) ? formatDate(value) : 'not set'}`}
        style={[styles.input, { backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.borderStrong }]}
      >
        <Text style={{ flex: 1 }} color={isValidISODate(value) ? 'text' : 'textFaint'}>
          {isValidISODate(value) ? formatDate(value) : 'Select a date'}
        </Text>
        <Text color="textFaint">📅</Text>
      </Pressable>
      {Platform.OS !== 'android' ? (
        <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
          <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={() => setIosOpen(false)}>
            <Pressable style={[styles.sheet, { backgroundColor: colors.surface }]} onPress={() => undefined}>
              <DateTimePicker value={draft} mode="date" display="inline" {...bounds} onChange={(_e, d) => d && setDraft(d)} />
              <Row justify="flex-end" gap={space.sm}>
                <Button title="Cancel" variant="ghost" size="sm" onPress={() => setIosOpen(false)} />
                <Button
                  title="Done"
                  size="sm"
                  onPress={() => {
                    onChange(format(draft, 'yyyy-MM-dd'));
                    setIosOpen(false);
                  }}
                />
              </Row>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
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
  const colors = useColors();
  const chips = (
    <Row wrap gap={space.sm}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            style={[
              styles.chip,
              { borderColor: active ? colors.primary : colors.borderStrong, backgroundColor: active ? colors.primarySoft : colors.surface },
            ]}
          >
            <Text variant="label" style={{ color: active ? colors.primary : colors.text, fontWeight: active ? '600' : '500' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
  if (!label) return chips;
  return (
    <FieldShell label={label} error={error}>
      {chips}
    </FieldShell>
  );
}

/** Full-width segmented control for switching views. */
export function Segmented<T extends string>({ options, value, onChange }: {
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.segmented, { backgroundColor: colors.surfaceAlt }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active && { backgroundColor: colors.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, elevation: 1 }]}
          >
            <Text variant="label" color={active ? 'text' : 'textMuted'} style={{ fontWeight: active ? '600' : '500' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  inputText: { flex: 1, paddingVertical: 10 },
  backdrop: { flex: 1, justifyContent: 'center', padding: space.lg },
  sheet: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  chip: { paddingHorizontal: space.md, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1 },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.sm },
});
