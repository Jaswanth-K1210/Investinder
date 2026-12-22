import type { PostFormat, Tag } from '@investinder/contracts';
import { color, layout, space } from '@investinder/tokens';
import { useMutation, useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CaptionInput, TagPicker } from '@/components/post-form';
import { Button, Row, Screen, T } from '@/components/ui';
import {
  choosePhotos,
  chooseVideo,
  recordVideo,
  type Picked,
  type PickResult,
} from '@/lib/pick-media';
import { countsText, durationProblem } from '@/lib/post-rules';
import { useSession } from '@/lib/session';

const FORMATS: { format: PostFormat; title: string; detail: string }[] = [
  { format: 'video', title: 'Vertical video', detail: '15 to 90 seconds' },
  { format: 'screen_recording', title: 'Screen recording', detail: '15 to 90 seconds' },
  { format: 'metrics_card', title: 'Metrics card', detail: 'From a connected source' },
  { format: 'text_photo', title: 'Text and photo', detail: 'Up to 500 characters' },
];
/** The prototype has no camera. A sample's number is its length in milliseconds. */
const SAMPLES = [20, 42];

export default function PostScreen() {
  const { api, outbox, demo } = useSession();
  const [format, setFormat] = useState<PostFormat | null>(null);
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [files, setFiles] = useState<Picked[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const me = useQuery({
    queryKey: ['startup', 'profile'],
    queryFn: async () => {
      const { startup } = await api.account.get();
      if (!startup) throw new Error('Not a startup account');
      return api.startups.get(startup.slug);
    },
  });
  const reset = () => {
    setFormat(null);
    setCaption('');
    setTags([]);
    setFiles([]);
    setProblem(null);
    setChecked(false);
  };
  const publish = useMutation({
    mutationFn: (chosen: PostFormat) =>
      outbox.add({ clientKey: randomUUID(), format: chosen, caption, tags }, files),
    onSuccess: () => {
      reset();
      // Leave at once. The upload carries on, and the profile shows how it is going.
      router.navigate('/founder/profile');
    },
  });
  const pick = async (choose: () => Promise<PickResult>) => {
    const result = await choose().catch(() => ({
      problem: 'That did not work. Please try again.',
    }));
    if (!result) return;
    if ('problem' in result) return setProblem(result.problem);
    setProblem(null);
    setFiles(result.picked);
    // A new recording has to be checked again.
    setChecked(false);
  };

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
          {FORMATS.filter((item) => demo || item.format !== 'metrics_card').map((item) => (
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
  const photos = format === 'text_photo';
  const seconds = files[0]?.seconds ?? null;
  const lengthProblem = timed && seconds !== null ? durationProblem(seconds) : null;
  const ready =
    tags.length > 0 &&
    !lengthProblem &&
    (format === 'metrics_card' || files.length > 0) &&
    (!photos || caption.trim() !== '') &&
    (format !== 'screen_recording' || checked);

  return (
    <Screen
      title={FORMATS.find((item) => item.format === format)!.title}
      right={<Button kind="quiet" label="Cancel" onPress={reset} />}
    >
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <View style={styles.wrap}>
          {demo && timed
            ? SAMPLES.map((length) => (
                <Button
                  key={length}
                  kind={seconds === length ? 'primary' : 'plain'}
                  label={`Use a ${length} second sample`}
                  onPress={() =>
                    setFiles([
                      { uri: `sample:${length * 1000}`, contentType: 'video/mp4', seconds: length },
                    ])
                  }
                />
              ))
            : null}
          {demo && photos ? (
            <Button
              kind={files.length > 0 ? 'primary' : 'plain'}
              label="Use a sample photo"
              onPress={() =>
                setFiles([{ uri: 'sample:1', contentType: 'image/jpeg', seconds: null }])
              }
            />
          ) : null}
          {!demo && format === 'video' && Platform.OS !== 'web' ? (
            <Button kind="plain" label="Record" onPress={() => void pick(recordVideo)} />
          ) : null}
          {!demo && timed ? (
            <Button
              kind="plain"
              label={format === 'video' ? 'Choose a video' : 'Choose a recording'}
              onPress={() => void pick(chooseVideo)}
            />
          ) : null}
          {!demo && photos ? (
            <Button kind="plain" label="Choose photos" onPress={() => void pick(choosePhotos)} />
          ) : null}
        </View>
        {problem ? <T accessibilityLiveRegion="assertive">{problem}</T> : null}
        {!demo && timed && files[0] ? <VideoPreview uri={files[0].uri} /> : null}
        {!demo && photos ? (
          <View style={styles.wrap}>
            {files.map((file) => (
              <Image key={file.uri} source={{ uri: file.uri }} alt="" style={styles.photo} />
            ))}
          </View>
        ) : null}
        <T variant="label" accessibilityLiveRegion="polite">
          {lengthProblem ?? countsText(format, seconds)}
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
        <CaptionInput
          value={caption}
          onChange={setCaption}
          placeholder={photos ? 'What happened?' : 'Add a caption'}
        />
        <TagPicker value={tags} onChange={setTags} />
        {publish.isError ? (
          <T accessibilityLiveRegion="assertive">
            The file could not be read. Please choose it again.
          </T>
        ) : null}
        <Button
          label={publish.isPending ? 'Saving' : 'Publish'}
          disabled={!ready || publish.isPending}
          onPress={() => publish.mutate(format)}
        />
      </ScrollView>
    </Screen>
  );
}

/** The whole clip with its controls, so the founder can watch exactly what will be published. */
function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri });
  return <VideoView player={player} nativeControls contentFit="contain" style={styles.preview} />;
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
  photo: { width: 96, height: 128 },
  preview: { width: 216, height: 384, backgroundColor: color.reelBackground },
});
