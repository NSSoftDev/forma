import { Redirect, Tabs } from 'expo-router';
import { View } from 'react-native';

import { useAuth } from '../../api/auth';
import { Icon } from '../../components/icons';
import { useInsets } from '../../components/insets';
import { Loading } from '../../components/ui';
import { C, F } from '../../theme';

const TABS = [
  { name: 'index', title: 'Сегодня', icon: 'home' },
  { name: 'workouts', title: 'Тренировки', icon: 'dumbbell' },
  { name: 'progress', title: 'Прогресс', icon: 'chart' },
  { name: 'profile', title: 'Профиль', icon: 'user' },
] as const;

export default function TabsLayout() {
  const { ready, signedIn } = useAuth();
  const insets = useInsets();
  if (!ready) return <Loading />;
  if (!signedIn) return <Redirect href="/login" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.magenta,
        tabBarInactiveTintColor: C.faint,
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11, lineHeight: 15 },
        tabBarItemStyle: { height: 54, paddingTop: 2 },
        tabBarStyle: {
          backgroundColor: 'rgba(15,15,21,0.97)',
          borderTopColor: C.line,
          height: 62 + insets.bottom,
          paddingTop: 8,
          paddingBottom: insets.bottom + 6,
        },
        sceneStyle: { backgroundColor: C.bg },
      }}>
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ color, focused }) => (
              <View style={{ alignItems: 'center' }}>
                <Icon name={t.icon} size={22} color={color as string} stroke={focused ? 2.3 : 1.8} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
