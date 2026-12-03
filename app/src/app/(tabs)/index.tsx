import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { api, invalidate, useApi } from '../../api/client';
import type { Today, Week } from '../../api/types';
import { startWorkout } from '../../components/actions';
import { ActivityRings, Bars } from '../../components/charts';
import { Icon } from '../../components/icons';
import { useScreenWidth } from '../../components/insets';
import { Badge, Bar, Card, ErrorBox, Loading, Screen, SectionTitle, T, tap } from '../../components/ui';
import { hm, longDate, num, plural, relDay } from '../../format';
import { ACCENT, C, KIND_LABEL, R } from '../../theme';

const RING_COLORS: Record<string, [string, string]> = {
  move: [C.magenta, C.pink],
  exercise: [C.violet, '#C084FC'],
  steps: [C.cyan, '#60A5FA'],
};

export default function TodayScreen() {
  const today = useApi<Today>('/today');
  const week = useApi<Week>('/week');
  const width = useScreenWidth();
  if (!today.data) return today.error ? <Screen title="Сегодня"><ErrorBox message={today.error.message} onRetry={today.reload} /></Screen> : <Loading />;
  const t = today.data;
  const initials = 'АК';
  const plan = t.plan;

  const addWater = async () => {
    tap();
    await api('POST', '/activity/water', { ml: 250 });
    invalidate();
  };

  return (
    <Screen
      subtitle={longDate(t.date)}
      title={`Привет, ${t.name}`}
      right={
        <Pressable onPress={() => router.push('/(tabs)/profile')}>
          <LinearGradient colors={[C.violet, C.magenta]} style={st.avatar}><T w="bold" size={14}>{initials}</T></LinearGradient>
        </Pressable>
      }>
      <View style={st.streak}>
        <Icon name="flame" size={16} color={C.orange} />
        <T w="semibold" size={13}>{t.streak.days} {plural(t.streak.days, 'день', 'дня', 'дней')}</T>
        <T size={13} color={C.muted}>серия тренировок</T>
      </View>

      <Card style={st.rings}>
        <ActivityRings size={146} stroke={15} values={(['move', 'exercise', 'steps'] as const).map((k) => ({ ...t.rings[k], colors: RING_COLORS[k] }))} />
        <View style={{ flex: 1, gap: 12 }}>
          {([['move', 'Движение', 'ккал'], ['exercise', 'Упражнения', 'мин'], ['steps', 'Шаги', '']] as const).map(([k, label, unit]) => (
            <View key={k}>
              <T size={12} color={C.muted}>{label}</T>
              <T w="bold" size={17} color={RING_COLORS[k][0]}>
                {num(t.rings[k].value)}
                <T w="medium" size={12} color={C.muted}> / {num(t.rings[k].goal)} {unit}</T>
              </T>
            </View>
          ))}
        </View>
      </Card>

      <View style={st.vitals}>
        <Card style={st.vital}>
          <Icon name="heart" size={18} color={C.magenta} />
          <T w="bold" size={20} style={{ marginTop: 10 }}>{t.vitals.resting_hr ?? '—'}</T>
          <T size={11} color={C.muted}>уд/мин в покое</T>
        </Card>
        <Card style={st.vital}>
          <Icon name="moon" size={18} color={C.violet} />
          <T w="bold" size={20} style={{ marginTop: 10 }}>{hm(t.vitals.sleep_min)}</T>
          <T size={11} color={C.muted}>сон</T>
        </Card>
        <Card style={st.vital} onPress={addWater}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Icon name="drop" size={18} color={C.cyan} />
            <Icon name="plus" size={16} color={C.muted} />
          </View>
          <T w="bold" size={20} style={{ marginTop: 10 }}>{num(t.vitals.water_ml / 1000, 1)} л</T>
          <T size={11} color={C.muted}>вода · +250 мл</T>
        </Card>
      </View>

      <SectionTitle title={plan && plan.date !== t.date ? 'Следующая тренировка' : 'План на сегодня'} action="Все" onAction={() => router.push('/(tabs)/workouts')} />
      {plan ? (
        <Pressable
          testID="start-plan"
          disabled={plan.status === 'done'}
          onPress={() => (plan.status === 'done' ? null : startWorkout(plan.day_id))}
          style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>
          <LinearGradient colors={plan.status === 'done' ? [C.card2, C.card2] : ['#5B1E5E', '#3A1D6E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.plan}>
            <View style={st.planIcon}><Icon name={plan.kind === 'strength' ? 'dumbbell' : plan.kind === 'hiit' ? 'bolt' : plan.kind === 'run' ? 'pulse' : 'moon'} size={22} /></View>
            <View style={{ flex: 1 }}>
              <T w="semibold" size={16}>{plan.title}</T>
              <T size={12} color="#D7C9E8" style={{ marginTop: 2 }}>
                {plan.date !== t.date ? `${relDay(plan.date!, t.date)} · ` : ''}{plan.minutes} мин{plan.exercises_count ? ` · ${plan.exercises_count} ${plural(plan.exercises_count, 'упражнение', 'упражнения', 'упражнений')}` : ` · ${KIND_LABEL[plan.kind]}`}
              </T>
            </View>
            {plan.status === 'done' ? (
              <Badge label="Выполнено" color={C.green} />
            ) : (
              <View style={st.play}><Icon name="play" size={18} color={C.magenta} /></View>
            )}
          </LinearGradient>
        </Pressable>
      ) : (
        <Card onPress={() => router.push('/(tabs)/workouts')}>
          <T color={C.muted}>Выберите программу — и план появится здесь.</T>
        </Card>
      )}

      {t.coach_tip ? (
        <Card style={st.coach} onPress={() => router.push('/coach')}>
          <LinearGradient colors={[C.violet, C.magenta]} style={st.coachIcon}><Icon name="coach" size={16} /></LinearGradient>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13} style={{ marginBottom: 3 }}>Тренер советует</T>
            <T size={13} color="#C9C9D8" style={{ lineHeight: 19 }}>{t.coach_tip}</T>
          </View>
          <Icon name="chevron" size={18} color={C.faint} />
        </Card>
      ) : null}

      {week.data ? (
        <>
          <SectionTitle title="Неделя" />
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <View>
                <T size={12} color={C.muted}>Активные калории</T>
                <T w="bold" size={26}>{num(week.data.total_kcal)} <T w="medium" size={13} color={C.muted}>ккал</T></T>
              </View>
              {week.data.change_pct !== null ? (
                <Badge label={`${week.data.change_pct >= 0 ? '▲' : '▼'} ${Math.abs(week.data.change_pct)}%`} color={week.data.change_pct >= 0 ? C.green : C.orange} />
              ) : null}
            </View>
            <Bars width={width - 36 - 34} height={110} values={week.data.days.map((d) => d.active_kcal)} labels={week.data.days.map((d) => d.weekday)}
              highlight={week.data.days.findIndex((d) => d.date === t.date)} />
          </Card>

          <SectionTitle title="Последние тренировки" action="История" onAction={() => router.push('/history')} />
          <Card padded={false}>
            {week.data.sessions.slice(0, 3).map((s, i) => (
              <View key={s.id} style={[st.recent, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <View style={[st.recentIcon, { backgroundColor: (ACCENT[s.kind]?.[0] ?? C.violet) + '22' }]}>
                  <Icon name={s.kind === 'strength' ? 'dumbbell' : s.kind === 'run' ? 'pulse' : s.kind === 'hiit' ? 'bolt' : 'moon'} size={18} color={ACCENT[s.kind]?.[0] ?? C.violet} />
                </View>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={14}>{s.title}</T>
                  <T size={12} color={C.muted}>{relDay(s.date, t.date)} · {s.start_time} · {s.duration_min} мин</T>
                </View>
                <T w="semibold" size={13} color="#D9D9E6">{num(s.kcal)} ккал</T>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <Card style={{ marginTop: 18 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="target" size={16} color={C.magenta} />
            <T w="semibold" size={14}>Цель месяца — {t.month_goal.goal} {plural(t.month_goal.goal, 'тренировка', 'тренировки', 'тренировок')}</T>
          </View>
        </View>
        <Bar value={t.month_goal.done / Math.max(t.month_goal.goal, 1)} height={8} />
        <T size={12} color={C.muted} style={{ marginTop: 8 }}>
          {t.month_goal.done} из {t.month_goal.goal} · осталось {t.month_goal.days_left} {plural(t.month_goal.days_left, 'день', 'дня', 'дней')}
        </T>
      </Card>
    </Screen>
  );
}

const st = StyleSheet.create({
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, height: 32, borderRadius: R.pill,
    backgroundColor: 'rgba(255,154,61,0.1)', borderWidth: 1, borderColor: 'rgba(255,154,61,0.25)', marginBottom: 14 },
  rings: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  vitals: { flexDirection: 'row', gap: 10, marginTop: 10 },
  vital: { flex: 1, padding: 14 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: R.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  planIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },
  coach: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  coachIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  recentIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
