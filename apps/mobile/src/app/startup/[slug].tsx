import { space } from '@investinder/tokens';
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { StartupProfileView } from '@/components/startup-profile';
import { BackButton } from '@/components/back-button';
import { Button, QueryView, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function StartupScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { api, persona, phase, watched } = useSession();
  const queries = useQueryClient();
  const key = [persona, 'startup', slug];
  const profile = useQuery({ queryKey: key, queryFn: () => api.startups.get(slug) });
  const startupId = profile.data?.id;
  useEffect(() => {
    if (startupId) watched({ startupId });
  }, [startupId, watched]);
  const follow = useMutation({
    mutationFn: ({ id, following }: { id: string; following: boolean }) =>
      following ? api.startups.unfollow(id) : api.startups.follow(id),
    onSettled: () => queries.invalidateQueries({ queryKey: [persona] }),
  });
  return (
    <Screen title={profile.data?.name ?? 'Startup'} right={<BackButton />}>
      <QueryView query={profile}>
        {(data) => {
          const { following, matchId, interest } = data.relationship;
          return (
            <StartupProfileView
              profile={data}
              actions={
                phase !== 'ready' ? (
                  <Button
                    kind="plain"
                    label="Sign in to follow"
                    style={styles.start}
                    onPress={() => router.push('/join')}
                  />
                ) : persona === 'investor' ? (
                  <View style={styles.actions}>
                    <Button
                      kind={following ? 'plain' : 'primary'}
                      label={following ? 'Following' : 'Follow'}
                      onPress={() => follow.mutate({ id: data.id, following })}
                    />
                    {matchId ? (
                      <Button
                        kind="plain"
                        label="Open chat"
                        onPress={() => router.push(`/chat/${matchId}`)}
                      />
                    ) : null}
                    {interest === 'pending' ? (
                      <Button
                        kind="plain"
                        label="Interest sent"
                        disabled
                        onPress={() => undefined}
                      />
                    ) : null}
                  </View>
                ) : null
              }
            />
          );
        }}
      </QueryView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.sm },
});
