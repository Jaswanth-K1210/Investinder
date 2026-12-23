import { space } from '@investinder/tokens';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { BackButton } from '@/components/back-button';
import { Button, Row, Screen, T } from '@/components/ui';
import { joinProblem } from '@/lib/join-text';
import { useSession } from '@/lib/session';

export default function Settings() {
  const { api, account, signOut } = useSession();
  const [sure, setSure] = useState(false);
  const remove = useMutation({ mutationFn: () => api.account.remove(), onSuccess: signOut });
  const everywhere = useMutation({
    mutationFn: () => api.auth.signOutEverywhere(),
    onSuccess: signOut,
  });
  const owner = account?.startup?.role === 'owner';
  return (
    <Screen title="Settings" right={<BackButton />}>
      <ScrollView>
        {account ? (
          <Row>
            <T variant="label">Signed in as</T>
            <T>{account.email}</T>
          </Row>
        ) : null}
        <Row>
          <Button kind="plain" label="Sign out" style={styles.start} onPress={signOut} />
        </Row>
        {account ? (
          <Row>
            <T variant="heading">Lost a phone?</T>
            <T>Sign out here and on every other phone and browser. It can take 15 minutes.</T>
            <Button
              kind="plain"
              label="Sign out everywhere"
              disabled={everywhere.isPending}
              style={styles.start}
              onPress={() => everywhere.mutate()}
            />
            {everywhere.error ? (
              <T accessibilityLiveRegion="assertive">{joinProblem(everywhere.error)}</T>
            ) : null}
          </Row>
        ) : null}
        <Row>
          <T variant="heading">Delete account</T>
          <T>
            This removes your details, media and messages at once.
            {owner
              ? ' Your startup, its posts and its streak go too, because you are the owner.'
              : ''}{' '}
            It cannot be undone.
          </T>
          {sure ? (
            <>
              <Button
                label="Delete everything"
                disabled={remove.isPending}
                style={styles.start}
                onPress={() => remove.mutate()}
              />
              <Button
                kind="quiet"
                label="Keep my account"
                style={styles.start}
                onPress={() => setSure(false)}
              />
            </>
          ) : (
            <Button
              kind="plain"
              label="Delete my account"
              style={styles.start}
              onPress={() => setSure(true)}
            />
          )}
          {remove.error ? (
            <T accessibilityLiveRegion="assertive">{joinProblem(remove.error)}</T>
          ) : null}
        </Row>
      </ScrollView>
    </Screen>
  );
}
const styles = StyleSheet.create({ start: { alignSelf: 'flex-start', marginTop: space.sm } });
