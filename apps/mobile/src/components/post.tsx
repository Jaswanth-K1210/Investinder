import { trustLabelText, type MetricsCard, type Post } from '@investinder/contracts';
import { metricText, plural, timeAgo } from '@investinder/core';
import { space } from '@investinder/tokens';
import { Image, StyleSheet, View } from 'react-native';
import { imageSource } from '@/lib/demo-media';
import { useNow } from '@/lib/use-now';
import { T } from './ui';

const providerName: Record<MetricsCard['provider'], string> = {
  stripe: 'Stripe',
  razorpay: 'Razorpay',
  github: 'GitHub',
  google_analytics: 'Google Analytics',
  notion: 'Notion',
  custom: 'Custom source',
};
export const formatName: Record<Post['format'], string> = {
  video: 'Video',
  screen_recording: 'Screen recording',
  metrics_card: 'Metrics card',
  text_photo: 'Text and photo',
};

export function MetricsView({
  metrics,
  tone = 'text',
}: {
  metrics: MetricsCard;
  tone?: 'text' | 'onReel';
}) {
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return (
    <View style={styles.metrics}>
      <T variant="label" tone={tone}>
        {trustLabelText[metrics.trustLabel]} · {providerName[metrics.provider]}
      </T>
      {metrics.values.map((metric) => (
        <View
          key={metric.key}
          accessible
          accessibilityLabel={`${metric.label}: ${metricText(metric)}`}
        >
          <T variant="title" accessibilityRole="text" tone={tone}>
            {metricText(metric)}
          </T>
          <T variant="label" tone={tone}>
            {metric.label}
          </T>
        </View>
      ))}
      <T variant="caption" tone={tone}>
        {day(metrics.periodStart)} to {day(metrics.periodEnd)}
      </T>
    </View>
  );
}

export function postLabel(post: Post, now: Date): string {
  const parts = [formatName[post.format]];
  if (post.media?.durationSeconds)
    parts.push(plural(Math.round(post.media.durationSeconds), 'second'));
  if (post.publishedAt) parts.push(timeAgo(new Date(post.publishedAt), now));
  if (post.editedAt) parts.push('Edited');
  return parts.join(' · ');
}

/** One entry in a timeline. */
export function PostRow({ post }: { post: Post }) {
  const now = useNow();
  const image = imageSource(post.media?.thumbnailUrl ?? null);
  return (
    <View style={styles.post}>
      <T variant="caption" tone="secondary">
        {postLabel(post, now)}
      </T>
      {post.caption ? <T>{post.caption}</T> : null}
      {post.metrics ? <MetricsView metrics={post.metrics} /> : null}
      {image ? (
        <Image source={image} accessibilityIgnoresInvertColors alt="" style={styles.image} />
      ) : null}
      <T variant="caption" tone="secondary">
        {post.tags.map((tag) => `#${tag}`).join(' ')}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  metrics: { gap: space.sm, paddingVertical: space.xs },
  post: { gap: space.sm, flex: 1 },
  image: { width: 120, height: 160, resizeMode: 'cover' },
});
