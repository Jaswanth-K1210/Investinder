import type { Meeting } from '@investinder/contracts';
import { color, layout, space, type as typeScale } from '@investinder/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { BackButton } from '@/components/back-button';
import { Button, QueryView, Row, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { uuid } from '@/lib/uuid';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, persona } = useSession();
  const queries = useQueryClient();
  const key = [persona, 'chat', id];
  const [draft, setDraft] = useState({ clientId: uuid(), body: '' });
  const [leaving, setLeaving] = useState(false);
  const chat = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [match, messages, meetings] = await Promise.all([
        api.matches.get(id),
        api.matches.messages(id),
        api.matches.meetings(id),
      ]);
      return {
        match,
        messages: messages.items,
        meetings: meetings.filter((item) => item.status !== 'cancelled'),
      };
    },
    refetchOnMount: 'always',
  });
  const refresh = () => queries.invalidateQueries({ queryKey: [persona] });
  const unread = chat.data?.match.unread ?? 0;
  useEffect(() => {
    if (unread > 0)
      void api.matches.markRead(id).then(
        () => queries.invalidateQueries({ queryKey: [persona, 'connections'] }),
        () => undefined,
      );
  }, [api, id, persona, queries, unread]);

  // The draft keeps its id until it is sent, so trying again cannot send it twice.
  const send = useMutation({
    mutationFn: () => api.matches.send(id, draft),
    onSuccess: () => setDraft({ clientId: uuid(), body: '' }),
    onSettled: refresh,
  });
  const choose = useMutation({
    mutationFn: ({ meeting, slot }: { meeting: Meeting; slot: string }) =>
      api.meetings.choose(meeting.id, slot),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: (meeting: Meeting) => api.meetings.cancel(meeting.id),
    onSettled: refresh,
  });
  const leave = useMutation({
    mutationFn: () => api.matches.unmatch(id),
    onSuccess: async () => {
      await refresh();
      router.dismissTo('/');
    },
  });

  const match = chat.data?.match;
  const title = match
    ? persona === 'investor'
      ? match.startup.name
      : match.investor.name
    : 'Chat';
  return (
    <Screen title={title} right={<BackButton />}>
      <QueryView query={chat}>
        {({ messages, meetings }) => (
          <KeyboardAvoidingView
            style={styles.grow}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            {meetings.map((meeting) => (
              <Row key={meeting.id}>
                {meeting.status === 'confirmed' && meeting.chosenSlot ? (
                  <T style={styles.strong}>Meeting: {when(meeting.chosenSlot)}</T>
                ) : meeting.proposedByMe ? (
                  <T>You suggested {meeting.slots.map(when).join(', or ')}</T>
                ) : (
                  <>
                    <T>Pick a time to meet</T>
                    <View style={styles.wrap}>
                      {meeting.slots.map((slot) => (
                        <Button
                          key={slot}
                          kind="plain"
                          label={when(slot)}
                          onPress={() => choose.mutate({ meeting, slot })}
                        />
                      ))}
                    </View>
                  </>
                )}
                {meeting.link ? <T tone="secondary">{meeting.link}</T> : null}
                <Button
                  kind="quiet"
                  label="Cancel meeting"
                  style={styles.start}
                  onPress={() => cancel.mutate(meeting)}
                />
              </Row>
            ))}
            <FlatList
              data={messages}
              inverted={messages.length > 0}
              keyExtractor={(message) => message.id}
              contentContainerStyle={styles.messages}
              ListEmptyComponent={<T tone="secondary">You are connected. Say hello.</T>}
              renderItem={({ item }) => (
                <View style={[styles.message, item.mine && styles.mine]}>
                  <T variant="caption" tone="secondary">
                    {item.mine ? 'You' : item.senderName}
                  </T>
                  <T>{item.body}</T>
                  {item.mine ? (
                    <T variant="caption" tone="secondary">
                      {item.readAt ? 'Read' : 'Sent'}
                    </T>
                  ) : null}
                </View>
              )}
            />
            {send.isError ? (
              <T style={styles.problem} accessibilityLiveRegion="assertive">
                Not sent. Your message is still here.
              </T>
            ) : null}
            <View style={styles.composer}>
              <TextInput
                accessibilityLabel="Message"
                placeholder="Write a message"
                placeholderTextColor={color.textSecondary}
                multiline
                maxLength={2000}
                value={draft.body}
                onChangeText={(body) => setDraft((before) => ({ ...before, body }))}
                style={styles.input}
              />
              <Button
                label="Send"
                disabled={draft.body.trim() === '' || send.isPending}
                onPress={() => send.mutate()}
              />
            </View>
            <View style={styles.tools}>
              <Button
                kind="quiet"
                label="Suggest a meeting"
                onPress={() => router.push(`/meeting/${id}`)}
              />
              {leaving ? (
                <>
                  <Button
                    kind="plain"
                    label="Unmatch and close chat"
                    onPress={() => leave.mutate()}
                  />
                  <Button kind="quiet" label="Stay" onPress={() => setLeaving(false)} />
                </>
              ) : (
                <Button kind="quiet" label="Unmatch" onPress={() => setLeaving(true)} />
              )}
            </View>
          </KeyboardAvoidingView>
        )}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  strong: { fontWeight: '600' },
  start: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  messages: { padding: space.md, gap: space.md },
  message: { maxWidth: '82%', alignSelf: 'flex-start' },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  problem: { paddingHorizontal: space.md },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: 1,
    borderTopColor: color.hairline,
  },
  input: {
    flex: 1,
    minHeight: layout.minTouchTarget,
    maxHeight: 120,
    fontSize: typeScale.body.size,
    color: color.text,
    paddingVertical: space.sm,
  },
  tools: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: space.sm },
});
