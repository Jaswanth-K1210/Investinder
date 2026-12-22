import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ScrollView } from 'react-native';
import { InvestorDetails } from '@/components/investor-details';
import { Button, QueryView, Row, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function InvestorProfileScreen() {
  const { api, demo } = useSession();
  const me = useQuery({ queryKey: ['investor', 'me'], queryFn: () => api.account.get() });
  return (
    <Screen
      title="Profile"
      {...(demo ? { onLongPressTitle: () => router.push('/demo') } : {})}
      right={<Button kind="quiet" label="Settings" onPress={() => router.push('/settings')} />}
    >
      <QueryView query={me}>
        {(data) => (
          <ScrollView>
            {data.investor ? (
              <Row>
                <InvestorDetails investor={data.investor} />
                {!demo && ['unverified', 'rejected'].includes(data.investor.verification) ? (
                  <Button
                    kind="plain"
                    label="Get verified"
                    style={{ alignSelf: 'flex-start' }}
                    onPress={() => router.push('/verify')}
                  />
                ) : null}
              </Row>
            ) : null}
          </ScrollView>
        )}
      </QueryView>
    </Screen>
  );
}
