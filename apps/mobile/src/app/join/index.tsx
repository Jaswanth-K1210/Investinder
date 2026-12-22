import type { ApiClient } from '@investinder/api-client';
import type { Account } from '@investinder/contracts';
import { space } from '@investinder/tokens';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Field } from '@/components/field';
import { Button, Screen, T } from '@/components/ui';
import { joinProblem } from '@/lib/join-text';
import { useSession } from '@/lib/session';
import { available, signInWithApple, signInWithGoogle, signInWithLinkedIn } from '@/lib/sign-in';

export default function Join() {
  const { api, signedIn } = useSession();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);

  const start = useMutation({
    mutationFn: () => api.auth.startEmail(email.trim()),
    onSuccess: () => setSent(true),
  });
  const signIn = useMutation({
    mutationFn: (method: (api: ApiClient) => Promise<Account | null>) => method(api),
    onSuccess: (account) => {
      if (account) signedIn(account);
    },
  });
  const problem = start.error ?? signIn.error;
  const busy = start.isPending || signIn.isPending;
  return (
    <Screen title="Investinder">
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <T variant="heading">Follow startup journeys, one update at a time.</T>
        {sent ? (
          <>
            <T>We sent a 6 digit code to {email.trim()}.</T>
            <Field
              label="Code"
              value={code}
              onChangeText={setCode}
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
            />
            <Button
              label="Continue"
              disabled={busy || !/^\d{6}$/.test(code)}
              onPress={() => signIn.mutate((client) => client.auth.verifyEmail(email.trim(), code))}
            />
            <Button
              kind="quiet"
              label="Use another address"
              onPress={() => {
                setSent(false);
                setCode('');
                signIn.reset();
              }}
            />
          </>
        ) : (
          <>
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              inputMode="email"
              autoCapitalize="none"
              autoComplete="email"
            />
            <Button
              label="Email me a code"
              disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())}
              onPress={() => start.mutate()}
            />
            {available.apple ? (
              <Button
                kind="plain"
                label="Sign in with Apple"
                disabled={busy}
                onPress={() => signIn.mutate(signInWithApple)}
              />
            ) : null}
            {available.google ? (
              <Button
                kind="plain"
                label="Sign in with Google"
                disabled={busy}
                onPress={() => signIn.mutate(signInWithGoogle)}
              />
            ) : null}
            {available.linkedin ? (
              <Button
                kind="plain"
                label="Sign in with LinkedIn"
                disabled={busy}
                onPress={() => signIn.mutate(signInWithLinkedIn)}
              />
            ) : null}
          </>
        )}
        {problem ? <T accessibilityLiveRegion="assertive">{joinProblem(problem)}</T> : null}
      </ScrollView>
    </Screen>
  );
}
const styles = StyleSheet.create({ body: { padding: space.md, gap: space.md } });
