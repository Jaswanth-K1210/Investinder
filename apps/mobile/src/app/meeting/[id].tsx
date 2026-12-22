import { MAX_SLOTS } from '@investinder/contracts';
import { color, layout, space, type as typeScale } from '@investinder/tokens';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { BackButton } from '@/components/back-button';
import { Button, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';

const HOURS = [10, 14, 17];

/** Times on the next five days, in this phone's own time zone. */
function upcoming(from: Date): { day: string; slots: Date[] }[] {
  return [1, 2, 3, 4, 5].map((offset) => {
    const slots = HOURS.map(
      (hour) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset, hour),
    );
    return {
      day: slots[0]!.toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
      }),
      slots,
    };
  });
}

export default function ProposeMeeting() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, persona } = useSession();
  const queries = useQueryClient();
  const days = useMemo(() => upcoming(new Date()), []);
  const [slots, setSlots] = useState<string[]>([]);
  const [link, setLink] = useState('');
  const trimmed = link.trim();
  const linkOk = trimmed === '' || /^https:\/\/\S+\.\S+/.test(trimmed);
  const propose = useMutation({
    mutationFn: () => api.matches.proposeMeeting(id, { slots, link: trimmed || null }),
    onSuccess: async () => {
      await queries.invalidateQueries({ queryKey: [persona] });
      router.back();
    },
  });
  const toggle = (slot: string) =>
    setSlots((before) =>
      before.includes(slot)
        ? before.filter((item) => item !== slot)
        : [...before, slot].slice(0, MAX_SLOTS),
    );
  return (
    <Screen title="Suggest a meeting" right={<BackButton />}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <T>Choose up to 3 times. They pick one.</T>
        {days.map(({ day, slots: times }) => (
          <View key={day} style={styles.day}>
            <T variant="label">{day}</T>
            <View style={styles.wrap}>
              {times.map((time) => {
                const slot = time.toISOString();
                const label = time.toLocaleTimeString('en-IN', {
                  hour: 'numeric',
                  minute: '2-digit',
                });
                return (
                  <Button
                    key={slot}
                    kind={slots.includes(slot) ? 'primary' : 'plain'}
                    label={label}
                    onPress={() => toggle(slot)}
                  />
                );
              })}
            </View>
          </View>
        ))}
        <TextInput
          accessibilityLabel="Meeting link"
          placeholder="Meeting link, such as https://meet.example.com/abc"
          placeholderTextColor={color.textSecondary}
          autoCapitalize="none"
          inputMode="url"
          value={link}
          onChangeText={setLink}
          style={styles.input}
        />
        {linkOk ? null : <T variant="label">The link needs to start with https://</T>}
        {propose.isError ? (
          <T accessibilityLiveRegion="assertive">Not sent. Please try again.</T>
        ) : null}
        <Button
          label="Send times"
          disabled={slots.length === 0 || !linkOk || propose.isPending}
          onPress={() => propose.mutate()}
        />
      </ScrollView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.md },
  day: { gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    minHeight: layout.minTouchTarget,
    fontSize: typeScale.body.size,
    color: color.text,
    borderBottomWidth: 1,
    borderBottomColor: color.hairline,
  },
});
