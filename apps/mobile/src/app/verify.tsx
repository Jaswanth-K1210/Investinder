import { router } from 'expo-router';
import { BackButton } from '@/components/back-button';
import { InvestorForm } from '@/components/investor-form';
import { Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

/** For investors who chose "Save for now" when they joined, or were turned down. */
export default function Verify() {
  const { signedIn } = useSession();
  return (
    <Screen title="Get verified" right={<BackButton />}>
      <InvestorForm
        onSaved={(account) => {
          signedIn(account);
          router.replace('/investor/profile');
        }}
      />
    </Screen>
  );
}
