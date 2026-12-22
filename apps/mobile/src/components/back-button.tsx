import { router } from 'expo-router';
import { Button } from './ui';

export function BackButton() {
  return (
    <Button
      kind="quiet"
      label="Close"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
