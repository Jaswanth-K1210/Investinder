import { Notice, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

/** Shown while the session loads. The root layout then moves people to where they belong. */
export default function Index() {
  const { phase, retry } = useSession();
  return (
    <Screen>
      {phase === 'unreachable' ? (
        <Notice
          title="You are offline"
          detail="Check your connection, then try again."
          action={{ label: 'Try again', onPress: retry }}
        />
      ) : (
        <Notice title="Opening Investinder" />
      )}
    </Screen>
  );
}
