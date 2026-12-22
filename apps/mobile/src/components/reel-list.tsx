import type { Reel } from '@investinder/contracts';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ReelView } from './reel';

interface ReelListProps {
  reels: Reel[];
  onInterest?: (reel: Reel) => void;
  onPass?: (reel: Reel) => void;
  onEndReached: () => void;
}

/** Full-screen pager. Two reels either side stay mounted, so the next two are already loading. */
export function ReelList({ reels, onInterest, onPass, onEndReached }: ReelListProps) {
  const list = useRef<FlatList<Reel>>(null);
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState(0);
  const still = useReducedMotion();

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
          extraData={active}
          renderItem={({ item, index }) => (
            <ReelView
              reel={item}
              height={height}
              active={index === active}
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
