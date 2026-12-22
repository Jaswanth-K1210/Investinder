import { plural, timeLeft } from '@investinder/core';
import { space } from '@investinder/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { InvestorDetails } from '@/components/investor-details';
import { MatchRow } from '@/components/match-row';
import { PostRow } from '@/components/post';
import { Button, Notice, QueryView, Row, Screen, T } from '@/components/ui';
import { useApi } from '@/lib/session';
import { useNow } from '@/lib/use-now';

export default function FounderMatches() {
  const api = useApi();
  const now = useNow();
  const queries = useQueryClient();
  const query = useQuery({
    queryKey: ['startup', 'connections'],
    queryFn: async () => {
      const [interests, matches] = await Promise.all([api.interests.list(), api.matches.list()]);
      return { pending: interests.filter((item) => item.status === 'pending'), matches };
    },
    refetchOnMount: 'always',
  });
  const answer = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      accept ? api.interests.accept(id) : api.interests.decline(id),
    onSuccess: (interest) => {
      if (interest.matchId) router.push(`/chat/${interest.matchId}`);
    },
    onSettled: () => queries.invalidateQueries({ queryKey: ['startup'] }),
  });
  return (
    <Screen title="Matches">
      {answer.isError ? (
        <Notice title="That did not go through" detail="The interest may have been withdrawn." />
      ) : null}
      <QueryView
        query={query}
        isEmpty={(data) => data.pending.length + data.matches.length === 0}
        empty={{
          title: 'No interest yet',
          detail:
            'When a verified investor is interested, you will see them and the reel that caught their eye.',
        }}
      >
        {({ pending, matches }) => (
          <ScrollView>
            {pending.length > 0 ? (
              <T variant="label" style={styles.section}>
                {plural(pending.length, 'investor')} interested
              </T>
            ) : null}
            {pending.map((interest) => (
              <Row key={interest.id}>
                <InvestorDetails investor={interest.investor} />
                {interest.triggerPost ? (
                  <View style={styles.trigger}>
                    <T variant="label">The update that caught their eye</T>
                    <PostRow post={interest.triggerPost} />
                  </View>
                ) : null}
                <View style={styles.answers}>
                  <Button
                    label={`Accept ${interest.investor.name}`}
                    onPress={() => answer.mutate({ id: interest.id, accept: true })}
                  />
                  <Button
                    kind="plain"
                    label="Not now"
                    onPress={() => answer.mutate({ id: interest.id, accept: false })}
                  />
                </View>
                <T variant="caption" tone="secondary">
                  {timeLeft(new Date(interest.expiresAt), now)}
                </T>
              </Row>
            ))}
            {matches.length > 0 ? (
              <T variant="label" style={styles.section}>
                Chats
              </T>
            ) : null}
            {matches.map((match) => (
              <MatchRow key={match.id} match={match} name={match.investor.name} />
            ))}
          </ScrollView>
        )}
      </QueryView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  section: { paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.xs },
  trigger: { gap: space.sm, paddingTop: space.md },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.md },
});
