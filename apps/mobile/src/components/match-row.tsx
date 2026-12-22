import type { Match } from '@investinder/contracts';
import { timeAgo } from '@investinder/core';
import { color, space } from '@investinder/tokens';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useNow } from '@/lib/use-now';
import { Row, T } from './ui';

export function MatchRow({ match, name }: { match: Match; name: string }) {
  const now = useNow();
  const last = match.lastMessage;
  return (
    <Row
      label={`Chat with ${name}${match.unread > 0 ? `, ${match.unread} unread` : ''}`}
      onPress={() => router.push(`/chat/${match.id}`)}
    >
      <View style={styles.line}>
        <T variant="heading" accessibilityRole="text" style={styles.grow}>
          {name}
        </T>
        {match.unread > 0 ? <View style={styles.dot} /> : null}
        <T variant="caption" tone="secondary">
          {timeAgo(new Date(last?.sentAt ?? match.createdAt), now)}
        </T>
      </View>
      <T tone="secondary" numberOfLines={1}>
        {last ? `${last.mine ? 'You: ' : ''}${last.body}` : 'You are connected. Say hello.'}
      </T>
    </Row>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.accent },
});
