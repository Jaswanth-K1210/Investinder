import { color } from '@investinder/tokens';
import { useInfiniteQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReelList } from '@/components/reel-list';
import { errorText, Notice } from '@/components/ui';
import { useApi } from '@/lib/session';

export default function Following() {
  const api = useApi();
  const feed = useInfiniteQuery({
    queryKey: ['investor', 'following'],
    queryFn: ({ pageParam }) => api.feed.following(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const reels = feed.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: color.background }}>
      {feed.isError ? (
        <Notice
          {...errorText(feed.error)}
          action={{ label: 'Try again', onPress: () => void feed.refetch() }}
        />
      ) : feed.isPending ? (
        <Notice title="Loading reels" />
      ) : reels.length === 0 ? (
        <Notice
          title="Nobody followed yet"
          detail="Follow a startup from its profile to see every update here."
        />
      ) : (
        <ReelList
          reels={reels}
          source="following"
          onEndReached={() => {
            if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage();
          }}
        />
      )}
    </SafeAreaView>
  );
}
