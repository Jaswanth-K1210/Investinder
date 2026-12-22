import type { Reel } from '@investinder/contracts';
import { sinceLastSeenText } from '@investinder/core';
import { color, layout, space } from '@investinder/tokens';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { imageSource, videoSource } from '@/lib/demo-media';
import { MetricsView } from './post';
import { StreakBadge } from './streak';
import { T } from './ui';

const SWIPE_DISTANCE = 80;

interface ReelProps {
  reel: Reel;
  height: number;
  active: boolean;
  onOpenProfile: () => void;
  onNext?: () => void;
  /** Left out where swiping has no meaning, such as Following. */
  onInterest?: () => void;
  onPass?: () => void;
  /** Called when the reel leaves the screen, with how long it played or was looked at. */
  onWatched?: (ms: number) => void;
}

function Player({ source, active, paused }: { source: string; active: boolean; paused: boolean }) {
  const player = useVideoPlayer(videoSource(source), (created) => {
    created.loop = true;
    created.muted = true;
  });
  const playing = active && !paused;
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);
  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="cover"
      // In a browser a video keeps its own size unless width and height are given.
      style={[StyleSheet.absoluteFill, styles.video]}
    />
  );
}

function useWatchTime(active: boolean, counting: boolean, onWatched?: (ms: number) => void) {
  const total = useRef(0);
  const report = useEffectEvent((ms: number) => onWatched?.(ms));
  useEffect(() => {
    if (!counting) return;
    const start = Date.now();
    return () => {
      total.current += Date.now() - start;
    };
  }, [counting]);
  // After the one above, so the last stretch is already counted.
  useEffect(() => {
    if (!active) return;
    total.current = 0;
    return () => {
      if (total.current > 0) report(total.current);
    };
  }, [active]);
}

function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={30} color={color.onReel} />
      <T variant="caption" tone="onReel" style={styles.actionText}>
        {label.split(' ')[0]}
      </T>
    </Pressable>
  );
}

export function ReelView({
  reel,
  height,
  active,
  onOpenProfile,
  onNext,
  onInterest,
  onPass,
  onWatched,
}: ReelProps) {
  const { post, startup, sinceLastSeen } = reel;
  const [paused, setPaused] = useState(false);
  const video = post.media?.playbackUrl ?? null;
  useWatchTime(active, active && !(video && paused), onWatched);
  const image = video ? null : imageSource(post.media?.thumbnailUrl ?? null);

  const swipe = Gesture.Pan()
    .runOnJS(true)
    .enabled(Boolean(onInterest && onPass))
    .activeOffsetX([-24, 24])
    .failOffsetY([-18, 18])
    .onEnd((event) => {
      if (event.translationX > SWIPE_DISTANCE && onInterest) onInterest();
      if (event.translationX < -SWIPE_DISTANCE && onPass) onPass();
    });

  return (
    <GestureDetector gesture={swipe}>
      <View style={[styles.reel, { height }]} testID={`reel-${startup.slug}`}>
        {video ? <Player source={video} active={active} paused={paused} /> : null}
        {image ? (
          <Image source={image} alt="" style={[StyleSheet.absoluteFill, styles.cover]} />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={video ? (paused ? 'Play video' : 'Pause video') : post.caption}
          onPress={() => setPaused(!paused)}
          style={[StyleSheet.absoluteFill, styles.center]}
        >
          {post.metrics ? <MetricsView metrics={post.metrics} tone="onReel" /> : null}
          {video && paused ? <Ionicons name="play" size={64} color={color.onReel} /> : null}
        </Pressable>
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.78)']}
          pointerEvents="none"
          style={styles.gradient}
        />
        <View style={styles.info} pointerEvents="box-none">
          {sinceLastSeen ? (
            <T variant="label" tone="onReel">
              Since you last saw them: {sinceLastSeenText(sinceLastSeen)}
            </T>
          ) : null}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Open ${startup.name}`}
            onPress={onOpenProfile}
            style={styles.name}
          >
            <T variant="heading" accessibilityRole="text" tone="onReel">
              {startup.name}
            </T>
          </Pressable>
          <StreakBadge streak={startup.streak} tone="onReel" />
          <T tone="onReel" numberOfLines={3}>
            {post.caption}
          </T>
          <T variant="caption" tone="onReel">
            {post.tags.map((tag) => `#${tag}`).join(' ')}
          </T>
        </View>
        <View style={styles.actions} pointerEvents="box-none">
          {onInterest ? (
            <RoundButton
              icon="heart-outline"
              label={`Interested in ${startup.name}`}
              onPress={onInterest}
            />
          ) : null}
          {onPass ? (
            <RoundButton
              icon="close-outline"
              label={`Pass on ${startup.name} for now`}
              onPress={onPass}
            />
          ) : null}
          {onNext ? (
            <RoundButton icon="chevron-down-outline" label="Next reel" onPress={onNext} />
          ) : null}
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  reel: { width: '100%', backgroundColor: color.reelBackground, overflow: 'hidden' },
  cover: { width: '100%', height: '100%', resizeMode: 'cover' },
  video: { width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  gradient: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%' },
  info: { position: 'absolute', left: space.md, right: 88, bottom: space.lg, gap: space.xs },
  name: { minHeight: layout.minTouchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  actions: {
    position: 'absolute',
    right: space.sm,
    bottom: space.lg,
    gap: space.md,
    alignItems: 'center',
  },
  action: { minWidth: 64, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  actionText: { textAlign: 'center' },
  pressed: { opacity: 0.5 },
});
