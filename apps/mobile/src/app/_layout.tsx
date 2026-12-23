import {
  router,
  Stack,
  usePathname,
  useRootNavigationState,
  type ErrorBoundaryProps,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Notice, Screen } from '@/components/ui';
import { moveTo } from '@/lib/home-path';
import { SessionProvider, useSession } from '@/lib/session';

/** The only place that moves people between joining and the app, so two moves can never clash. */
function Routes() {
  const { phase, account, persona } = useSession();
  const pathname = usePathname();
  const mounted = Boolean(useRootNavigationState()?.key);
  const target = moveTo(pathname, phase, account, persona);
  useEffect(() => {
    if (mounted && target) router.replace(target);
  }, [mounted, target, pathname]);
  return <Stack screenOptions={{ headerShown: false }} />;
}

/** Shown instead of a blank app when a screen breaks. The error itself is never shown to people. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <Screen>
      <Notice
        title="Something went wrong"
        detail="Sorry about that. You can carry on from here."
        action={{ label: 'Start again', onPress: () => void retry() }}
      />
    </Screen>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <StatusBar style="auto" />
        <Routes />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}
