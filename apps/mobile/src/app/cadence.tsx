import { ApiError } from '@investinder/api-client';
import { MAX_CADENCE_DAYS, MIN_CADENCE_DAYS, type StreakControls } from '@investinder/contracts';
import { cadenceLabel, dayText } from '@investinder/core';
import { space } from '@investinder/tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { BackButton } from '@/components/back-button';
import { Choices, Field } from '@/components/field';
import { Button, QueryView, Screen, T } from '@/components/ui';
import { useApi } from '@/lib/session';

const PACES = ['1', '3', '7', 'custom'] as const;
type Pace = (typeof PACES)[number];
const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zoneText = (zone: string) => zone.replace(/_/g, ' ');
const capital = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());

export default function CadenceScreen() {
  const api = useApi();
  const controls = useQuery({
    queryKey: ['startup', 'controls'],
    queryFn: () => api.streak.controls(),
    refetchOnMount: 'always',
  });
  return (
    <Screen title="How often you post" right={<BackButton />}>
      <QueryView query={controls}>{(data) => <CadenceForm controls={data} />}</QueryView>
    </Screen>
  );
}

function CadenceForm({ controls }: { controls: StreakControls }) {
  const api = useApi();
  const queries = useQueryClient();
  const { chosen, cadenceChangeAllowedAt } = controls;
  const known = PACES.find((pace) => pace === String(chosen.cadenceDays));
  const [pace, setPace] = useState<Pace>(known ?? 'custom');
  const [custom, setCustom] = useState(String(chosen.cadenceDays));
  const [moved, setMoved] = useState(false);
  const cadenceDays = Number(pace === 'custom' ? custom : pace);
  const timeZone = moved ? here : chosen.timeZone;
  const valid =
    Number.isInteger(cadenceDays) &&
    cadenceDays >= MIN_CADENCE_DAYS &&
    cadenceDays <= MAX_CADENCE_DAYS;
  const same = cadenceDays === chosen.cadenceDays && timeZone === chosen.timeZone;
  const save = useMutation({
    mutationFn: () => api.streak.changeCadence({ cadenceDays, timeZone }),
    onSuccess: () => {
      void queries.invalidateQueries({ queryKey: ['startup'] });
      router.back();
    },
  });

  if (cadenceChangeAllowedAt)
    return (
      <T style={styles.body}>
        You post {cadenceLabel(chosen.cadenceDays)}, on {zoneText(chosen.timeZone)} time. You can
        change this once every 30 days. The next time is{' '}
        {dayText(new Date(cadenceChangeAllowedAt).toISOString().slice(0, 10))}.
      </T>
    );
  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Choices
        single
        label="Your pace"
        selected={[pace]}
        onToggle={setPace}
        options={PACES.map((value) => ({
          value,
          label: value === 'custom' ? 'Another pace' : capital(cadenceLabel(Number(value))),
        }))}
      />
      {pace === 'custom' ? (
        <Field
          label="Days in one window"
          value={custom}
          onChangeText={setCustom}
          keyboardType="number-pad"
          maxLength={2}
          hint={`From ${MIN_CADENCE_DAYS} to ${MAX_CADENCE_DAYS} days.`}
        />
      ) : null}
      {here !== chosen.timeZone ? (
        <Choices
          label="Time zone"
          selected={moved ? ['here'] : []}
          onToggle={() => setMoved((value) => !value)}
          options={[
            {
              value: 'here',
              label: `Move to ${zoneText(here)} time`,
              detail: `Your days now follow ${zoneText(chosen.timeZone)} time.`,
            },
          ]}
        />
      ) : null}
      <T>
        The change starts with your next window. Your streak goes on, and everyone can see the
        change on your profile. You can change this once every 30 days.
      </T>
      {save.error ? (
        <T accessibilityLiveRegion="assertive">
          {save.error instanceof ApiError && save.error.reason === 'too_soon'
            ? 'You changed this less than 30 days ago.'
            : 'The change was not saved. Check your connection and try again.'}
        </T>
      ) : null}
      <Button
        label="Save change"
        disabled={!valid || same || save.isPending}
        onPress={() => save.mutate()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ body: { padding: space.md, gap: space.md } });
