import { InvestorForm } from '@/components/investor-form';
import { Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function JoinInvestor() {
  const { signedIn } = useSession();
  return (
    <Screen title="Your profile">
      <InvestorForm onSaved={signedIn} />
    </Screen>
  );
}
