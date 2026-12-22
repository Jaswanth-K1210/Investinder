import {
  SECTORS,
  sectorLabel,
  STAGES,
  stageLabel,
  type Sector,
  type Stage,
} from '@investinder/contracts';
import { cadenceLabel } from '@investinder/core';
import { space } from '@investinder/tokens';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Choices, Field } from '@/components/field';
import { Button, Screen, T } from '@/components/ui';
import { joinProblem } from '@/lib/join-text';
import { useSession } from '@/lib/session';

const CADENCES = ['1', '3', '7', '14'] as const;
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function JoinStartup() {
  const { api, signedIn } = useSession();
  const [name, setName] = useState('');
  const [oneLiner, setOneLiner] = useState('');
  const [about, setAbout] = useState('');
  const [city, setCity] = useState('');
  const [sector, setSector] = useState<Sector | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [cadence, setCadence] = useState<(typeof CADENCES)[number]>('7');
  const create = useMutation({
    mutationFn: async () => {
      if (!sector || !stage) throw new Error('Form is not complete');
      await api.startups.create({
        name,
        oneLiner,
        about,
        city,
        sector,
        stage,
        cadenceDays: Number(cadence),
        timeZone,
      });
      return api.account.get();
    },
    onSuccess: signedIn,
  });
  const ready =
    name.trim().length >= 2 &&
    oneLiner.trim().length >= 5 &&
    city.trim().length >= 2 &&
    sector &&
    stage;
  return (
    <Screen title="Your startup">
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
        <Field
          label="In one line"
          value={oneLiner}
          onChangeText={setOneLiner}
          maxLength={120}
          hint="What you make, and who it is for."
        />
        <Field label="About" value={about} onChangeText={setAbout} maxLength={1000} multiline />
        <Field label="City" value={city} onChangeText={setCity} maxLength={60} />
        <Choices
          single
          label="Sector"
          selected={sector ? [sector] : []}
          onToggle={setSector}
          options={SECTORS.map((value) => ({ value, label: sectorLabel[value] }))}
        />
        <Choices
          single
          label="Where the product is"
          selected={stage ? [stage] : []}
          onToggle={setStage}
          options={STAGES.map((value) => ({ value, label: stageLabel[value] }))}
        />
        <Choices
          single
          label="How often you will post"
          selected={[cadence]}
          onToggle={setCadence}
          options={CADENCES.map((value) => ({
            value,
            label: cadenceLabel(Number(value)).replace(/^./, (letter) => letter.toUpperCase()),
          }))}
        />
        <T variant="caption" tone="secondary">
          Pick a pace you can keep in a bad week. You can change it once every 30 days. Days follow{' '}
          {timeZone.replace(/_/g, ' ')} time.
        </T>
        <T variant="caption" tone="secondary">
          Investinder is for documenting your journey. Posts that ask people to invest are held for
          review, because we are not an investing platform.
        </T>
        {create.error ? (
          <T accessibilityLiveRegion="assertive">{joinProblem(create.error)}</T>
        ) : null}
        <Button
          label="Create profile"
          disabled={!ready || create.isPending}
          onPress={() => create.mutate()}
        />
      </ScrollView>
    </Screen>
  );
}
const styles = StyleSheet.create({ body: { padding: space.md, gap: space.lg } });
