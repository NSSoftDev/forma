/**
 * Active workout: running timer, live calories (and a simulated heart-rate sensor in the
 * demo), per-exercise set log with weight/reps steppers, rest timer, and the summary with
 * new personal records when the workout is finished.
 */
import { router } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { api, invalidate, IS_DEMO, useApi } from '../api/client';
import type { FinishReport, Progress, Session } from '../api/types';
import { AreaLine } from '../components/charts';
import { Icon } from '../components/icons';
import { useInsets, useScreenWidth } from '../components/insets';
import { Badge, Bar, Card, GhostButton, GradientButton, IconButton, Loading, T, tap } from '../components/ui';
import { sessionKcal } from '../demo/core';
import { clock, kg, num, plural } from '../format';
import { C, R } from '../theme';

type Ex = Session['exercises'][number];

const parseLocal = (s: string) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19));

/** Current time as state, refreshed every `ms` (keeps render pure). */
function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Demo-only heart-rate stream: warms up, rises with each working set, recovers during rest. */
function useSimulatedHr(active: boolean, effort: number) {
  const [samples, setSamples] = useState<number[]>([]);
  const ref = useRef({ hr: 96, t: 0 });
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      const s = ref.current;
      s.t += 1;
      const target = 112 + effort * 34 + Math.sin(s.t / 9) * 5;
      s.hr += (target - s.hr) * 0.18 + (Math.random() - 0.5) * 3;
      setSamples((xs) => [...xs.slice(-59), Math.round(s.hr)]);
    }, 1000);
    return () => clearInterval(id);
  }, [active, effort]);
  return samples;
}

export default function WorkoutScreen() {
  const insets = useInsets();
  const width = useScreenWidth();
  const fetched = useApi<Session | null>('/sessions/active');
  const body = useApi<Progress>('/progress?range=week');
  const [local, setSession] = useState<Session | null>(null);
  const [exIndex, setExIndex] = useState<number | null>(null);
  const [paused, setPaused] = useState<{ since: number | null; total: number }>({ since: null, total: 0 });
  const [rest, setRest] = useState<{ until: number; total: number; next: string } | null>(null);
  const [report, setReport] = useState<FinishReport | null>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const exY = useRef(0);
  const now = useNow(500);
  // latest server state: our own mutation responses first, then the fetched session
  const session = local ?? fetched.data ?? null;
  const firstPending = session ? Math.max(0, session.exercises.findIndex((e) => e.sets.some((x) => !x.done))) : 0;
  const current = exIndex ?? firstPending;
  const elapsed = session ? Math.max(0, (now - parseLocal(session.started_at).getTime() - paused.total - (paused.since ? now - paused.since : 0)) / 1000) : 0;
  const resting = rest && rest.until > now;
  const hr = useSimulatedHr(IS_DEMO && !!session && !paused.since && !report, resting ? 0.35 : 1);
  const bodyKg = body.data?.weight.current ?? 75;
  const kcal = session ? sessionKcal(session.kind, elapsed, bodyKg) : 0;

  const patch = useCallback(async (setId: number, change: Partial<{ weight: number; reps: number; done: boolean }>) => {
    if (!session) return;
    const next = await api<Session>('PATCH', `/sessions/${session.id}/sets/${setId}`, change);
    setSession(next);
    return next;
  }, [session]);

  const completeSet = useCallback(async (ex: Ex, setId: number) => {
    tap();
    const next = await patch(setId, { done: true });
    if (!next) return;
    const cur = next.exercises.find((e) => e.exercise_id === ex.exercise_id)!;
    const pending = cur.sets.find((x) => !x.done);
    const nextEx = pending ? cur : next.exercises.find((e) => e.sets.some((x) => !x.done));
    const nextSet = nextEx?.sets.find((x) => !x.done);
    scroller.current?.scrollTo({ y: Math.max(0, exY.current - 8), animated: true }); // keep the table and the rest timer in view
    if (nextSet) setRest({ until: Date.now() + ex.rest_s * 1000, total: ex.rest_s, next: `${nextEx === cur ? '' : nextEx!.name + ': '}${num(nextSet.weight, Number.isInteger(nextSet.weight) ? 0 : 1)} кг × ${nextSet.reps}` });
    if (!pending && nextEx && nextEx !== cur) setTimeout(() => setExIndex(next.exercises.indexOf(nextEx)), 900);
  }, [patch]);

  const finish = async () => {
    if (!session || busy) return;
    setBusy(true);
    try {
      const avg = hr.length ? Math.round(hr.reduce((a, b) => a + b, 0) / hr.length) : null;
      const r = await api<FinishReport>('POST', `/sessions/${session.id}/finish`, {
        duration_s: Math.round(elapsed), avg_hr: avg, max_hr: hr.length ? Math.max(...hr) : null,
      });
      setReport(r);
      invalidate();
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!session) return;
    await api('DELETE', `/sessions/${session.id}`);
    invalidate();
    router.back();
  };

  const addSet = async (ex: Ex) => {
    if (!session) return;
    tap();
    setSession(await api<Session>('POST', `/sessions/${session.id}/sets`, { exercise_id: ex.exercise_id }));
  };

  const doneExercises = useMemo(() => session?.exercises.filter((e) => e.sets.every((x) => x.done)).length ?? 0, [session]);

  if (report) return <Summary report={report} />;
  if (fetched.data === undefined && !session) return <Loading />;
  if (!session) {
    return (
      <View style={[st.empty, { paddingTop: insets.top + 40 }]}>
        <Icon name="dumbbell" size={36} color={C.faint} />
        <T w="semibold" size={18}>Нет активной тренировки</T>
        <GhostButton label="Назад" onPress={() => router.back()} />
      </View>
    );
  }

  const ex = session.exercises[current];
  const activeSet = ex?.sets.find((x) => !x.done);
  const restLeft = rest ? Math.max(0, Math.ceil((rest.until - now) / 1000)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: 300 }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={['#3B1240', '#1A0F2A', C.bg]} style={{ paddingTop: insets.top + 6, paddingHorizontal: 18, paddingBottom: 6 }}>
          <View style={st.topRow}>
            <IconButton label="Свернуть" size={38} color="rgba(255,255,255,0.08)" onPress={() => router.back()}><Icon name="back" size={18} /></IconButton>
            <T w="semibold" size={15}>{session.title}</T>
            <IconButton label="Меню" size={38} color="rgba(255,255,255,0.08)" onPress={() => setMenu(true)}><Icon name="close" size={18} /></IconButton>
          </View>
          <T size={12} color="#C9B6D9" style={{ textAlign: 'center', marginTop: 14 }}>{paused.since ? 'Пауза' : 'Время тренировки'}</T>
          <T w="bold" size={58} style={{ textAlign: 'center', letterSpacing: -2, fontVariant: ['tabular-nums'] }} testID="timer">{clock(elapsed)}</T>
          <View style={st.stats}>
            {IS_DEMO ? (
              <View style={st.stat}>
                <Icon name="heart" size={16} color={C.magenta} />
                <T w="bold" size={20} style={{ marginTop: 4 }}>{hr.length ? hr[hr.length - 1] : '—'}</T>
                <T size={10} color={C.muted}>уд/мин</T>
              </View>
            ) : null}
            <View style={st.stat}>
              <Icon name="flame" size={16} color={C.orange} />
              <T w="bold" size={20} style={{ marginTop: 4 }}>{kcal}</T>
              <T size={10} color={C.muted}>ккал</T>
            </View>
            <View style={st.stat}>
              <Icon name="bolt" size={16} color={C.violet} />
              <T w="bold" size={20} style={{ marginTop: 4 }}>{doneExercises}/{session.exercises.length}</T>
              <T size={10} color={C.muted}>упражн.</T>
            </View>
          </View>
          {IS_DEMO && hr.length > 3 ? (
            <View style={st.hrCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                <T size={11} color={C.muted}>Пульс · зона {hr[hr.length - 1] > 140 ? 3 : hr[hr.length - 1] > 120 ? 2 : 1}</T>
                <T size={11} color={C.faint}>симуляция датчика</T>
              </View>
              <AreaLine values={hr} width={width - 36 - 28} height={56} color={C.magenta} color2={C.orange} dot={false} />
            </View>
          ) : null}
        </LinearGradient>

        {ex ? (
          <View style={{ paddingHorizontal: 18 }} onLayout={(e) => (exY.current = e.nativeEvent.layout.y)}>
            <View style={st.exHead}>
              <View style={{ flex: 1 }}>
                <T w="bold" size={22}>{ex.name}</T>
                <T size={12} color={C.muted} style={{ marginTop: 3 }}>{ex.cue}</T>
              </View>
              <Badge label={`${current + 1} / ${session.exercises.length}`} />
            </View>
            {(ex.previous || ex.suggestion) ? (
              <View style={st.hints}>
                {ex.previous ? <T size={12} color={C.muted}>Прошлый раз: <T w="semibold" size={12} color="#D9D9E6">{ex.previous}</T></T> : null}
                {ex.suggestion && ex.suggestion.action !== 'keep' ? (
                  <View style={st.coachHint}>
                    <Icon name="coach" size={13} color={ex.suggestion.action === 'increase' ? C.green : C.orange} />
                    <T w="semibold" size={12} color={ex.suggestion.action === 'increase' ? C.green : C.orange}>
                      {ex.suggestion.action === 'increase' ? `Тренер: +${num(ex.suggestion.to - ex.suggestion.from, 1).replace(',0', '')} кг` : `Тренер: разгрузка до ${kg(ex.suggestion.to)}`}
                    </T>
                  </View>
                ) : null}
              </View>
            ) : null}

            <Card padded={false} style={{ marginTop: 12 }}>
              <View style={st.thead}>
                <T size={11} color={C.muted} style={{ width: 44 }}>Подход</T>
                <T size={11} color={C.muted} style={{ flex: 1, textAlign: 'center' }}>Вес, кг</T>
                <T size={11} color={C.muted} style={{ flex: 1, textAlign: 'center' }}>Повторы</T>
                <View style={{ width: 40 }} />
              </View>
              {ex.sets.map((x, i) => {
                const isActive = activeSet?.id === x.id;
                return (
                  <View key={x.id} style={[st.setRow, isActive && st.setActive]} testID={`set-${i + 1}`}>
                    <T w="bold" size={15} color={x.done ? C.muted : C.text} style={{ width: 44, textAlign: 'center' }}>{i + 1}</T>
                    <Stepper value={x.weight} step={2.5} disabled={x.done} onChange={(v) => patch(x.id, { weight: v })} decimals testID={`w-${i + 1}`} />
                    <Stepper value={x.reps} step={1} disabled={x.done} onChange={(v) => patch(x.id, { reps: v })} testID={`r-${i + 1}`} />
                    <Pressable testID={`done-${i + 1}`} onPress={() => (x.done ? patch(x.id, { done: false }) : completeSet(ex, x.id))} style={[st.check, x.done && { backgroundColor: C.green, borderColor: C.green }]}>
                      {x.done ? <Icon name="check" size={16} color="#04241A" stroke={3} /> : null}
                    </Pressable>
                  </View>
                );
              })}
              <Pressable onPress={() => addSet(ex)} style={st.addSet}>
                <Icon name="plus" size={15} color={C.magenta} />
                <T w="medium" size={13} color={C.magenta}>Добавить подход</T>
              </Pressable>
            </Card>

            {rest && restLeft > 0 ? (
              <Card style={[st.rest, { marginTop: 12 }]}>
                <View style={st.restIcon}><Icon name="timer" size={18} color={C.cyan} /></View>
                <View style={{ flex: 1, gap: 6 }}>
                  <T w="semibold" size={14}>Отдых {clock(restLeft)}</T>
                  <Bar value={restLeft / rest.total} colors={[C.cyan, '#3B82F6']} height={4} />
                  <T size={11} color={C.muted}>Следующий: {rest.next}</T>
                </View>
                <Pressable onPress={() => setRest({ ...rest, until: rest.until + 15000, total: rest.total + 15 })} style={st.plus15}><T w="semibold" size={12}>+15 с</T></Pressable>
                <Pressable onPress={() => setRest(null)} hitSlop={8}><Icon name="close" size={16} color={C.muted} /></Pressable>
              </Card>
            ) : null}

            <View style={st.exNav}>
              {session.exercises.map((e, i) => {
                const all = e.sets.length > 0 && e.sets.every((x) => x.done);
                return (
                  <Pressable key={e.exercise_id} onPress={() => setExIndex(i)} style={[st.exDot, i === current && { borderColor: C.magenta }, all && { backgroundColor: C.green + '22' }]}>
                    <T w="semibold" size={11} color={all ? C.green : i === current ? C.text : C.muted} numberOfLines={1}>{i + 1}. {e.name.split(' ')[0]}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : (
          <View style={{ padding: 24 }}><T color={C.muted}>Свободная тренировка: добавьте упражнения в бэкенде через POST /sessions/{'{id}'}/sets.</T></View>
        )}
      </ScrollView>

      <View style={[st.controls, { paddingBottom: insets.bottom + 14 }]}>
        <IconButton label="Предыдущее" size={52} onPress={() => setExIndex(Math.max(0, current - 1))}><Icon name="back" size={20} /></IconButton>
        <Pressable testID="pause" onPress={() => { tap(); setPaused((p) => (p.since ? { since: null, total: p.total + Date.now() - p.since } : { ...p, since: Date.now() })); }}>
          <LinearGradient colors={[C.magenta, C.violet]} style={st.pause}>
            <Icon name={paused.since ? 'play' : 'pause'} size={28} />
          </LinearGradient>
        </Pressable>
        <IconButton label="Завершить" testID="finish" size={52} color={C.green + '26'} onPress={finish}><Icon name="check" size={22} color={C.green} stroke={2.6} /></IconButton>
      </View>

      {menu ? (
        <Pressable style={st.overlay} onPress={() => setMenu(false)}>
          <Card style={{ margin: 18, gap: 10 }}>
            <T w="semibold" size={16}>Тренировка идёт {clock(elapsed)}</T>
            <T size={13} color={C.muted}>Свернуть можно стрелкой назад — таймер продолжит идти.</T>
            <GradientButton label="Завершить и сохранить" onPress={() => { setMenu(false); finish(); }} />
            <GhostButton label="Отменить без сохранения" onPress={discard} />
          </Card>
        </Pressable>
      ) : null}
    </View>
  );
}

function Stepper({ value, step, onChange, disabled, decimals, testID }: { value: number; step: number; onChange: (v: number) => void; disabled?: boolean; decimals?: boolean; testID?: string }) {
  const fmt = decimals ? num(value, Number.isInteger(value) ? 0 : 1) : String(value);
  return (
    <View style={st.stepper} testID={testID}>
      {!disabled ? <Pressable hitSlop={6} onPress={() => { tap(); onChange(Math.max(0, value - step)); }} style={st.stepBtn}><Icon name="minus" size={13} color={C.muted} /></Pressable> : <View style={st.stepGap} />}
      <T w="bold" size={16} color={disabled ? C.muted : C.text} style={{ minWidth: 38, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{fmt}</T>
      {!disabled ? <Pressable hitSlop={6} onPress={() => { tap(); onChange(value + step); }} style={st.stepBtn}><Icon name="plus" size={13} color={C.muted} /></Pressable> : <View style={st.stepGap} />}
    </View>
  );
}

function Summary({ report }: { report: FinishReport }) {
  const insets = useInsets();
  const s = report.summary;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 30, paddingHorizontal: 20, paddingBottom: 40, gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <LinearGradient colors={[C.magenta, C.violet]} style={st.trophy}><Icon name="trophy" size={34} /></LinearGradient>
        <T w="bold" size={26}>Тренировка завершена</T>
        <T size={14} color={C.muted}>{s.title}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[['clock', clock(report.session.duration_s), 'время'], ['flame', `${num(s.kcal)}`, 'ккал'], ['dumbbell', s.volume_kg !== null ? num(s.volume_kg) : '—', 'объём, кг']].map(([icon, v, l]) => (
          <Card key={l} style={{ flex: 1, alignItems: 'center', padding: 14 }}>
            <Icon name={icon} size={18} color={C.pink} />
            <T w="bold" size={20} style={{ marginTop: 8 }}>{v}</T>
            <T size={11} color={C.muted}>{l}</T>
          </Card>
        ))}
      </View>
      {report.new_records.length ? (
        <Card style={{ gap: 12, borderColor: C.green + '55' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="trophy" size={18} color={C.green} />
            <T w="semibold" size={15}>{report.new_records.length} {plural(report.new_records.length, 'новый рекорд', 'новых рекорда', 'новых рекордов')}</T>
          </View>
          {report.new_records.map((r) => (
            <View key={r.exercise_id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T size={14}>{r.name}</T>
              <T w="semibold" size={14}>{kg(r.weight)} <T size={12} color={C.green}>+{num(r.weight - r.previous, 1).replace(',0', '')}</T></T>
            </View>
          ))}
        </Card>
      ) : null}
      {report.unlocked.map((a) => (
        <Card key={a.key} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Icon name={a.icon} size={20} color={C.orange} />
          <T w="semibold" size={14}>Новое достижение: {a.title}</T>
        </Card>
      ))}
      <GradientButton testID="summary-done" label="Готово" onPress={() => router.replace('/(tabs)')} style={{ marginTop: 6 }} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  empty: { flex: 1, backgroundColor: C.bg, alignItems: 'center', gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: R.md, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  hrCard: { marginTop: 10, padding: 14, paddingBottom: 6, borderRadius: R.md, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  exHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 18 },
  hints: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  coachHint: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 26, borderRadius: R.pill, backgroundColor: 'rgba(0,229,153,0.1)' },
  thead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6 },
  setRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 8, paddingHorizontal: 4, height: 54, borderRadius: 14, borderWidth: 1, borderColor: 'transparent' },
  setActive: { borderColor: C.magenta + 'AA', backgroundColor: C.magenta + '12' },
  stepper: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  stepBtn: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)' },
  stepGap: { width: 26, height: 26 },
  check: { width: 34, height: 34, borderRadius: 11, borderWidth: 1.5, borderColor: C.faint, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  addSet: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 46, borderTopWidth: 1, borderTopColor: C.line, marginTop: 6 },
  rest: { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: C.cyan + '55', backgroundColor: '#12202A' },
  restIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.cyan + '1F', alignItems: 'center', justifyContent: 'center' },
  plus15: { paddingHorizontal: 10, height: 30, borderRadius: R.pill, backgroundColor: C.card2, justifyContent: 'center' },
  exNav: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  exDot: { paddingHorizontal: 10, height: 28, borderRadius: R.pill, justifyContent: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.card, maxWidth: 110 },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 34, paddingTop: 12,
    backgroundColor: 'rgba(11,11,16,0.94)', borderTopWidth: 1, borderTopColor: C.line },
  pause: { width: 70, height: 70, borderRadius: 35, alignItems: 'center', justifyContent: 'center' },
  overlay: { position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' } as any,
  trophy: { width: 76, height: 76, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
