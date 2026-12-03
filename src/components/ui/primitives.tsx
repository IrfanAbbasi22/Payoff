import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

import type { ColorKey, TypeVariant } from './theme';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

export interface TextProps {
  children?: ReactNode;
  variant?: TypeVariant;
  color?: ColorKey;
  /** Tabular figures so amounts line up in lists. */
  numeric?: boolean;
  align?: CSSProperties['textAlign'];
  /** Truncate to this many lines (1 or 2). */
  numberOfLines?: 1 | 2;
  style?: CSSProperties;
  className?: string;
  id?: string;
  as?: 'span' | 'h1' | 'h2' | 'p';
}

export function Text({ children, variant = 'body', color = 'text', numeric, align, numberOfLines, style, className, id, as: Tag = 'span' }: TextProps) {
  return (
    <Tag
      id={id}
      className={cx('t', `t-${variant}`, numeric && 'numeric', numberOfLines && `lines-${numberOfLines}`, className)}
      style={{ color: `var(--${color})`, textAlign: align, ...style }}
    >
      {children}
    </Tag>
  );
}

export function Card({ children, style, padded = true, list }: { children: ReactNode; style?: CSSProperties; padded?: boolean; list?: boolean }) {
  return <div className={cx('card', list ? 'card-list' : padded && 'card-padded')} style={style}>{children}</div>;
}

export function Row({ children, style, gap = 8, align = 'center', justify = 'flex-start', wrap, className }: {
  children: ReactNode;
  style?: CSSProperties;
  gap?: number;
  align?: CSSProperties['alignItems'];
  justify?: CSSProperties['justifyContent'];
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('row', className)} style={{ alignItems: align, justifyContent: justify, gap, flexWrap: wrap ? 'wrap' : 'nowrap', ...style }}>
      {children}
    </div>
  );
}

export function Stack({ children, gap = 12, style, className }: { children: ReactNode; gap?: number; style?: CSSProperties; className?: string }) {
  return (
    <div className={cx('stack', className)} style={{ gap, ...style }}>
      {children}
    </div>
  );
}

export function Divider({ style }: { style?: CSSProperties }) {
  return <hr className="divider" style={style} />;
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" role="status" aria-label="Loading" style={{ width: size, height: size }} />;
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'title'> {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  size?: 'md' | 'sm';
  icon?: ReactNode;
  fullWidth?: boolean;
}

export function Button({ title, variant = 'primary', loading, size = 'md', icon, disabled, fullWidth, className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', fullWidth && 'btn-full', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={size === 'sm' ? 14 : 18} /> : icon}
      {title}
    </button>
  );
}

/** Inline text button, e.g. "Show details". */
export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="link-btn" onClick={onClick}>
      {children}
    </button>
  );
}
