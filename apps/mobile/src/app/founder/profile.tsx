import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StartupProfileView } from '@/components/startup-profile';
import { Button, Notice, QueryView, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function FounderProfile() {
  const { api, demo } = useSession();
  const queries = useQueryClient();
  const [removing, setRemoving] = useState<string | null>(null);
  const profile = useQuery({
    queryKey: ['startup', 'profile'],
    queryFn: async () => {
      const { startup } = await api.account.get();
      if (!startup) throw new Error('Not a startup account');
      return api.startups.get(startup.slug);
    },
    refetchOnMount: 'always',
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.posts.remove(id),
    onSettled: () => {
      setRemoving(null);
      return queries.invalidateQueries({ queryKey: ['startup'] });
    },
  });
  return (
    <Screen
      title={profile.data?.name ?? 'Profile'}
      {...(demo ? { onLongPressTitle: () => router.push('/demo') } : {})}
      right={<Button kind="quiet" label="Settings" onPress={() => router.push('/settings')} />}
    >
      {remove.isError ? (
        <Notice title="The update was not deleted" detail="Please try again." />
      ) : null}
      <QueryView query={profile}>
        {(data) => (
          <StartupProfileView
            profile={data}
            postActions={(id) =>
              removing === id ? (
                <View style={styles.confirm}>
                  <Button kind="plain" label="Delete for good" onPress={() => remove.mutate(id)} />
                  <Button kind="quiet" label="Keep" onPress={() => setRemoving(null)} />
                </View>
              ) : (
                <Button
                  kind="quiet"
                  label="Delete update"
                  style={styles.start}
                  onPress={() => setRemoving(id)}
                />
              )
            }
          />
        )}
      </QueryView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  confirm: { flexDirection: 'row' },
  start: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
