import { TAGS, type PostFormat, type Tag } from '@investinder/contracts';
import { color, layout, space, type as typeScale } from '@investinder/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Button, errorText, Row, Screen, T } from '@/components/ui';
import { countsText, durationProblem } from '@/lib/post-rules';
import { useApi } from '@/lib/session';

const FORMATS: { format: PostFormat; title: string; detail: string }[] = [
  { format: 'video', title: 'Vertical video', detail: '15 to 90 seconds' },
  { format: 'screen_recording', title: 'Screen recording', detail: '15 to 90 seconds' },
  { format: 'metrics_card', title: 'Metrics card', detail: 'From a connected source' },
  { format: 'text_photo', title: 'Text and photo', detail: 'Up to 500 characters' },
];
/** Stand-ins for the camera and picker, which arrive in Phase 3. */
const SAMPLE_LENGTHS = [20, 42];

export default function PostScreen() {
  const api = useApi();
  const queries = useQueryClient();
  const [format, setFormat] = useState<PostFormat | null>(null);
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const me = useQuery({
    queryKey: ['startup', 'profile'],
    queryFn: async () => {
      const account = await api.me();
      if (account.role !== 'startup') throw new Error('Not a startup account');
      return api.startups.get(account.startupSlug);
    },
  });
  const reset = () => {
    setFormat(null);
    setCaption('');
    setTags([]);
    setSeconds(null);
    setChecked(false);
  };
  const publish = useMutation({
    mutationFn: (chosen: PostFormat) =>
      api.posts.publish({
        format: chosen,
        caption,
        tags,
        durationSeconds: seconds,
        photoCount: chosen === 'text_photo' ? 1 : 0,
      }),
    onSuccess: () => {
      reset();
      // Leave at once. Waiting for the refresh could pull someone out of their next update.
      router.navigate('/founder/profile');
      void queries.invalidateQueries({ queryKey: ['startup'] });
    },
  });

  const window = me.data?.panel.openWindow;
  const status = !window
    ? 'Your first full update starts the streak.'
    : window.status === 'kept'
      ? 'This window is already kept. Anything you add is a bonus.'
      : 'This window is still open.';

  if (!format) {
    return (
      <Screen title="New update">
        <ScrollView>
          <Row>
            <T>{status}</T>
          </Row>
          {FORMATS.map((item) => (
            <Row
              key={item.format}
              label={`${item.title}, ${item.detail}`}
              onPress={() => setFormat(item.format)}
            >
              <T variant="heading" accessibilityRole="text">
                {item.title}
              </T>
              <T tone="secondary">{item.detail}</T>
            </Row>
          ))}
        </ScrollView>
      </Screen>
    );
  }

  const timed = format === 'video' || format === 'screen_recording';
  const problem = timed && seconds !== null ? durationProblem(seconds) : null;
  const ready =
    tags.length > 0 &&
    (!timed || (seconds !== null && !problem)) &&
    (format !== 'text_photo' || caption.trim() !== '') &&
    (format !== 'screen_recording' || checked);
  const toggle = (tag: Tag) =>
    setTags((before) =>
      before.includes(tag) ? before.filter((item) => item !== tag) : [...before, tag].slice(0, 3),
    );

  return (
    <Screen
      title={FORMATS.find((item) => item.format === format)!.title}
      right={<Button kind="quiet" label="Cancel" onPress={reset} />}
    >
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {timed ? (
          <View style={styles.wrap}>
            {SAMPLE_LENGTHS.map((length) => (
              <Button
                key={length}
                kind={seconds === length ? 'primary' : 'plain'}
                label={`Use a ${length} second sample`}
                onPress={() => setSeconds(length)}
              />
            ))}
          </View>
        ) : null}
        <T variant="label" accessibilityLiveRegion="polite">
          {problem ?? countsText(format, seconds)}
        </T>
        {format === 'screen_recording' ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            aria-checked={checked}
            onPress={() => setChecked(!checked)}
            style={styles.check}
          >
            <View style={[styles.box, checked && styles.boxOn]} />
            <T style={styles.grow}>
              I watched it through. No passwords, API keys or customer data are visible.
            </T>
          </Pressable>
        ) : null}
        <TextInput
          accessibilityLabel="Caption"
          placeholder={format === 'text_photo' ? 'What happened?' : 'Add a caption'}
          placeholderTextColor={color.textSecondary}
          multiline
          maxLength={500}
          value={caption}
          onChangeText={setCaption}
          style={styles.input}
        />
        <T variant="caption" tone="secondary">
          {caption.length} of 500
        </T>
        <T variant="label">Choose 1 to 3 tags</T>
        <View style={styles.wrap}>
          {TAGS.map((tag) => {
            const on = tags.includes(tag);
            return (
              <Pressable
                key={tag}
                accessibilityRole="checkbox"
                accessibilityLabel={tag}
                accessibilityState={{ checked: on }}
                aria-checked={on}
                onPress={() => toggle(tag)}
                style={styles.tag}
              >
                <T style={on ? styles.tagOn : null} tone={on ? 'text' : 'secondary'}>
                  #{tag}
                </T>
              </Pressable>
            );
          })}
        </View>
        {publish.isError ? (
          <T accessibilityLiveRegion="assertive">{errorText(publish.error).detail}</T>
        ) : null}
        <Button
          label={publish.isPending ? 'Publishing' : 'Publish'}
          disabled={!ready || publish.isPending}
          onPress={() => publish.mutate(format)}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { padding: space.md, gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: layout.minTouchTarget,
  },
  box: { width: 24, height: 24, borderWidth: 2, borderColor: color.text, borderRadius: 4 },
  boxOn: { backgroundColor: color.text },
  grow: { flex: 1 },
  input: {
    minHeight: 96,
    fontSize: typeScale.body.size,
    lineHeight: typeScale.body.line,
    color: color.text,
    borderBottomWidth: 1,
    borderBottomColor: color.hairline,
    textAlignVertical: 'top',
  },
  tag: {
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
    justifyContent: 'center',
    paddingRight: space.sm,
  },
  tagOn: { fontWeight: '700', textDecorationLine: 'underline', textDecorationColor: color.accent },
});
