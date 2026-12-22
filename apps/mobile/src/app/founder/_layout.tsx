import { AppTabs } from '@/components/tabs';

export default function FounderTabs() {
  return (
    <AppTabs
      tabs={[
        { name: 'profile', title: 'Profile', icon: 'flame-outline' },
        { name: 'post', title: 'Post', icon: 'add-circle-outline' },
        { name: 'matches', title: 'Matches', icon: 'chatbubbles-outline' },
        { name: 'analytics', title: 'Analytics', icon: 'bar-chart-outline' },
      ]}
    />
  );
}
