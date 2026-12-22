import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ScrollView } from 'react-native';
import { InvestorDetails } from '@/components/investor-details';
import { QueryView, Row, Screen } from '@/components/ui';
import { useApi } from '@/lib/session';

export default function InvestorProfileScreen() {
  const api = useApi();
  const me = useQuery({ queryKey: ['investor', 'me'], queryFn: () => api.me() });
  return (
    <Screen title="Profile" onLongPressTitle={() => router.push('/demo')}>
      <QueryView query={me}>
        {(data) => (
          <ScrollView>
            {data.role === 'investor' ? (
              <Row>
                <InvestorDetails investor={data.investor} />
              </Row>
            ) : null}
          </ScrollView>
        )}
      </QueryView>
    </Screen>
  );
}
