import { AppTabs } from '@/components/tabs';

export default function InvestorTabs() {
  return (
    <AppTabs
      tabs={[
        { name: 'discover', title: 'Discover', icon: 'albums-outline' },
        { name: 'following', title: 'Following', icon: 'people-outline' },
        { name: 'matches', title: 'Matches', icon: 'chatbubbles-outline' },
        { name: 'profile', title: 'Profile', icon: 'person-outline' },
      ]}
    />
  );
}
