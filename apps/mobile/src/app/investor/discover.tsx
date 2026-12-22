import { ApiError } from '@investinder/api-client';
import type { Reel } from '@investinder/contracts';
import { color, space } from '@investinder/tokens';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReelList } from '@/components/reel-list';
import { Button, errorText, Notice, T } from '@/components/ui';
import { createPendingActions, type PendingAction } from '@/lib/pending-action';
import { useApi } from '@/lib/session';

function swipeProblem(name: string, error: unknown): string {
  if (error instanceof ApiError && error.reason === 'not_verified')
    return 'Only verified investors can show interest. You can get verified from your profile.';
  return `${name} did not get through. Please try again.`;
}

export default function Discover() {
  const api = useApi();
  const queries = useQueryClient();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const actions = useMemo(() => createPendingActions(setPending), []);

  const feed = useInfiniteQuery({
    queryKey: ['investor', 'discover'],
    queryFn: ({ pageParam }) => api.feed.discover(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  // Closing or leaving the app must not lose a swipe.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') actions.flush();
    });
    return () => {
      subscription.remove();
      actions.flush();
    };
  }, [actions]);

  const act = useCallback(
    (reel: Reel, label: string, send: () => Promise<unknown>) => {
      const id = reel.startup.id;
      const show = () => setHidden((before) => new Set([...before].filter((item) => item !== id)));
      setProblem(null);
      setHidden((before) => new Set(before).add(id));
      actions.start({
        label,
        undo: show,
        commit: () =>
          void send().then(
            () =>
              queries.invalidateQueries({
                queryKey: ['investor'],
                predicate: ({ queryKey }) => queryKey[1] !== 'discover',
              }),
            (error: unknown) => {
              show();
              setProblem(swipeProblem(reel.startup.name, error));
            },
          ),
      });
    },
    [actions, queries],
  );

  const reels = (feed.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (reel) => !hidden.has(reel.startup.id),
  );
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      {feed.isError ? (
        <Notice
          {...errorText(feed.error)}
          action={{ label: 'Try again', onPress: () => void feed.refetch() }}
        />
      ) : feed.isPending ? (
        <Notice title="Loading reels" />
      ) : reels.length === 0 ? (
        <Notice
          title="You are all caught up"
          detail="New updates show up here as founders post them."
          action={{ label: 'Check again', onPress: () => void feed.refetch() }}
        />
      ) : (
        <ReelList
          reels={reels}
          source="discover"
          onEndReached={() => {
            if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage();
          }}
          onInterest={(reel) =>
            act(reel, `Interest in ${reel.startup.name}`, () =>
              api.interests.express(reel.startup.id, reel.post.id),
            )
          }
          onPass={(reel) =>
            act(reel, `Passed on ${reel.startup.name} for now`, () =>
              api.startups.pass(reel.startup.id),
            )
          }
        />
      )}
      {pending || problem ? (
        <View style={styles.toast} accessibilityLiveRegion="assertive">
          <T style={styles.grow}>{pending?.label ?? problem}</T>
          {pending ? <Button kind="quiet" label="Undo" onPress={actions.undo} /> : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: space.md,
    borderTopWidth: 1,
    borderTopColor: color.hairline,
    backgroundColor: color.background,
  },
  grow: { flex: 1 },
});
