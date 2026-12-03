import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useAuth } from '../../api/auth';
import { api, API_URL, clearCache, demoEngine, invalidate, IS_DEMO, useApi } from '../../api/client';
import type { Me, NutritionToday } from '../../api/types';
import { Icon } from '../../components/icons';
import { Bar, Card, GhostButton, IconButton, Loading, Screen, SectionTitle, T, tap } from '../../components/ui';
import { num } from '../../format';
import { C, R } from '../../theme';

type GoalKey = keyof Me['goals'];
const GOALS: { key: GoalKey; label: string; unit: string; step: number; icon: string }[] = [
  { key: 'workouts_month', label: 'Тренировок в месяц', unit: '', step: 1, icon: 'target' },
  { key: 'move_kcal', label: 'Движение', unit: 'ккал', step: 50, icon: 'flame' },
  { key: 'exercise_min', label: 'Упражнения', unit: 'мин', step: 5, icon: 'bolt' },
  { key: 'steps', label: 'Шаги', unit: '', step: 500, icon: 'steps' },
  { key: 'water_ml', label: 'Вода', unit: 'мл', step: 250, icon: 'drop' },
];

export default function ProfileScreen() {
  const me = useApi<Me>('/me');
  const food = useApi<NutritionToday>('/nutrition/today');
  const { signOut } = useAuth();
  if (!me.data) return <Loading />;
  const u = me.data;
  const initials = u.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  const setGoal = async (key: GoalKey, value: number) => {
    tap();
    await api('PATCH', '/me', { goals: { [key]: value } });
    invalidate();
  };
  const addMeal = async () => {
    tap();
    await api('POST', '/nutrition/today', { protein_g: 30, carbs_g: 45, fat_g: 12 });
    invalidate();
  };

  return (
    <Screen title="Профиль">
      <Card style={st.me}>
        <LinearGradient colors={[C.violet, C.magenta]} style={st.avatar}><T w="bold" size={20}>{initials}</T></LinearGradient>
        <View style={{ flex: 1 }}>
          <T w="bold" size={18}>{u.name}</T>
          <T size={13} color={C.muted}>{u.email}</T>
        </View>
      </Card>

      <Card style={st.coach} onPress={() => router.push('/coach')}>
        <LinearGradient colors={[C.violet, C.magenta]} style={st.coachIcon}><Icon name="coach" size={20} /></LinearGradient>
        <View style={{ flex: 1 }}>
          <T w="semibold" size={15}>Тренер Forma</T>
          <T size={12} color={C.green}>рекомендации по вашим данным</T>
        </View>
        <Icon name="chevron" size={18} color={C.faint} />
      </Card>

      {food.data ? (
        <>
          <SectionTitle title="Питание сегодня" action="+ приём пищи" onAction={addMeal} />
          <Card style={{ gap: 12 }}>
            {([['protein', 'Белки', [C.magenta, C.pink]], ['carbs', 'Углеводы', [C.violet, '#C084FC']], ['fat', 'Жиры', [C.cyan, '#60A5FA']]] as const).map(([k, label, colors]) => (
              <View key={k} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T size={13}>{label}</T>
                  <T size={12} color={C.muted}>{food.data![k].value} / {food.data![k].goal} г</T>
                </View>
                <Bar value={food.data![k].value / Math.max(food.data![k].goal, 1)} colors={colors as unknown as [string, string]} />
              </View>
            ))}
            <T size={12} color={C.muted}>{num(food.data.kcal)} ккал из макронутриентов</T>
          </Card>
        </>
      ) : null}

      <SectionTitle title="Цели" />
      <Card padded={false}>
        {GOALS.map((g, i) => (
          <View key={g.key} style={[st.goal, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Icon name={g.icon} size={16} color={C.muted} />
            <T size={14} style={{ flex: 1 }}>{g.label}</T>
            <IconButton size={30} onPress={() => setGoal(g.key, Math.max(g.step, u.goals[g.key] - g.step))}><Icon name="minus" size={13} /></IconButton>
            <T w="semibold" size={14} style={{ minWidth: 70, textAlign: 'center' }}>{num(u.goals[g.key])}{g.unit ? ` ${g.unit}` : ''}</T>
            <IconButton size={30} onPress={() => setGoal(g.key, u.goals[g.key] + g.step)}><Icon name="plus" size={13} /></IconButton>
          </View>
        ))}
      </Card>

      <SectionTitle title="Данные" />
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[st.dot, { backgroundColor: C.green }]} />
          <T size={13} style={{ flex: 1 }}>{IS_DEMO ? 'Офлайн-демо: ответы API считаются в браузере' : `API: ${API_URL}`}</T>
        </View>
        {IS_DEMO ? (
          <GhostButton label="Сбросить демо-данные" icon={<Icon name="reset" size={15} />} onPress={() => { demoEngine().reset(); clearCache(); router.replace('/(tabs)'); }} />
        ) : (
          <GhostButton label="Выйти" icon={<Icon name="logout" size={15} />} onPress={signOut} />
        )}
      </Card>
    </Screen>
  );
}

const st = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  coach: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  coachIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 54 },
  dot: { width: 8, height: 8, borderRadius: R.pill },
});
