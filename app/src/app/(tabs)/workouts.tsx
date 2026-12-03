import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useApi } from '../../api/client';
import type { PlanWeek, ProgramList } from '../../api/types';
import { startWorkout } from '../../components/actions';
import { Icon } from '../../components/icons';
import { Badge, Bar, Card, Loading, Screen, SectionTitle, T } from '../../components/ui';
import { ACCENT, C, F, KIND_LABEL, R } from '../../theme';

const STATUS: Record<string, { label: string; color: string }> = {
  done: { label: 'Готово', color: C.green },
  today: { label: 'Начать', color: C.magenta },
  missed: { label: 'Пропущено', color: C.faint },
  upcoming: { label: 'Скоро', color: C.muted },
};

export default function WorkoutsScreen() {
  const plan = useApi<PlanWeek>('/plan/week');
  const programs = useApi<ProgramList>('/programs');
  const [q, setQ] = useState('');
  if (!programs.data) return <Loading />;
  const p = plan.data;
  const list = programs.data.filter((x) => !q || x.title.toLowerCase().includes(q.trim().toLowerCase()));
  const enrolled = list.find((x) => x.enrolled);
  const others = list.filter((x) => !x.enrolled);

  return (
    <Screen title={p ? `Неделя ${p.week_no}` : 'Тренировки'} right={p ? <Badge label={p.program.title} /> : undefined}>
      {p ? (
        <>
          <View style={st.days}>
            {p.days.map((d) => {
              const status = d.workout?.status;
              return (
                <View key={d.date} style={[st.day, status === 'today' && st.dayToday]}>
                  <T size={11} color={status === 'today' ? '#fff' : C.muted}>{d.weekday}</T>
                  <T w="bold" size={15} color={status === 'today' ? '#fff' : C.text}>{+d.date.slice(8, 10)}</T>
                  <View style={[st.dot, { backgroundColor: status === 'done' ? C.green : status ? (status === 'today' ? '#fff' : C.faint) : 'transparent' }]} />
                </View>
              );
            })}
          </View>

          <View style={{ gap: 10, marginTop: 14 }}>
            {p.days.filter((d) => d.workout).map((d) => {
              const w = d.workout!;
              const s = STATUS[w.status];
              return (
                <Card key={d.date} style={[st.item, w.status === 'today' && { borderColor: C.magenta + '88' }]}
                  onPress={w.status === 'today' ? () => startWorkout(w.day_id) : undefined}>
                  <View style={[st.statusDot, { backgroundColor: s.color + (w.status === 'done' ? 'FF' : '55') }]}>
                    {w.status === 'done' ? <Icon name="check" size={12} color="#04241A" stroke={3} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T w="semibold" size={15}>{w.title}</T>
                    <T size={12} color={C.muted}>{d.weekday} · {w.minutes} мин · {KIND_LABEL[w.kind]}</T>
                  </View>
                  {w.status === 'today' ? (
                    <LinearGradient colors={[C.magenta, C.violet]} style={st.startBtn}><T w="semibold" size={12}>Начать</T></LinearGradient>
                  ) : (
                    <T w="medium" size={12} color={s.color}>{w.status === 'done' ? '' : s.label}</T>
                  )}
                </Card>
              );
            })}
          </View>

          <Card style={{ marginTop: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
              <T size={13} color={C.muted}>Прогресс программы</T>
              <T w="semibold" size={13}>{p.progress_pct}%</T>
            </View>
            <Bar value={p.progress_pct / 100} height={8} />
          </Card>
        </>
      ) : null}

      <SectionTitle title="Программы" />
      <View style={st.search}>
        <Icon name="search" size={16} color={C.faint} />
        <TextInput value={q} onChangeText={setQ} placeholder="Поиск программ" placeholderTextColor={C.faint} style={st.input} />
      </View>

      {enrolled ? (
        <Pressable onPress={() => router.push({ pathname: '/program', params: { slug: enrolled.slug } })}>
          <LinearGradient colors={ACCENT[enrolled.color] ?? [C.magenta, C.violet]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.featured}>
            <View style={st.featuredIcon}><Icon name={enrolled.icon} size={64} color="rgba(255,255,255,0.28)" stroke={1.5} /></View>
            <Badge label={`${enrolled.weeks} недель`} color="#fff" />
            <T w="bold" size={22} style={{ marginTop: 10 }}>{enrolled.title}</T>
            <T size={13} color="rgba(255,255,255,0.85)">{enrolled.per_week} тренировки в неделю · {enrolled.level.toLowerCase()} уровень</T>
          </LinearGradient>
        </Pressable>
      ) : null}

      <View style={{ gap: 10, marginTop: 10 }}>
        {others.map((x) => {
          const [a, b] = ACCENT[x.color] ?? [C.violet, C.purple];
          return (
            <Card key={x.slug} style={st.prog} onPress={() => router.push({ pathname: '/program', params: { slug: x.slug } })}>
              <LinearGradient colors={[a, b]} style={st.progIcon}><Icon name={x.icon} size={20} /></LinearGradient>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={15}>{x.title}</T>
                <T size={12} color={C.muted}>{x.per_week === 7 ? 'Ежедневно' : `${x.weeks} недель · ${x.per_week}×/нед`} · {x.minutes} мин</T>
              </View>
              <Badge label={x.level} color={C.muted} />
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 44, height: 62, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  dayToday: { backgroundColor: C.magenta, borderColor: C.magenta },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  statusDot: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  startBtn: { paddingHorizontal: 14, height: 30, borderRadius: R.pill, justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 14, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, marginBottom: 12 },
  input: { flex: 1, color: C.text, fontFamily: F.regular, fontSize: 14, height: 40 },
  featured: { borderRadius: R.lg, padding: 18, paddingTop: 70, overflow: 'hidden' },
  featuredIcon: { position: 'absolute', right: 16, top: 14 },
  prog: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  progIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
