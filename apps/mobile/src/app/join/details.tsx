import { space } from '@investinder/tokens';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Choices, Field } from '@/components/field';
import { Button, Screen, T } from '@/components/ui';
import { joinProblem, toBirthDate } from '@/lib/join-text';
import { useSession } from '@/lib/session';

export default function Details() {
  const { api, account, signedIn, signOut } = useSession();
  const [name, setName] = useState(account?.name ?? '');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [role, setRole] = useState<'startup' | 'investor' | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  const birthDate = toBirthDate(day, month, year);
  const save = useMutation({
    mutationFn: () => {
      if (!birthDate || !role || !account) throw new Error('Form is not complete');
      return api.account.update({
        name: name.trim(),
        birthDate,
        country: 'IN',
        role,
        consents: account.requiredConsents.length > 0 ? account.requiredConsents : undefined,
      });
    },
    onSuccess: signedIn,
  });
  const ready = name.trim() !== '' && birthDate && role && checks.length === 2;
  return (
    <Screen title="About you">
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Field
          label="Your name"
          value={name}
          onChangeText={setName}
          autoComplete="name"
          maxLength={80}
        />
        <Choices
          single
          label="I am here as"
          selected={role ? [role] : []}
          onToggle={setRole}
          options={[
            {
              value: 'startup',
              label: 'A startup founder',
              detail: 'Document your journey in short updates',
            },
            {
              value: 'investor',
              label: 'An investor',
              detail: 'Discover startups by who keeps showing up',
            },
          ]}
        />
        <View style={styles.date}>
          <View style={styles.part}>
            <Field
              label="Birth day"
              value={day}
              onChangeText={setDay}
              inputMode="numeric"
              maxLength={2}
              placeholder="DD"
            />
          </View>
          <View style={styles.part}>
            <Field
              label="Month"
              value={month}
              onChangeText={setMonth}
              inputMode="numeric"
              maxLength={2}
              placeholder="MM"
            />
          </View>
          <View style={styles.part}>
            <Field
              label="Year"
              value={year}
              onChangeText={setYear}
              inputMode="numeric"
              maxLength={4}
              placeholder="YYYY"
            />
          </View>
        </View>
        <T variant="caption" tone="secondary">
          You need to be 18 or older. We check this once and do not keep your birth date.
        </T>
        <Choices
          label="Before you start"
          selected={checks}
          onToggle={(value) =>
            setChecks((before) =>
              before.includes(value) ? before.filter((item) => item !== value) : [...before, value],
            )
          }
          options={[
            {
              value: 'india',
              label: 'I am based in India',
              detail: 'Investinder is only open in India for now.',
            },
            {
              value: 'terms',
              label: 'I agree to the terms and the privacy policy',
              detail:
                'We use your details to run your account and show your profile. You can delete everything at any time.',
            },
          ]}
        />
        {save.error ? <T accessibilityLiveRegion="assertive">{joinProblem(save.error)}</T> : null}
        <Button
          label="Continue"
          disabled={!ready || save.isPending}
          onPress={() => save.mutate()}
        />
        <Button kind="quiet" label="Sign out" onPress={signOut} />
      </ScrollView>
    </Screen>
  );
}
const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg },
  date: { flexDirection: 'row', gap: space.md },
  part: { flex: 1 },
});
