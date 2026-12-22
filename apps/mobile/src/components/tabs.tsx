import Ionicons from '@expo/vector-icons/Ionicons';
import { color } from '@investinder/tokens';
import { Tabs } from 'expo-router';

export interface Tab {
  name: string;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}

export function AppTabs({ tabs }: { tabs: Tab[] }) {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.text,
        tabBarInactiveTintColor: color.textSecondary,
        // Fits the icon and the whole label, with letters like g, in the 49 point bar.
        tabBarItemStyle: { paddingVertical: 1 },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 15 },
        tabBarStyle: {
          backgroundColor: color.background,
          borderTopColor: color.hairline,
          elevation: 0,
        },
      }}
    >
      {tabs.map(({ name, title, icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ focused, size }) => (
              <Ionicons
                name={icon}
                color={focused ? color.text : color.textSecondary}
                size={size}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
