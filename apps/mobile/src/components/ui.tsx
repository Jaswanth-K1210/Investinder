import { ApiError } from '@investinder/api-client';
import { color, layout, space, type } from '@investinder/tokens';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const variants = StyleSheet.create({
  title: { fontSize: type.title.size, lineHeight: type.title.line, fontWeight: type.title.weight },
  heading: {
    fontSize: type.heading.size,
    lineHeight: type.heading.line,
    fontWeight: type.heading.weight,
  },
  body: { fontSize: type.body.size, lineHeight: type.body.line },
  label: { fontSize: type.label.size, lineHeight: type.label.line, fontWeight: type.label.weight },
  caption: { fontSize: type.caption.size, lineHeight: type.caption.line },
});

interface TProps extends TextProps {
  variant?: keyof typeof variants;
  tone?: 'text' | 'secondary' | 'onReel';
}
const tones = { text: color.text, secondary: color.textSecondary, onReel: color.onReel };

/** All text goes through here. There is no accent tone, because accent fails contrast as body text. */
export function T({ variant = 'body', tone = 'text', style, ...props }: TProps) {
  const heading = variant === 'title' || variant === 'heading';
  return (
    <Text
      {...(heading ? { accessibilityRole: 'header' } : {})}
      {...props}
      style={[variants[variant], { color: tones[tone] }, style]}
    />
  );
}

export function Screen({
  title,
  children,
  right,
  onLongPressTitle,
}: {
  title?: string;
  children: ReactNode;
  right?: ReactNode;
  onLongPressTitle?: () => void;
}) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      {title ? (
        <View style={styles.header}>
          <Pressable
            accessible={false}
            onLongPress={onLongPressTitle}
            disabled={!onLongPressTitle}
            style={styles.grow}
          >
            <T variant="title">{title}</T>
          </Pressable>
          {right}
        </View>
      ) : null}
      {children}
    </SafeAreaView>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'plain' | 'quiet';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && styles.primary,
        kind === 'plain' && styles.plain,
        (pressed || disabled) && styles.dim,
        style,
      ]}
    >
      <T style={[styles.buttonText, kind === 'primary' && styles.primaryText]}>{label}</T>
    </Pressable>
  );
}

export function Row({
  children,
  onPress,
  label,
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
}) {
  if (!onPress) return <View style={styles.row}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.dim]}
    >
      {children}
    </Pressable>
  );
}

export const Hairline = () => <View style={styles.hairline} />;

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const percent = Math.round(value * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

export function Notice({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <T variant="heading">{title}</T>
      {detail ? (
        <T tone="secondary" style={styles.centered}>
          {detail}
        </T>
      ) : null}
      {action ? <Button kind="plain" {...action} /> : null}
    </View>
  );
}

export function errorText(error: unknown): { title: string; detail: string } {
  if (error instanceof ApiError) {
    if (error.code === 'offline')
      return { title: 'You are offline', detail: 'Check your connection, then try again.' };
    if (error.reason === 'feed_closed')
      return { title: 'Not open yet', detail: 'Investors can watch updates here once we open.' };
    if (error.code === 'not_found')
      return { title: 'Nothing here', detail: 'This page may have been removed.' };
  }
  return {
    title: 'That did not load',
    detail: 'Something went wrong on our side. Please try again.',
  };
}

/** Loading, offline, error and empty states for one request, so no screen can forget one. */
export function QueryView<Data>({
  query,
  empty,
  isEmpty,
  children,
}: {
  query: UseQueryResult<Data>;
  empty?: { title: string; detail: string; action?: { label: string; onPress: () => void } };
  isEmpty?: (data: Data) => boolean;
  children: (data: Data) => ReactNode;
}) {
  if (query.data !== undefined && !query.isError) {
    if (empty && isEmpty?.(query.data)) return <Notice {...empty} />;
    return children(query.data);
  }
  if (query.isError) {
    return (
      <Notice
        {...errorText(query.error)}
        action={{ label: 'Try again', onPress: () => void query.refetch() }}
      />
    );
  }
  return (
    <View style={styles.notice} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <ActivityIndicator color={color.text} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: space.md,
  },
  grow: { flex: 1 },
  button: {
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  primary: { backgroundColor: color.text },
  plain: { borderWidth: 1, borderColor: color.text },
  buttonText: { fontWeight: '600' },
  primaryText: { color: color.background },
  dim: { opacity: 0.45 },
  row: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderBottomWidth: layout.hairline,
    borderBottomColor: color.hairline,
    gap: space.xs,
  },
  hairline: { height: layout.hairline, backgroundColor: color.hairline },
  track: { height: 4, borderRadius: 2, backgroundColor: color.hairline, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: color.accent },
  notice: {
    flex: 1,
    minHeight: 240,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    gap: space.sm,
  },
  centered: { textAlign: 'center' },
});
