import { color, space } from '@investinder/tokens';
import { StyleSheet, View } from 'react-native';
import { refusedText } from '@/lib/post-rules';
import { useOutboxItems, useSession } from '@/lib/session';
import { Button, Row, T } from './ui';

/** Updates that have not reached the server yet. */
export function OutboxList() {
  const { outbox } = useSession();
  const items = useOutboxItems();
  return items.map((item) => {
    const percent = Math.round(item.progress * 100);
    return (
      <Row key={item.key}>
        <T accessibilityLiveRegion="polite">
          {item.state === 'refused'
            ? refusedText(item.reason)
            : item.state === 'sending'
              ? `Uploading, ${percent}%`
              : item.reason === 'offline'
                ? 'Waiting for a connection. The upload will carry on by itself.'
                : 'Waiting to upload.'}
        </T>
        {item.input.caption ? <T tone="secondary">{item.input.caption}</T> : null}
        {item.state === 'refused' ? null : (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Upload"
            accessibilityValue={{ min: 0, max: 100, now: percent }}
            style={styles.track}
          >
            <View style={[styles.done, { width: `${percent}%` }]} />
          </View>
        )}
        <View style={styles.actions}>
          {item.state === 'waiting' ? (
            <Button kind="quiet" label="Try now" style={styles.start} onPress={outbox.kick} />
          ) : null}
          <Button
            kind="quiet"
            label="Discard"
            style={styles.start}
            onPress={() => void outbox.discard(item.key)}
          />
        </View>
      </Row>
    );
  });
}
const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: color.hairline, overflow: 'hidden' },
  done: { height: 4, backgroundColor: color.accent },
  actions: { flexDirection: 'row', gap: space.md },
  start: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
