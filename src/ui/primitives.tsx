import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
  type PressableProps,
  type StyleProp,
  type TextProps as RNTextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { radius, space, type, useColors, type Palette, type TypeVariant } from './theme';

type ColorKey = keyof Omit<Palette, 'chart'>;

export interface TextProps extends RNTextProps {
  variant?: TypeVariant;
  color?: ColorKey;
  /** Tabular figures so amounts line up in lists. */
  numeric?: boolean;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', color = 'text', numeric, align, style, ...rest }: TextProps) {
  const colors = useColors();
  return (
    <RNText
      {...rest}
      style={[type[variant], { color: colors[color] }, numeric && styles.numeric, align ? { textAlign: align } : null, style]}
    />
  );
}

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
}

/** Page container: safe area, background, optional scroll, optional pinned footer. */
export function Screen({ children, scroll = true, edges = ['bottom'], contentStyle, footer }: ScreenProps) {
  const colors = useColors();
  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: colors.background }]}>
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.screenContent, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, contentStyle]}>{children}</View>
      )}
      {footer ? <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

/** Scrollable page body for tab screens (the tab bar and header handle safe areas). */
export function ScrollPage({ children, contentStyle }: { children: ReactNode; contentStyle?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.screenContent, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, padded && styles.cardPadded, style]}>
      {children}
    </View>
  );
}

export function Row({ children, style, gap = space.sm, align = 'center', justify = 'flex-start', wrap }: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  wrap?: boolean;
}) {
  return <View style={[{ flexDirection: 'row', alignItems: align, justifyContent: justify, gap, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

export function Stack({ children, gap = space.md, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, style]} />;
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  size?: 'md' | 'sm';
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  fullWidth?: boolean;
}

export function Button({ title, variant = 'primary', loading, size = 'md', icon, style, disabled, fullWidth, ...rest }: ButtonProps) {
  const colors = useColors();
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
    danger: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerSoft },
  };
  const p = palette[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSm,
        { backgroundColor: p.bg, borderColor: p.border, opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1 },
        fullWidth && { alignSelf: 'stretch' },
        style,
      ]}
      {...rest}
    >
      {loading ? <ActivityIndicator color={p.fg} /> : icon}
      <RNText style={[size === 'sm' ? type.label : type.bodyStrong, { color: p.fg }]}>{title}</RNText>
    </Pressable>
  );
}

/** On desktop browsers keep pages a readable width, centred. */
export const WIDE: ViewStyle = Platform.OS === 'web' ? { width: '100%', maxWidth: 880, alignSelf: 'center' } : {};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  numeric: { fontVariant: ['tabular-nums'] },
  screenContent: { padding: space.lg, gap: space.lg, paddingBottom: space.xxxl * 3, ...WIDE },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  cardPadded: { padding: space.lg },
  button: {
    minHeight: 48,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonSm: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.sm },
});
