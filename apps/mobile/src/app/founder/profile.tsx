import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { OutboxList } from '@/components/outbox-list';
import { PostActions } from '@/components/post-actions';
import { StartupProfileView } from '@/components/startup-profile';
import { StreakControls } from '@/components/streak-controls';
import { Button, QueryView, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function FounderProfile() {
  const { api, demo } = useSession();
  const profile = useQuery({
    queryKey: ['startup', 'profile'],
    queryFn: async () => {
      const { startup } = await api.account.get();
      if (!startup) throw new Error('Not a startup account');
      return api.startups.get(startup.slug);
    },
    refetchOnMount: 'always',
  });
  return (
    <Screen
      title={profile.data?.name ?? 'Profile'}
      {...(demo ? { onLongPressTitle: () => router.push('/demo') } : {})}
      right={<Button kind="quiet" label="Settings" onPress={() => router.push('/settings')} />}
    >
      <QueryView query={profile}>
        {(data) => (
          <StartupProfileView
            profile={data}
            above={
              <>
                <StreakControls />
                <OutboxList />
              </>
            }
            postActions={(post) => <PostActions post={post} />}
          />
        )}
      </QueryView>
    </Screen>
  );
}
