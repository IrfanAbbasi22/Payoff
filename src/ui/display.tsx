import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import type { InstallmentStatus } from '../domain/types';
import { formatINR } from '../lib/format';
import { Card, Row, Text, type TextProps } from './primitives';
import { radius, space, useColors, type Palette } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color = 'text' }: { name: IconName; size?: number; color?: keyof Omit<Palette, 'chart'> }) {
  const colors = useColors();
  return <Ionicons name={name} size={size} color={colors[color]} />;
}

export function Money({ paise, variant = 'body', decimals = 'auto', signed, ...rest }: Omit<TextProps, 'children'> & {
  paise: number;
  decimals?: 'auto' | 'always' | 'never';
  signed?: boolean;
}) {
  return (
    <Text variant={variant} numeric {...rest}>
      {formatINR(paise, { decimals, signed })}
    </Text>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <Row justify="space-between" style={{ marginTop: space.sm }}>
      <Text variant="overline" color="textMuted">
        {title}
      </Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text variant="label" color="primary">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </Row>
  );
}

export function StatCard({ label, value, hint, tone, style }: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'success' | 'warning' | 'danger' | 'primary';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={[styles.stat, style]}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant="heading" numeric color={tone ?? 'text'}>
          {value}
        </Text>
      ) : (
        value
      )}
      {hint ? (
        <Text variant="caption" color="textFaint">
          {hint}
        </Text>
      ) : null}
    </Card>
  );
}

const STATUS: Record<InstallmentStatus, { label: string; fg: keyof Palette; bg: keyof Palette }> = {
  paid: { label: 'Paid', fg: 'success', bg: 'successSoft' },
  partial: { label: 'Partial', fg: 'warning', bg: 'warningSoft' },
  pending: { label: 'Pending', fg: 'info', bg: 'infoSoft' },
  overdue: { label: 'Overdue', fg: 'danger', bg: 'dangerSoft' },
};

export function statusColor(status: InstallmentStatus, colors: Palette): string {
  return colors[STATUS[status].fg] as string;
}

export function StatusBadge({ status, pastDue }: { status: InstallmentStatus; pastDue?: boolean }) {
  const s = status === 'partial' && pastDue ? { ...STATUS.partial, label: 'Partial · overdue' } : STATUS[status];
  return <Badge label={s.label} fg={s.fg} bg={s.bg} />;
}

export function Badge({ label, fg = 'textMuted', bg = 'surfaceAlt' }: { label: string; fg?: keyof Palette; bg?: keyof Palette }) {
  const colors = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: colors[bg] as string }]}>
      <Text variant="caption" style={{ color: colors[fg] as string, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

export function ProgressBar({ value, color, height = 8, track }: { value: number; color?: string; height?: number; track?: string }) {
  const colors = useColors();
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, borderRadius: height, backgroundColor: track ?? colors.surfaceAlt, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height, backgroundColor: color ?? colors.primary }} />
    </View>
  );
}

/** Horizontal bar split into parts (e.g. principal paid / interest paid / remaining). */
export function StackedBar({ parts, height = 12 }: { parts: { value: number; color: string }[]; height?: number }) {
  const colors = useColors();
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height, overflow: 'hidden', backgroundColor: colors.surfaceAlt }}>
      {total > 0
        ? parts.map((p, i) => <View key={i} style={{ flex: Math.max(0, p.value) / total, backgroundColor: p.color }} />)
        : null}
    </View>
  );
}

export function LegendItem({ color, label, value }: { color: string; label: string; value?: string }) {
  return (
    <Row gap={space.sm} justify="space-between">
      <Row gap={space.sm} style={{ flexShrink: 1 }}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text variant="label" color="textMuted" numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </Text>
      </Row>
      {value ? (
        <Text variant="label" numeric>
          {value}
        </Text>
      ) : null}
    </Row>
  );
}

/** Donut chart; tap a slice to select it. */
export function Donut({ data, size = 160, thickness = 22, selected, onSelect, center }: {
  data: { key: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  selected?: string | null;
  onSelect?: (key: string | null) => void;
  center?: ReactNode;
}) {
  const colors = useColors();
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0);
  let offset = 0;
  const gap = data.length > 1 ? 2 : 0;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.surfaceAlt} strokeWidth={thickness} fill="none" />
          {total > 0 &&
            data.map((d) => {
              const len = (Math.max(0, d.value) / total) * c;
              const dash = Math.max(0, len - gap);
              const el = (
                <Circle
                  key={d.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={d.color}
                  strokeWidth={selected === d.key ? thickness + 6 : thickness}
                  strokeOpacity={selected && selected !== d.key ? 0.35 : 1}
                  strokeDasharray={`${dash} ${c - dash}`}
                  strokeDashoffset={-offset}
                  fill="none"
                  onPress={onSelect ? () => onSelect(selected === d.key ? null : d.key) : undefined}
                />
              );
              offset += len;
              return el;
            })}
        </G>
      </Svg>
      {center ? <View style={[StyleSheet.absoluteFill, styles.center]}>{center}</View> : null}
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={28} color={colors.primary} />
      </View>
      <Text variant="heading" align="center">
        {title}
      </Text>
      {body ? (
        <Text color="textMuted" align="center" style={{ maxWidth: 320 }}>
          {body}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

export function Callout({ tone = 'info', title, children, icon }: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children?: ReactNode;
  icon?: IconName;
}) {
  const colors = useColors();
  const map = {
    info: { fg: colors.info, bg: colors.infoSoft, icon: 'information-circle' as IconName },
    warning: { fg: colors.warning, bg: colors.warningSoft, icon: 'warning' as IconName },
    danger: { fg: colors.danger, bg: colors.dangerSoft, icon: 'alert-circle' as IconName },
    success: { fg: colors.success, bg: colors.successSoft, icon: 'checkmark-circle' as IconName },
  }[tone];
  return (
    <View style={[styles.callout, { backgroundColor: map.bg }]}>
      <Ionicons name={icon ?? map.icon} size={20} color={map.fg} />
      <View style={{ flex: 1, gap: space.xs }}>
        {title ? <Text variant="bodyStrong">{title}</Text> : null}
        {typeof children === 'string' ? (
          <Text variant="label" color="textMuted">
            {children}
          </Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

export function ListRow({ title, subtitle, right, onPress, left, accessibilityLabel }: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  left?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        {typeof title === 'string' ? (
          <Text variant="bodyStrong" numberOfLines={1}>
            {title}
          </Text>
        ) : (
          title
        )}
        {typeof subtitle === 'string' ? (
          <Text variant="caption" color="textMuted" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : (
          subtitle
        )}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

export function KeyValue({ label, value, valueColor }: { label: string; value: ReactNode; valueColor?: keyof Omit<Palette, 'chart'> }) {
  return (
    <Row justify="space-between" align="flex-start" style={{ paddingVertical: 6 }}>
      <Text variant="label" color="textMuted" style={{ flex: 1 }}>
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant="label" numeric color={valueColor ?? 'text'} align="right" style={{ fontWeight: '600', flexShrink: 1 }}>
          {value}
        </Text>
      ) : (
        value
      )}
    </Row>
  );
}

export function Fab({ onPress, label = 'Add' }: { onPress: () => void; label?: string }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.fab, { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1, shadowColor: '#000' }]}
    >
      <Ionicons name="add" size={28} color={colors.onPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, minWidth: 140, gap: 4, padding: space.md },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, alignSelf: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  center: { alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xxxl, paddingHorizontal: space.lg },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  callout: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, alignItems: 'flex-start' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.xs, borderRadius: radius.sm },
  fab: {
    position: 'absolute',
    right: space.xl,
    bottom: space.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
});
