import type { Post } from '@investinder/contracts';
import { space } from '@investinder/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApi } from '@/lib/session';
import { CaptionInput, TagPicker } from './post-form';
import { Button, T } from './ui';

/** What the founder can do with one of their own updates. */
export function PostActions({ post }: { post: Post }) {
  const api = useApi();
  const queries = useQueryClient();
  const [mode, setMode] = useState<'idle' | 'editing' | 'removing'>('idle');
  const [caption, setCaption] = useState(post.caption);
  const [tags, setTags] = useState(post.tags);
  const done = () => {
    setMode('idle');
    return queries.invalidateQueries({ queryKey: ['startup'] });
  };
  const change = useMutation({
    mutationFn: async (action: 'edit' | 'remove' | 'retry') => {
      if (action === 'remove') return api.posts.remove(post.id);
      await (action === 'edit'
        ? api.posts.edit(post.id, { caption, tags })
        : api.posts.publish(post.id));
    },
    onSuccess: done,
  });

  return (
    <View style={styles.all}>
      {change.isError ? (
        <T accessibilityLiveRegion="assertive">That did not work. Please try again.</T>
      ) : null}
      {mode === 'editing' ? (
        <>
          <CaptionInput value={caption} onChange={setCaption} placeholder="Add a caption" />
          <TagPicker value={tags} onChange={setTags} />
          <View style={styles.row}>
            <Button
              label="Save"
              disabled={
                change.isPending ||
                tags.length === 0 ||
                (post.format === 'text_photo' && caption.trim() === '')
              }
              onPress={() => change.mutate('edit')}
            />
            <Button kind="quiet" label="Cancel" onPress={() => setMode('idle')} />
          </View>
        </>
      ) : mode === 'removing' ? (
        <>
          <T>
            The update and its video or photos are deleted at once. If its window has closed, your
            streak stays as it is.
          </T>
          <View style={styles.row}>
            <Button
              kind="plain"
              label="Delete for good"
              disabled={change.isPending}
              onPress={() => change.mutate('remove')}
            />
            <Button kind="quiet" label="Keep" onPress={() => setMode('idle')} />
          </View>
        </>
      ) : (
        <View style={styles.row}>
          {post.failure === 'processing' ? (
            <Button
              label="Try again"
              disabled={change.isPending}
              onPress={() => change.mutate('retry')}
            />
          ) : null}
          {post.status === 'published' ? (
            <Button
              kind="quiet"
              label="Edit words"
              style={styles.start}
              onPress={() => {
                setCaption(post.caption);
                setTags(post.tags);
                setMode('editing');
              }}
            />
          ) : null}
          <Button
            kind="quiet"
            label="Delete update"
            style={styles.start}
            onPress={() => setMode('removing')}
          />
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  all: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.md },
  start: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
