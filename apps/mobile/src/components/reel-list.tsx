import type { Reel } from '@investinder/contracts';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSession } from '@/lib/session';
import { ReelView } from './reel';

interface ReelListProps {
  reels: Reel[];
  source: 'discover' | 'following';
  onInterest?: (reel: Reel) => void;
  onPass?: (reel: Reel) => void;
  onEndReached: () => void;
}

/** Videos stop, and watching stops counting, on another tab or in the background. */
function useOnScreen(): boolean {
  const focused = useIsFocused();
  const [open, setOpen] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setOpen(state === 'active'));
    return () => listener.remove();
  }, []);
  return focused && open;
}

/** Full-screen pager. Two reels either side stay mounted, so the next two are already loading. */
export function ReelList({ reels, source, onInterest, onPass, onEndReached }: ReelListProps) {
  const list = useRef<FlatList<Reel>>(null);
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState(0);
  const still = useReducedMotion();
  const onScreen = useOnScreen();
  const { watched } = useSession();

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setHeight(Math.round(event.nativeEvent.layout.height));
  }, []);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (height > 0) setActive(Math.round(event.nativeEvent.contentOffset.y / height));
  };

  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      {height > 0 ? (
        <FlatList
          ref={list}
          data={reels}
          keyExtractor={(reel) => reel.post.id}
          getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={64}
          initialNumToRender={3}
          maxToRenderPerBatch={2}
          windowSize={5}
          onEndReached={onEndReached}
          onEndReachedThreshold={3}
          extraData={`${active}:${onScreen}`}
          renderItem={({ item, index }) => (
            <ReelView
              reel={item}
              height={height}
              active={onScreen && index === active}
              onWatched={(watchedMs) =>
                watched({ postId: item.post.id, source, watchedMs: Math.min(watchedMs, 3_600_000) })
              }
              onOpenProfile={() => router.push(`/startup/${item.startup.slug}`)}
              {...(index < reels.length - 1
                ? {
                    onNext: () =>
                      list.current?.scrollToIndex({ index: index + 1, animated: !still }),
                  }
                : {})}
              {...(onInterest ? { onInterest: () => onInterest(item) } : {})}
              {...(onPass ? { onPass: () => onPass(item) } : {})}
            />
          )}
        />
      ) : null}
    </View>
  );
}
