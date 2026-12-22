import { Redirect, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { space } from '@investinder/tokens';
import { Button, Screen, T } from '@/components/ui';
import { useSession, type Persona } from '@/lib/session';

/** Opened by a long press on the Profile title. For guided sessions only. */
export default function Demo() {
  const { persona, demo } = useSession();
  if (!demo) return <Redirect href="/" />;
  const { offline, setOffline, setPersona } = demo;
  const choose = (next: Persona) => {
    setPersona(next);
    router.dismissTo('/');
  };
  return (
    <Screen title="Demo">
      <View style={styles.body}>
        <T>
          You are using the app as {persona === 'investor' ? 'an investor' : 'a startup founder'}.
        </T>
        <Button
          label="View as investor"
          kind={persona === 'investor' ? 'plain' : 'primary'}
          onPress={() => choose('investor')}
        />
        <Button
          label="View as startup"
          kind={persona === 'startup' ? 'plain' : 'primary'}
          onPress={() => choose('startup')}
        />
        <Button
          label={offline ? 'Go back online' : 'Pretend to be offline'}
          kind="plain"
          onPress={() => setOffline(!offline)}
        />
        <Button label="Close" kind="quiet" onPress={() => router.dismissTo('/')} />
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({ body: { padding: space.md, gap: space.md } });
