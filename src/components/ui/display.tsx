import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

import type { InstallmentStatus, ScheduleRow } from '@/types/domain';
import { formatINR } from '@/utils/format';
import { Icon, type IconName } from './icons';
import { Card, Row, Text, type TextProps } from './primitives';
import { color, type ColorKey } from './theme';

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

/**
 * A headline amount: the digits lead and the ₹ sits small and raised beside
 * them. Proportional figures, since it stands alone.
 */
export function Amount({ paise, variant = 'display', decimals = 'never', className, style, as }: {
  paise: number;
  variant?: 'hero' | 'display' | 'title';
  decimals?: 'auto' | 'always' | 'never';
  className?: string;
  style?: CSSProperties;
  as?: 'span' | 'p';
}) {
  const sign = paise < 0 ? '−' : '';
  const Tag = as ?? 'span';
  const digits = formatINR(Math.abs(paise), { decimals, symbol: false });
  const chars = sign.length + digits.length + 0.6; // the raised ₹ is about 0.6 of a digit
  return (
    <Tag className={['t', `t-${variant}`, className].filter(Boolean).join(' ')} style={{ '--chars': chars, ...style } as CSSProperties}>
      {sign}
      <span className="cur">₹</span>
      {digits}
    </Tag>
  );
}

export function SectionHeader({ title, action, onAction, href }: { title: string; action?: string; onAction?: () => void; href?: string }) {
  return (
    <Row justify="space-between" align="baseline" style={{ marginTop: 12 }}>
      <Text variant="heading" as="h2">
        {title}
      </Text>
      {action && href ? (
        <Link href={href} className="link-btn">
          {action}
        </Link>
      ) : action && onAction ? (
        <button type="button" className="link-btn" onClick={onAction}>
          {action}
        </button>
      ) : null}
    </Row>
  );
}

/** A grid of key figures in one sheet; put `StatCard`s inside. */
export function Figures({ children, four }: { children: ReactNode; four?: boolean }) {
  return <div className={`figures${four ? ' four' : ''}`}>{children}</div>;
}

export function StatCard({ label, value, hint, tone, style }: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'success' | 'warning' | 'danger' | 'primary';
  style?: CSSProperties;
}) {
  return (
    <div className="figure" style={style}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant="heading" color={tone ?? 'text'} style={{ fontSize: '1.25rem', lineHeight: '1.625rem' }}>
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
    </div>
  );
}

const STATUS: Record<InstallmentStatus, { label: string; fg: ColorKey; bg: ColorKey; mark: ColorKey; icon: IconName }> = {
  paid: { label: 'Paid', fg: 'success', bg: 'successSoft', mark: 'statusGood', icon: 'checkmark' },
  partial: { label: 'Partial', fg: 'warning', bg: 'warningSoft', mark: 'statusWarning', icon: 'ellipse' },
  pending: { label: 'Due', fg: 'textMuted', bg: 'surfaceAlt', mark: 'statusNeutral', icon: 'time' },
  overdue: { label: 'Overdue', fg: 'danger', bg: 'dangerSoft', mark: 'statusCritical', icon: 'alert-circle' },
};

/** Colour of a status mark (dot, bar). Always shown beside a label or icon. */
export function statusColor(status: InstallmentStatus): string {
  return color(STATUS[status].mark);
}

export function StatusBadge({ status, pastDue }: { status: InstallmentStatus; pastDue?: boolean }) {
  const s = status === 'partial' && pastDue ? { ...STATUS.partial, label: 'Partial, overdue' } : STATUS[status];
  return <Badge label={s.label} fg={s.fg} bg={s.bg} icon={status === 'paid' ? undefined : s.icon} stamp={status === 'paid'} />;
}

/** A small label. `stamp` draws it as a rubber stamp (for Paid and Closed). */
export function Badge({ label, fg = 'textMuted', bg = 'surfaceAlt', icon, stamp }: { label: string; fg?: ColorKey; bg?: ColorKey; icon?: IconName; stamp?: boolean }) {
  return (
    <span className={`badge${stamp ? ' badge-stamp' : ''}`} style={{ color: color(fg), background: color(bg) }}>
      {icon ? <Icon name={icon} size={14} strokeWidth={2.4} /> : null}
      {label}
    </span>
  );
}

/**
 * A meter: one ratio against its whole. The track is a light step of the
 * fill's own colour, so the state reads across the whole bar.
 */
export function ProgressBar({ value, color: fill, height = 8, track, label }: { value: number; color?: string; height?: number; track?: string; label?: string }) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const ink = fill ?? color('primary');
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct * 100)}
      style={{ height, borderRadius: height, background: track ?? `color-mix(in srgb, ${ink} 18%, var(--surface))` }}
    >
      <div style={{ width: `${pct * 100}%`, background: ink }} />
    </div>
  );
}

/** Thin segmented bar: one whole split into parts, with 2px of surface between parts. No text; a list beside it names the parts. */
export function SegmentedBar({ parts, label }: { parts: { value: number; color: string; label: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="segbar" role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ')}`}>
      {total > 0 ? shown.map((p) => <span key={p.label} style={{ flex: p.value / total, background: p.color }} />) : null}
    </div>
  );
}

export function LegendItem({ color: swatch, label, value, detail }: { color: string; label: string; value?: string; detail?: string }) {
  return (
    <Row gap={10} justify="space-between">
      <Row gap={10} style={{ flexShrink: 1, minWidth: 0 }}>
        <span className="swatch" style={{ background: swatch }} />
        <Text variant="label" numberOfLines={1}>
          {label}
        </Text>
      </Row>
      {value ? (
        <Row gap={8} style={{ flexShrink: 0 }}>
          {detail ? (
            <Text variant="label" color="textMuted" numeric>
              {detail}
            </Text>
          ) : null}
          <Text variant="label" numeric style={{ fontWeight: 620 }}>
            {value}
          </Text>
        </Row>
      ) : null}
    </Row>
  );
}

/**
 * Every instalment of a loan as a cell: filled once paid, half for a part
 * payment, red when overdue, a ring for the next one due.
 */
export function EmiStrip({ schedule, prior = 0, stampIn }: {
  schedule: readonly ScheduleRow[];
  /** EMIs paid before the loan was added to Payoff (a loan added part-way); shown as paid cells first. */
  prior?: number;
  stampIn?: boolean;
}) {
  const next = schedule.find((r) => r.status !== 'paid');
  const total = prior + schedule.length;
  const paid = prior + schedule.filter((r) => r.status === 'paid').length;
  const overdue = schedule.filter((r) => r.status === 'overdue' || (r.status === 'partial' && r.pastDue)).length;
  const label = `${paid} of ${total} EMIs paid${overdue ? `, ${overdue} overdue` : ''}`;
  if (total > 96) return <ProgressBar value={total ? paid / total : 0} label={label} />;
  const stamp = (i: number) => (stampIn ? ({ '--i': i } as CSSProperties) : undefined);
  return (
    <div
      className={`emi-strip${total > 30 ? ' dense' : ''}${stampIn ? ' stamp-in' : ''}`}
      role="img"
      aria-label={label}
      style={{ '--cols': Math.min(total, 30) } as CSSProperties}
    >
      {Array.from({ length: prior }, (_, i) => (
        <span key={`prior-${i}`} className="emi-cell paid" style={stamp(i)} />
      ))}
      {schedule.map((r, i) => {
        const state = r.status === 'pending' ? (r === next ? 'next' : '') : r.status;
        return <span key={r.seq} className={`emi-cell ${state}`} style={stamp(prior + i)} />;
      })}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={28} />
      </div>
      <Text variant="title" align="center" as="h2">
        {title}
      </Text>
      {body ? (
        <Text color="textMuted" align="center" style={{ maxWidth: 360 }}>
          {body}
        </Text>
      ) : null}
      {action}
    </div>
  );
}

const CALLOUT: Record<'info' | 'warning' | 'danger' | 'success', { fg: ColorKey; bg: ColorKey; icon: IconName }> = {
  info: { fg: 'info', bg: 'infoSoft', icon: 'information-circle' },
  warning: { fg: 'warning', bg: 'warningSoft', icon: 'warning' },
  danger: { fg: 'danger', bg: 'dangerSoft', icon: 'alert-circle' },
  success: { fg: 'success', bg: 'successSoft', icon: 'checkmark-circle' },
};

export function Callout({ tone = 'info', title, children, icon }: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children?: ReactNode;
  icon?: IconName;
}) {
  const map = CALLOUT[tone];
  return (
    <div className="callout" style={{ background: color(map.bg) }} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={icon ?? map.icon} color={map.fg} />
      <div className="stack grow" style={{ gap: 4 }}>
        {title ? <Text variant="bodyStrong">{title}</Text> : null}
        {typeof children === 'string' ? (
          <Text variant="label" color="textMuted">
            {children}
          </Text>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export function ListRow({ title, subtitle, right, onClick, href, left, ariaLabel }: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  left?: ReactNode;
  onClick?: () => void;
  href?: string;
  ariaLabel?: string;
}) {
  const body = (
    <>
      {left}
      <div className="stack grow" style={{ gap: 2 }}>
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
      </div>
      {right}
      {onClick || href ? <Icon name="chevron-forward" size={16} color="textFaint" /> : null}
    </>
  );
  if (href) {
    return (
      <Link href={href} className="list-row" aria-label={ariaLabel}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className="list-row" onClick={onClick} aria-label={ariaLabel}>
        {body}
      </button>
    );
  }
  return <div className="list-row">{body}</div>;
}

/** A label and its value on one line. A long value wraps; the label keeps its width. For notes, use `NotesBlock`. */
export function KeyValue({ label, value, valueColor }: { label: string; value: ReactNode; valueColor?: ColorKey }) {
  return (
    <div className="kv">
      <Text variant="label" color="textMuted" style={{ flex: '1 0 auto', maxWidth: '55%' }}>
        {label}
      </Text>
      {typeof value === 'string' ? (
        <Text variant="label" numeric color={valueColor ?? 'text'} align="right" style={{ fontWeight: 600, flexShrink: 1 }}>
          {value}
        </Text>
      ) : (
        value
      )}
    </div>
  );
}

/** The add button: icon and a short word, so its job is never a guess. */
export function Fab({ href, label = 'Add', text = 'Add' }: { href: string; label?: string; text?: string }) {
  return (
    <Link href={href} className="fab" aria-label={label} title={label}>
      <Icon name="add" size={22} strokeWidth={2.4} />
      {text}
    </Link>
  );
}

/** A card that is also a link (whole card clickable). */
export function CardLink({ href, children, ariaLabel }: { href: string; children: ReactNode; ariaLabel?: string }) {
  return (
    <Link href={href} className="pressable-card" aria-label={ariaLabel}>
      <Card>{children}</Card>
    </Link>
  );
}
