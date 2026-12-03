/**
 * TypeScript port of backend/app/core/views.py — API responses built from one user's dataset.
 * Every function mirrors its Python namesake; engine.test.ts proves the outputs are identical.
 */
import {
  type ActivityRow,
  type SessionRow,
  type SetRow,
  achievements,
  activeDates,
  bestStreak,
  cmp,
  coachMessages,
  currentStreak,
  daysBetween,
  epley1rm,
  exerciseHistory,
  firstOfNextMonth,
  fiveKTime,
  fmtNum,
  paceLabel,
  pctChange,
  progression,
  r0,
  r1,
  sessionKcal,
  setVolume,
  shift,
  weekday,
  epochS,
} from './core';

export interface Goals {
  move_kcal: number;
  exercise_min: number;
  steps: number;
  water_ml: number;
  workouts_month: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}
export interface ExerciseRow { id: number; slug: string; name: string; muscle: string; equipment: string; cue: string }
export interface DayExercise { exercise_id: number; sets: number; reps: number; rest_s: number }
export interface ProgramDayRow { id: number; day_index: number; offset: number; title: string; kind: string; minutes: number; exercises: DayExercise[] }
export interface ProgramRow {
  id: number; slug: string; title: string; level: string; weeks: number; per_week: number; minutes: number;
  color: string; icon: string; description: string; position: number; days: ProgramDayRow[];
}
export interface Dataset {
  user: { id: number; name: string; email: string; tz: string; goals: Goals };
  exercises: ExerciseRow[];
  programs: ProgramRow[];
  enrollment: { program_id: number; started_on: string } | null;
  sessions: SessionRow[];
  activity: ActivityRow[];
  weights: { date: string; weight: number }[];
  nutrition: { date: string; protein_g: number; carbs_g: number; fat_g: number }[];
}

export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const KEY_LIFTS = ['bench-press', 'squat', 'deadlift'];

export class NotFound extends Error {}
export class Invalid extends Error {}

const maxOf = (xs: number[]) => xs.reduce((m, x) => Math.max(m, x), 0);

// ── lookups ──────────────────────────────────────────────────────────────────

function ex(data: Dataset, id: number): ExerciseRow {
  const e = data.exercises.find((x) => x.id === id);
  if (!e) throw new NotFound('exercise');
  return e;
}
function programById(data: Dataset, id: number): ProgramRow {
  const p = data.programs.find((x) => x.id === id);
  if (!p) throw new NotFound('program');
  return p;
}
function findDay(data: Dataset, dayId: number): [ProgramRow, ProgramDayRow] {
  for (const p of data.programs) for (const d of p.days) if (d.id === dayId) return [p, d];
  throw new NotFound('program day');
}
const done = (data: Dataset) => data.sessions.filter((s) => s.status === 'done');
function activity(data: Dataset, day: string): ActivityRow {
  return data.activity.find((a) => a.date === day) ?? { date: day, move_kcal: 0, exercise_min: 0, steps: 0, sleep_min: 0, water_ml: 0, resting_hr: null };
}
const monday = (day: string) => shift(day, -weekday(day));
function bodyWeight(data: Dataset, day: string): number {
  const past = data.weights.filter((w) => w.date <= day);
  return past.length ? past[past.length - 1].weight : 75.0;
}

// ── plan schedule ────────────────────────────────────────────────────────────

export function scheduled(data: Dataset, day: string): [ProgramRow, ProgramDayRow] | null {
  const en = data.enrollment;
  if (!en || day < en.started_on) return null;
  const program = programById(data, en.program_id);
  const elapsed = daysBetween(en.started_on, day);
  if (Math.floor(elapsed / 7) >= program.weeks) return null;
  for (const pd of program.days) if (pd.offset === elapsed % 7) return [program, pd];
  return null;
}

function sessionFor(data: Dataset, dayId: number, day: string): SessionRow | null {
  return data.sessions.find((s) => s.program_day_id === dayId && s.date === day) ?? null;
}

export interface PlanItem {
  day_id: number; title: string; kind: string; minutes: number; exercises_count: number; program_title: string;
  status: 'done' | 'today' | 'missed' | 'upcoming'; session_id: number | null; date?: string;
}

function planItem(data: Dataset, day: string, today: string): PlanItem | null {
  const hit = scheduled(data, day);
  if (!hit) return null;
  const [program, pd] = hit;
  const s = sessionFor(data, pd.id, day);
  const status = s && s.status === 'done' ? 'done' : day === today ? 'today' : day < today ? 'missed' : 'upcoming';
  return {
    day_id: pd.id, title: pd.title, kind: pd.kind, minutes: pd.minutes, exercises_count: pd.exercises.length,
    program_title: program.title, status, session_id: s ? s.id : null,
  };
}

// ── summaries ────────────────────────────────────────────────────────────────

export function sessionSummary(s: SessionRow) {
  return {
    id: s.id, title: s.title, kind: s.kind, date: s.date,
    start_time: s.started_at.slice(11, 16),
    duration_min: r0(s.duration_s / 60),
    kcal: s.kcal,
    distance_km: s.distance_m ? r1(s.distance_m / 1000) : null,
    volume_kg: s.kind === 'strength' ? r0(setVolume(s.sets)) : null,
  };
}

function rings(data: Dataset, a: ActivityRow) {
  const g = data.user.goals;
  return {
    move: { value: a.move_kcal, goal: g.move_kcal },
    exercise: { value: a.exercise_min, goal: g.exercise_min },
    steps: { value: a.steps, goal: g.steps },
  };
}

function monthGoal(data: Dataset, today: string) {
  const month = today.slice(0, 7);
  return {
    done: done(data).filter((s) => s.date.slice(0, 7) === month).length,
    goal: data.user.goals.workouts_month,
    days_left: daysBetween(today, firstOfNextMonth(today)) - 1,
  };
}

function streaks(data: Dataset, today: string) {
  const active = activeDates(done(data), data.activity, data.user.goals.exercise_min);
  return { days: currentStreak(active, today), best: bestStreak(active) };
}

// ── endpoints ────────────────────────────────────────────────────────────────

export function todayView(data: Dataset, today: string) {
  const a = activity(data, today);
  let plan: PlanItem | null = planItem(data, today, today);
  if (plan === null) {
    for (let i = 1; i < 8; i++) {
      const nxt = planItem(data, shift(today, i), today);
      if (nxt) {
        plan = { ...nxt, date: shift(today, i) };
        break;
      }
    }
  } else {
    plan = { ...plan, date: today };
  }
  const tips = coachView(data, today).messages;
  const tip = tips.find((m) => m.kind === 'progression') ?? (tips.length ? tips[0] : null);
  return {
    date: today,
    name: data.user.name.split(' ')[0],
    streak: streaks(data, today),
    rings: rings(data, a),
    vitals: { resting_hr: a.resting_hr, sleep_min: a.sleep_min, water_ml: a.water_ml, water_goal: data.user.goals.water_ml },
    plan,
    month_goal: monthGoal(data, today),
    coach_tip: tip ? tip.text : null,
  };
}

export function weekView(data: Dataset, today: string) {
  const mon = monday(today);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const day = shift(mon, i);
    days.push({ date: day, weekday: WEEKDAYS[i], active_kcal: day <= today ? activity(data, day).move_kcal : 0 });
  }
  const elapsed = weekday(today) + 1;
  let thisWeek = 0;
  let prevWeek = 0;
  for (let i = 0; i < elapsed; i++) {
    thisWeek += days[i].active_kcal;
    prevWeek += activity(data, shift(mon, i - 7)).move_kcal;
  }
  const recent = done(data)
    .sort((a, b) => cmp([b.date, b.started_at, b.id], [a.date, a.started_at, a.id]))
    .slice(0, 5);
  return { days, total_kcal: thisWeek, change_pct: pctChange(thisWeek, prevWeek), sessions: recent.map(sessionSummary) };
}

export function programsView(data: Dataset) {
  const en = data.enrollment;
  return [...data.programs]
    .sort((a, b) => cmp([a.position, a.id], [b.position, b.id]))
    .map((p) => ({
      slug: p.slug, title: p.title, level: p.level, weeks: p.weeks, per_week: p.per_week, minutes: p.minutes,
      color: p.color, icon: p.icon, description: p.description, enrolled: Boolean(en && en.program_id === p.id),
    }));
}

export function programView(data: Dataset, slug: string) {
  const p = programsView(data).find((x) => x.slug === slug);
  if (!p) throw new NotFound('program');
  const src = data.programs.find((x) => x.slug === slug)!;
  return {
    ...p,
    days: src.days.map((pd) => ({
      id: pd.id, day_index: pd.day_index, title: pd.title, kind: pd.kind, minutes: pd.minutes,
      exercises: pd.exercises.map((e) => ({
        exercise_id: e.exercise_id, name: ex(data, e.exercise_id).name, muscle: ex(data, e.exercise_id).muscle,
        sets: e.sets, reps: e.reps, rest_s: e.rest_s,
      })),
    })),
  };
}

export function planWeekView(data: Dataset, today: string) {
  const en = data.enrollment;
  if (!en) return null;
  const program = programById(data, en.program_id);
  const mon = monday(today);
  const days = [];
  for (let i = 0; i < 7; i++) days.push({ date: shift(mon, i), weekday: WEEKDAYS[i], workout: planItem(data, shift(mon, i), today) });
  const plannedIds = new Set(program.days.map((d) => d.id));
  const doneCount = done(data).filter((s) => s.program_day_id !== null && plannedIds.has(s.program_day_id) && s.date >= en.started_on).length;
  const total = program.weeks * program.per_week;
  const weekNo = Math.min(Math.floor(daysBetween(en.started_on, today) / 7) + 1, program.weeks);
  return {
    program: { slug: program.slug, title: program.title, weeks: program.weeks },
    week_no: Math.max(weekNo, 1),
    progress_pct: total ? Math.min(r0((doneCount / total) * 100), 100) : 0,
    days,
  };
}

export interface SessionExercise {
  exercise_id: number; name: string; muscle: string; cue: string; rest_s: number; target_reps: number;
  previous: string | null;
  suggestion: ReturnType<typeof progression>;
  sets: { id: number; position: number; weight: number; reps: number; target_reps: number; done: boolean }[];
}

function historyLabel(sets: SetRow[]): string {
  const ok = sets.filter((x) => x.done);
  if (!ok.length) return '';
  const top = maxOf(ok.map((x) => x.weight));
  const reps = ok.filter((x) => x.weight === top).map((x) => x.reps);
  return `${ok.length}×${maxOf(reps)} · ${fmtNum(top)} кг`;
}

export function sessionView(data: Dataset, s: SessionRow) {
  const past = done(data).filter((x) => x.id !== s.id && cmp([x.date, x.id], [s.date, s.id]) < 0);
  const groups: SessionExercise[] = [];
  const byEx = new Map<number, SessionExercise>();
  for (const st of [...s.sets].sort((a, b) => a.position - b.position)) {
    let g = byEx.get(st.exercise_id);
    if (!g) {
      const e = ex(data, st.exercise_id);
      const hist = exerciseHistory(past, e.id);
      const sug = progression(hist, st.target_reps, e.muscle);
      g = {
        exercise_id: e.id, name: e.name, muscle: e.muscle, cue: e.cue, rest_s: st.rest_s, target_reps: st.target_reps,
        previous: hist.length ? historyLabel(hist[0]) : null, suggestion: sug, sets: [],
      };
      byEx.set(st.exercise_id, g);
      groups.push(g);
    }
    g.sets.push({ id: st.id, position: st.position, weight: st.weight, reps: st.reps, target_reps: st.target_reps, done: st.done });
  }
  return {
    id: s.id, title: s.title, kind: s.kind, status: s.status, date: s.date, started_at: s.started_at,
    duration_s: s.duration_s, kcal: s.kcal, avg_hr: s.avg_hr, max_hr: s.max_hr,
    distance_km: s.distance_m ? r1(s.distance_m / 1000) : null,
    volume_kg: r0(setVolume(s.sets)),
    done_sets: s.sets.filter((x) => x.done).length, total_sets: s.sets.length,
    exercises: groups,
  };
}

export type SessionBlueprint = Omit<SessionRow, 'id' | 'sets'> & { sets: Omit<SetRow, 'id'>[] };

export function newSession(data: Dataset, dayId: number | null, today: string, now: string): SessionBlueprint {
  if (dayId === null) {
    return { program_day_id: null, title: 'Свободная тренировка', kind: 'strength', date: today, started_at: now, status: 'active',
      duration_s: 0, distance_m: null, kcal: 0, avg_hr: null, max_hr: null, sets: [] };
  }
  const [, pd] = findDay(data, dayId);
  const sets: Omit<SetRow, 'id'>[] = [];
  let pos = 0;
  for (const item of pd.exercises) {
    const e = ex(data, item.exercise_id);
    const sug = progression(exerciseHistory(done(data), e.id), item.reps, e.muscle);
    const weight = sug ? sug.to : 0.0;
    for (let k = 0; k < item.sets; k++) {
      pos += 1;
      sets.push({ exercise_id: e.id, position: pos, weight, reps: item.reps, target_reps: item.reps, rest_s: item.rest_s, done: false });
    }
  }
  return { program_day_id: pd.id, title: pd.title, kind: pd.kind, date: today, started_at: now, status: 'active',
    duration_s: 0, distance_m: null, kcal: 0, avg_hr: null, max_hr: null, sets };
}

export function validateSetPatch(patch: { weight?: number | null; reps?: number | null; done?: boolean | null }) {
  const out: Partial<SetRow> = {};
  if (patch.weight !== undefined && patch.weight !== null) {
    const w = Number(patch.weight);
    if (!(w >= 0 && w <= 1000)) throw new Invalid('weight must be between 0 and 1000 kg');
    out.weight = r1(w);
  }
  if (patch.reps !== undefined && patch.reps !== null) {
    const r = Math.trunc(Number(patch.reps));
    if (!(r >= 0 && r <= 200)) throw new Invalid('reps must be between 0 and 200');
    out.reps = r;
  }
  if (patch.done !== undefined && patch.done !== null) out.done = Boolean(patch.done);
  return out;
}

export function finishFields(data: Dataset, s: SessionRow, durationS: number | null, avgHr: number | null, maxHr: number | null,
  distanceM: number | null, nowS: number) {
  const dur = durationS !== null ? durationS : Math.max(nowS - epochS(s.started_at), 0);
  if (dur < 0 || dur > 6 * 3600) throw new Invalid('duration must be between 0 and 6 hours');
  const dist = distanceM !== null ? distanceM : s.distance_m;
  return { status: 'done' as const, duration_s: dur, distance_m: dist, avg_hr: avgHr, max_hr: maxHr,
    kcal: sessionKcal(s.kind, dur, bodyWeight(data, s.date), dist) };
}

export function finishReport(before: Dataset, after: Dataset, sessionId: number, today: string) {
  const s = after.sessions.find((x) => x.id === sessionId)!;
  const prev = done(before).filter((x) => x.id !== sessionId);
  const records = [];
  const seen: number[] = [];
  for (const st of [...s.sets].sort((a, b) => a.position - b.position)) {
    if (seen.includes(st.exercise_id)) continue;
    seen.push(st.exercise_id);
    const newBest = maxOf(s.sets.filter((x) => x.exercise_id === st.exercise_id && x.done).map((x) => x.weight));
    const oldBest = maxOf(prev.flatMap((p) => p.sets.filter((x) => x.exercise_id === st.exercise_id && x.done).map((x) => x.weight)));
    if (newBest > 0 && oldBest > 0 && newBest > oldBest) {
      records.push({ exercise_id: st.exercise_id, name: ex(after, st.exercise_id).name, weight: newBest, previous: oldBest });
    }
  }
  const was = new Set(progressView(before, today, 'month').achievements.filter((a) => a.earned).map((a) => a.key));
  const unlocked = progressView(after, today, 'month').achievements.filter((a) => a.earned && !was.has(a.key));
  return { session: sessionView(after, s), summary: sessionSummary(s), new_records: records, unlocked };
}

const bestWeight = (sessions: SessionRow[], id: number) =>
  maxOf(sessions.flatMap((s) => s.sets.filter((x) => x.exercise_id === id && x.done).map((x) => x.weight)));

function best5k(sessions: SessionRow[]): number | null {
  const times = sessions
    .filter((s) => s.kind === 'run')
    .map((s) => fiveKTime(s.distance_m || 0, s.duration_s))
    .filter((t): t is number => Boolean(t));
  return times.length ? Math.min(...times) : null;
}

export function progressView(data: Dataset, today: string, rng: string) {
  if (!['week', 'month', 'year'].includes(rng)) throw new Invalid('range must be week, month or year');
  const ok = done(data);
  const buckets: [string, string, string][] = [];
  let start: string;
  if (rng === 'week') {
    const mon = monday(today);
    for (let i = 0; i < 7; i++) buckets.push([WEEKDAYS[i], shift(mon, i), shift(mon, i)]);
    start = mon;
  } else if (rng === 'month') {
    const first = today.slice(0, 8) + '01';
    start = first;
    const last = shift(firstOfNextMonth(today), -1);
    let wk = monday(first);
    while (wk.slice(0, 7) <= today.slice(0, 7)) {
      const lo = wk > first ? wk : first;
      const hi = shift(wk, 6) < last ? shift(wk, 6) : last;
      const dLo = +lo.slice(8, 10);
      const dHi = +hi.slice(8, 10);
      buckets.push([lo === hi ? String(dLo) : `${dLo}–${dHi}`, lo, hi]);
      wk = shift(wk, 7);
    }
  } else {
    let y = +today.slice(0, 4);
    let m = +today.slice(5, 7);
    const months: [number, number][] = [];
    for (let i = 0; i < 12; i++) {
      months.push([y, m]);
      if (m === 1) { y -= 1; m = 12; } else m -= 1;
    }
    for (const [yy, mm] of months.reverse()) {
      const lo = `${yy}-${String(mm).padStart(2, '0')}-01`;
      buckets.push([MONTHS[mm - 1], lo, shift(firstOfNextMonth(lo), -1)]);
    }
    start = buckets[0][1];
  }

  const series = buckets.map(([label, lo, hi]) => {
    let vol = 0;
    for (const s of ok) if (lo <= s.date && s.date <= hi && s.date <= today) vol += setVolume(s.sets);
    return { label, value: r0(vol) };
  });

  const span = { week: 7, month: 30, year: 365 }[rng as 'week'];
  const wstart = shift(today, -span + 1);
  const wseries = data.weights.filter((w) => wstart <= w.date && w.date <= today).map((w) => ({ date: w.date, value: w.weight }));
  const current = data.weights.length ? data.weights[data.weights.length - 1].weight : null;
  const change = wseries.length > 1 ? r1(wseries[wseries.length - 1].value - wseries[0].value) : 0;

  const before = ok.filter((s) => s.date < start);
  const records: { name: string; value: string; delta: string | null }[] = [];
  for (const slug of KEY_LIFTS) {
    const e = data.exercises.find((x) => x.slug === slug);
    if (!e) continue;
    const best = bestWeight(ok, e.id);
    if (!best) continue;
    const old = bestWeight(before, e.id);
    const delta = old ? best - old : 0;
    records.push({ name: e.name, value: `${fmtNum(best)} кг`, delta: delta > 0 ? `+${fmtNum(delta)}` : null });
  }
  const b5 = best5k(ok);
  if (b5) {
    const old5 = best5k(before);
    records.push({ name: 'Бег 5 км', value: paceLabel(b5), delta: old5 && old5 - b5 >= 1 ? `−${paceLabel(old5 - b5)}` : null });
  }

  const calMonth = today.slice(0, 7);
  const counts = new Map<string, number>();
  for (const s of ok) if (s.date.slice(0, 7) === calMonth) counts.set(s.date, (counts.get(s.date) ?? 0) + 1);

  const e1rmSum = (lo: string, hi: string) => {
    let total = 0;
    for (const slug of KEY_LIFTS) {
      const e = data.exercises.find((x) => x.slug === slug);
      if (!e) continue;
      let m = 0;
      for (const s of ok) {
        if (!(lo <= s.date && s.date <= hi)) continue;
        for (const x of s.sets) if (x.exercise_id === e.id && x.done) m = Math.max(m, epley1rm(x.weight, x.reps));
      }
      total += m;
    }
    return total;
  };
  const recent = e1rmSum(shift(today, -55), today);
  const earlier = e1rmSum(shift(today, -111), shift(today, -56));

  return {
    range: rng,
    volume: { total: series.reduce((t, x) => t + x.value, 0), series },
    weight: { current, change, series: wseries },
    records,
    calendar: {
      month: calMonth,
      first_weekday: weekday(calMonth + '-01'),
      days: [...counts.keys()].sort().map((k) => ({ date: k, count: counts.get(k)! })),
    },
    achievements: achievements(ok, streaks(data, today).best, data.weights),
    strength_change_pct: pctChange(recent, earlier),
    workouts: ok.filter((s) => start <= s.date && s.date <= today).length,
  };
}

export function coachView(data: Dataset, today: string) {
  let plan: ProgramDayRow | null = null;
  for (let i = 0; i < 8; i++) {
    const hit = scheduled(data, shift(today, i));
    if (hit && hit[1].kind === 'strength') {
      const s = sessionFor(data, hit[1].id, shift(today, i));
      if (!(s && s.status === 'done')) {
        plan = hit[1];
        break;
      }
    }
  }
  const planExercises = plan
    ? plan.exercises.map((item) => {
        const e = ex(data, item.exercise_id);
        return { exercise_id: e.id, name: e.name, muscle: e.muscle, reps: item.reps };
      })
    : [];
  const mon = monday(today);
  const weekItems: PlanItem[] = [];
  for (let i = 0; i < 7; i++) {
    const it = planItem(data, shift(mon, i), today);
    if (it) weekItems.push(it);
  }
  const sleep = [0, 1, 2].map((i) => activity(data, shift(today, -i)).sleep_min);
  const w30 = data.weights.filter((w) => shift(today, -30) <= w.date && w.date <= today);
  return {
    coach: { name: 'Тренер Forma', subtitle: 'рекомендации по вашим данным' },
    messages: coachMessages({
      planExercises,
      sessions: done(data),
      week: { done: weekItems.filter((x) => x.status === 'done').length, planned: weekItems.length },
      month: monthGoal(data, today),
      sleepLast3: sleep,
      weightChange30d: w30.length > 1 ? r1(w30[w30.length - 1].weight - w30[0].weight) : null,
    }),
  };
}

export function nutritionView(data: Dataset, today: string) {
  const n = data.nutrition.find((x) => x.date === today) ?? { protein_g: 0, carbs_g: 0, fat_g: 0 };
  const g = data.user.goals;
  return {
    date: today,
    protein: { value: n.protein_g, goal: g.protein_g },
    carbs: { value: n.carbs_g, goal: g.carbs_g },
    fat: { value: n.fat_g, goal: g.fat_g },
    kcal: n.protein_g * 4 + n.carbs_g * 4 + n.fat_g * 9,
  };
}

export function exercisesView(data: Pick<Dataset, 'exercises'>, q: string | null, muscle: string | null) {
  const ql = (q || '').trim().toLowerCase();
  return [...data.exercises]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .filter((e) => (!ql || e.name.toLowerCase().includes(ql)) && (!muscle || e.muscle === muscle))
    .map((e) => ({ id: e.id, slug: e.slug, name: e.name, muscle: e.muscle, equipment: e.equipment }));
}

export function meView(data: Dataset) {
  const u = data.user;
  return { id: u.id, name: u.name, email: u.email, tz: u.tz, goals: { ...u.goals } };
}
