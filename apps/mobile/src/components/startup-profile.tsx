import {
  DISCLAIMER,
  sectorLabel,
  stageLabel,
  type Post,
  type StartupProfile,
} from '@investinder/contracts';
import { plural } from '@investinder/core';
import { space } from '@investinder/tokens';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSession } from '@/lib/session';
import { PostRow } from './post';
import { StreakPanelView } from './streak';
import { Hairline, Notice, Row, T } from './ui';

/** Used for the public profile and the founder's own. The disclaimer is always at the end. */
export function StartupProfileView({
  profile,
  actions,
  postActions,
  above,
}: {
  profile: StartupProfile;
  actions?: ReactNode;
  postActions?: (post: Post) => ReactNode;
  /** Shown between the streak and the updates. */
  above?: ReactNode;
}) {
  const { api, persona } = useSession();
  const posts = useInfiniteQuery({
    queryKey: [persona, 'posts', profile.slug],
    queryFn: ({ pageParam }) => api.startups.posts(profile.slug, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    // Look again while a video is being prepared, so that it appears without a refresh.
    refetchInterval: ({ state }) =>
      state.data?.pages[0]?.items.some((post) => post.status === 'processing') ? 4_000 : false,
  });
  const items = posts.data?.pages.flatMap((page) => page.items) ?? [];
  const queries = useQueryClient();
  const processing = items.filter((post) => post.status === 'processing').length;
  const before = useRef(processing);
  useEffect(() => {
    // An update just went live, so the streak above the list has changed too.
    if (processing < before.current) void queries.invalidateQueries({ queryKey: [persona] });
    before.current = processing;
  }, [processing, persona, queries]);
  return (
    <FlatList
      data={items}
      keyExtractor={(post) => post.id}
      onEndReached={() => {
        if (posts.hasNextPage && !posts.isFetching) void posts.fetchNextPage();
      }}
      ListHeaderComponent={
        <View>
          <View style={styles.intro}>
            <T variant="heading">{profile.oneLiner}</T>
            <T tone="secondary">
              {sectorLabel[profile.sector]} · {stageLabel[profile.stage]} · {profile.city}
            </T>
            <T>{profile.about}</T>
            <T variant="caption" tone="secondary">
              {plural(profile.followers, 'follower')} · {plural(profile.postCount, 'update')}
            </T>
            {actions}
          </View>
          <Hairline />
          <StreakPanelView panel={profile.panel} />
          {above}
          <Hairline />
        </View>
      }
      renderItem={({ item }) => (
        <Row>
          <PostRow post={item} />
          {postActions?.(item)}
        </Row>
      )}
      ListEmptyComponent={
        posts.isError ? (
          <Notice
            title="Updates did not load"
            action={{ label: 'Try again', onPress: () => void posts.refetch() }}
          />
        ) : posts.isSuccess ? (
          <Notice title="No updates yet" detail="The first one will show up here." />
        ) : undefined
      }
      ListFooterComponent={
        <T variant="caption" tone="secondary" style={styles.disclaimer}>
          {DISCLAIMER}
        </T>
      }
    />
  );
}

const styles = StyleSheet.create({
  intro: { padding: space.md, gap: space.sm },
  disclaimer: { padding: space.md, paddingBottom: space.xxl },
});
