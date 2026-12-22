import { space } from '@investinder/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useApi } from '@/lib/session';
import { Button, T } from './ui';

/** Shown to the team only, under their own streak. */
export function StreakControls() {
  const api = useApi();
  const queries = useQueryClient();
  const controls = useQuery({
    queryKey: ['startup', 'controls'],
    queryFn: () => api.streak.controls(),
    refetchOnMount: 'always',
  });
  const shield = useMutation({
    mutationFn: (closedAt: string) => api.streak.useShield(closedAt),
    onSettled: () => queries.invalidateQueries({ queryKey: ['startup'] }),
  });
  if (!controls.data) return null;
  const { atRiskWindow, shieldDeadline, shieldAvailable } = controls.data;
  const until = shieldDeadline
    ? new Date(shieldDeadline).toLocaleString('en-IN', {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
  return (
    <View style={styles.all}>
      {atRiskWindow ? (
        <>
          <T>
            Life happens. This month’s shield keeps your streak where it is, if you use it before{' '}
            {until}.
          </T>
          <Button
            label="Use shield"
            style={styles.start}
            disabled={shield.isPending}
            onPress={() => shield.mutate(atRiskWindow.closedAt)}
          />
        </>
      ) : (
        <T variant="caption" tone="secondary">
          {shieldAvailable
            ? 'You have a shield this month, in case you miss a window.'
            : 'This month’s shield is used. The next one comes with the new month.'}
        </T>
      )}
      {shield.isError ? (
        <T accessibilityLiveRegion="assertive">
          The shield was not used. Check your connection and try again.
        </T>
      ) : null}
      <Button
        kind="quiet"
        label="Change how often you post"
        style={[styles.start, styles.flush]}
        onPress={() => router.push('/cadence')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: space.md, paddingBottom: space.md, gap: space.sm },
  start: { alignSelf: 'flex-start' },
  flush: { paddingHorizontal: 0 },
});
