import { color, layout, space, type } from '@investinder/tokens';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/api';

type Status = 'checking' | 'up' | 'down';
const message: Record<Status, string> = {
  checking: 'Checking the API',
  up: 'API is up',
  down: 'API is not reachable',
};

export default function Home() {
  const [status, setStatus] = useState<Status>('checking');
  const check = useCallback(() => {
    api.health().then(
      () => setStatus('up'),
      () => setStatus('down'),
    );
  }, []);
  useEffect(check, [check]);

  return (
    <SafeAreaView style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        Investinder
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.body}>
        {message[status]}
      </Text>
      <Pressable accessibilityRole="button" onPress={check} style={styles.button}>
        <Text style={styles.action}>Check again</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background, padding: space.lg, gap: space.sm },
  title: { fontSize: type.title.size, fontWeight: type.title.weight, color: color.text },
  body: { fontSize: type.body.size, lineHeight: type.body.line, color: color.text },
  button: { minHeight: layout.minTouchTarget, justifyContent: 'center' },
  action: { fontSize: type.body.size, fontWeight: '600', color: color.text },
});
