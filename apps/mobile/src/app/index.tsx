import { Redirect } from 'expo-router';
import { useSession } from '@/lib/session';

export default function Index() {
  const { persona } = useSession();
  return <Redirect href={persona === 'investor' ? '/investor/discover' : '/founder/profile'} />;
}
