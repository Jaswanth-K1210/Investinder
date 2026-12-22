import { progress, timeLeft } from '@investinder/core';
import { space } from '@investinder/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { MatchRow } from '@/components/match-row';
import { StreakBadge } from '@/components/streak';
import { Button, ProgressBar, QueryView, Row, Screen, T } from '@/components/ui';
import { useApi } from '@/lib/session';
import { useNow } from '@/lib/use-now';

export default function InvestorMatches() {
  const api = useApi();
  const now = useNow();
  const queries = useQueryClient();
  const query = useQuery({
    queryKey: ['investor', 'connections'],
    queryFn: async () => {
      const [matches, interests, cooldowns] = await Promise.all([
        api.matches.list(),
        api.interests.list(),
        api.cooldowns.list(),
      ]);
      return {
        matches,
        interests: interests.filter((item) => item.status !== 'accepted'),
        cooldowns,
      };
    },
    refetchOnMount: 'always',
  });
  const withdraw = useMutation({
    mutationFn: (id: string) => api.interests.withdraw(id),
    onSettled: () => queries.invalidateQueries({ queryKey: ['investor'] }),
  });
  return (
    <Screen title="Matches">
      <QueryView
        query={query}
        isEmpty={(data) =>
          data.matches.length + data.interests.length + data.cooldowns.length === 0
        }
        empty={{
          title: 'No matches yet',
          detail: 'Express interest in a startup. If they accept, a private chat opens here.',
          action: { label: 'Go to Discover', onPress: () => router.navigate('/investor/discover') },
        }}
      >
        {({ matches, interests, cooldowns }) => (
          <ScrollView>
            {matches.length > 0 ? (
              <T variant="label" style={styles.section}>
                Chats
              </T>
            ) : null}
            {matches.map((match) => (
              <MatchRow key={match.id} match={match} name={match.startup.name} />
            ))}
            {interests.length > 0 ? (
              <T variant="label" style={styles.section}>
                Your interest
              </T>
            ) : null}
            {interests.map((interest) => (
              <Row key={interest.id}>
                <T variant="heading" accessibilityRole="text">
                  {interest.startup.name}
                </T>
                <StreakBadge streak={interest.startup.streak} />
                {interest.status === 'pending' ? (
                  <View style={styles.line}>
                    <T tone="secondary" style={styles.grow}>
                      Waiting for a reply. {timeLeft(new Date(interest.expiresAt), now)}
                    </T>
                    <Button
                      kind="quiet"
                      label="Withdraw"
                      onPress={() => withdraw.mutate(interest.id)}
                    />
                  </View>
                ) : (
                  <T tone="secondary">
                    {interest.status === 'declined'
                      ? 'Not a fit right now'
                      : interest.status === 'withdrawn'
                        ? 'You withdrew this'
                        : 'No reply within 30 days'}
                  </T>
                )}
              </Row>
            ))}
            {cooldowns.length > 0 ? (
              <T variant="label" style={styles.section}>
                Passed for now
              </T>
            ) : null}
            {cooldowns.map((cooldown) => {
              const left = timeLeft(new Date(cooldown.hiddenUntil), now);
              return (
                <Row key={cooldown.startup.id}>
                  <T variant="heading" accessibilityRole="text">
                    {cooldown.startup.name}
                  </T>
                  <T tone="secondary">Back in Discover after a new update. {left}</T>
                  <ProgressBar
                    label={`${cooldown.startup.name} cooldown. ${left}`}
                    value={progress(
                      new Date(cooldown.passedAt),
                      new Date(cooldown.hiddenUntil),
                      now,
                    )}
                  />
                </Row>
              );
            })}
          </ScrollView>
        )}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.xs },
  line: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
});
