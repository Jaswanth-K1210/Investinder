import {
  SECTORS,
  sectorLabel,
  STAGES,
  stageLabel,
  type Sector,
  type Stage,
} from '@investinder/contracts';
import { space } from '@investinder/tokens';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Choices, Field } from '@/components/field';
import { Button, Screen, T } from '@/components/ui';
import { joinProblem } from '@/lib/join-text';
import { useSession } from '@/lib/session';

const toggle =
  <Value,>(value: Value) =>
  (before: Value[]) =>
    before.includes(value) ? before.filter((item) => item !== value) : [...before, value];

export default function JoinInvestor() {
  const { api, signedIn } = useSession();
  const [bio, setBio] = useState('');
  const [thesis, setThesis] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [past, setPast] = useState([
    { company: '', year: '' },
    { company: '', year: '' },
  ]);
  const filled = past.filter((item) => item.company.trim() !== '' && /^\d{4}$/.test(item.year));
  const complete = linkedin.trim() !== '' && filled.length >= 2;
  const save = useMutation({
    mutationFn: async () => {
      await api.account.saveInvestor({
        bio,
        thesis,
        sectors,
        stages,
        linkedinUrl: linkedin.trim() || null,
        pastInvestments: filled.map((item) => ({ company: item.company, year: Number(item.year) })),
      });
      if (complete) await api.account.submitInvestor();
      return api.account.get();
    },
    onSuccess: signedIn,
  });
  const change = (index: number, part: Partial<(typeof past)[number]>) =>
    setPast((before) =>
      before.map((item, position) => (position === index ? { ...item, ...part } : item)),
    );
  return (
    <Screen title="Your profile">
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Field label="Short bio" value={bio} onChangeText={setBio} maxLength={500} multiline />
        <Field
          label="Thesis"
          value={thesis}
          onChangeText={setThesis}
          maxLength={500}
          multiline
          hint="What you look for, in a sentence or two."
        />
        <Choices
          label="Sectors you follow"
          selected={sectors}
          onToggle={(value) => setSectors(toggle(value))}
          options={SECTORS.map((value) => ({ value, label: sectorLabel[value] }))}
        />
        <Choices
          label="Product stages"
          selected={stages}
          onToggle={(value) => setStages(toggle(value))}
          options={STAGES.map((value) => ({ value, label: stageLabel[value] }))}
        />
        <T variant="heading">Verification</T>
        <T tone="secondary">
          You can look around and follow straight away. To express interest, a person on our team
          checks your LinkedIn and two past investments.
        </T>
        <Field
          label="LinkedIn address"
          value={linkedin}
          onChangeText={setLinkedin}
          autoCapitalize="none"
          inputMode="url"
          placeholder="https://www.linkedin.com/in/you"
        />
        {past.map((item, index) => (
          <View key={index} style={styles.row}>
            <View style={styles.wide}>
              <Field
                label={`Past investment ${index + 1}`}
                value={item.company}
                onChangeText={(company) => change(index, { company })}
                maxLength={80}
              />
            </View>
            <View style={styles.narrow}>
              <Field
                label={`Year ${index + 1}`}
                value={item.year}
                onChangeText={(year) => change(index, { year })}
                inputMode="numeric"
                maxLength={4}
              />
            </View>
          </View>
        ))}
        <Button
          kind="quiet"
          label="Add another"
          style={styles.start}
          onPress={() => setPast((before) => [...before, { company: '', year: '' }])}
        />
        {save.error ? <T accessibilityLiveRegion="assertive">{joinProblem(save.error)}</T> : null}
        <Button
          label={complete ? 'Save and send for review' : 'Save for now'}
          disabled={thesis.trim().length < 10 || save.isPending}
          onPress={() => save.mutate()}
        />
      </ScrollView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg },
  row: { flexDirection: 'row', gap: space.md },
  wide: { flex: 2 },
  narrow: { flex: 1 },
  start: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
