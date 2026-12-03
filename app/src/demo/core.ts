/**
 * TypeScript port of backend/app/core/metrics.py and insights.py.
 *
 * Kept line-for-line with the Python originals so the offline demo answers exactly like
 * the FastAPI backend — engine.test.ts replays the backend's golden transcript against it.
 * Rounding is half-up everywhere (Python's round() is never used on the backend side).
 */

// ── metrics ──────────────────────────────────────────────────────────────────

export function roundHalfUp(x: number, digits = 0): number {
  const m = 10 ** digits;
  return Math.floor(x * m + 0.5) / m;
}
export const r0 = (x: number) => roundHalfUp(x, 0);
export const r1 = (x: number) => roundHalfUp(x, 1);

export function epley1rm(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export interface SetRow {
  id: number;
  exercise_id: number;
  position: number;
  weight: number;
  reps: number;
  target_reps: number;
  rest_s: number;
  done: boolean;
}

export function setVolume(sets: Pick<SetRow, 'weight' | 'reps' | 'done'>[]): number {
  let total = 0;
  for (const s of sets) if (s.done) total += (s.weight || 0) * (s.reps || 0);
  return total;
}

const MET: Record<string, number> = { strength: 5.0, hiit: 8.0, mobility: 2.8, cycling: 7.0 };

export function runningMet(speedKmh: number): number {
  return speedKmh > 0 ? Math.max(6.0, speedKmh - 1.4) : 6.0;
}

/** kcal = MET × body mass (kg) × hours — also used for the live estimate during a workout. */
export function sessionKcal(kind: string, durationS: number, bodyKg: number, distanceM: number | null = null): number {
  const hours = Math.max(durationS, 0) / 3600;
  let met: number;
  if (kind === 'run') {
    const speed = hours > 0 ? (distanceM || 0) / 1000 / hours : 0;
    met = runningMet(speed);
  } else {
    met = MET[kind] ?? 4.0;
  }
  return r0(met * bodyKg * hours);
}

export function paceLabel(seconds: number): string {
  const s = r0(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fiveKTime(distanceM: number, durationS: number): number | null {
  if (!distanceM || distanceM < 5000 || !durationS) return null;
  return (durationS * 5000) / distanceM;
}

export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return current >= previous ? r0(((current - previous) / previous) * 100) : -r0(((previous - current) / previous) * 100);
}

// ── dates (ISO 'YYYY-MM-DD', calendar arithmetic in UTC to avoid DST surprises) ──

const DAY_MS = 86_400_000;
const ORDINAL_1970 = 719_163; // Python: date(1970, 1, 1).toordinal()

export function parseDate(s: string): Date {
  const d = new Date(Date.UTC(2000, +s.slice(5, 7) - 1, +s.slice(8, 10)));
  d.setUTCFullYear(+s.slice(0, 4)); // Date.UTC maps years 0–99 to 1900–1999
  return d;
}
export function iso(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}
export function shift(s: string, days: number): string {
  return iso(new Date(parseDate(s).getTime() + days * DAY_MS));
}
/** Monday = 0 … Sunday = 6 (Python's date.weekday()). */
export function weekday(s: string): number {
  return (parseDate(s).getUTCDay() + 6) % 7;
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / DAY_MS);
}
export function ordinal(s: string): number {
  return Math.round(parseDate(s).getTime() / DAY_MS) + ORDINAL_1970;
}
/** Seconds on the scale the backend uses for "now" (ordinal days × 86400 + time of day). */
export function epochS(localIso: string): number {
  const [h, m, sec] = localIso.slice(11, 19).split(':').map(Number);
  return ordinal(localIso.slice(0, 10)) * 86400 + h * 3600 + m * 60 + sec;
}
export function firstOfNextMonth(s: string): string {
  const y = +s.slice(0, 4);
  const m = +s.slice(5, 7);
  return `${String(y + (m === 12 ? 1 : 0)).padStart(4, '0')}-${String((m % 12) + 1).padStart(2, '0')}-01`;
}

/** Python-style tuple comparison for sort keys. */
export function cmp(a: (string | number)[], b: (string | number)[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
  }
  return a.length - b.length;
}

// ── insights ─────────────────────────────────────────────────────────────────

export function fmtNum(x: number): string {
  const v = r1(x);
  return (Number.isInteger(v) ? String(v) : String(v)).replace('.', ',');
}

export function plural(n: number, one: string, few: string, many: string): string {
  let k = Math.abs(n) % 100;
  if (k >= 11 && k <= 14) return many;
  k %= 10;
  return k === 1 ? one : k >= 2 && k <= 4 ? few : many;
}

export interface SessionRow {
  id: number;
  program_day_id: number | null;
  title: string;
  kind: string;
  date: string;
  started_at: string;
  status: 'active' | 'done';
  duration_s: number;
  distance_m: number | null;
  kcal: number;
  avg_hr: number | null;
  max_hr: number | null;
  sets: SetRow[];
}

export interface ActivityRow {
  date: string;
  move_kcal: number;
  exercise_min: number;
  steps: number;
  sleep_min: number;
  water_ml: number;
  resting_hr: number | null;
}

export function activeDates(sessions: SessionRow[], activity: ActivityRow[], exerciseGoal: number): Set<string> {
  const days = new Set(sessions.map((s) => s.date));
  for (const a of activity) if ((a.exercise_min || 0) >= exerciseGoal) days.add(a.date);
  return days;
}

export function currentStreak(active: Set<string>, today: string): number {
  let cur = active.has(today) ? today : shift(today, -1);
  let n = 0;
  while (active.has(cur)) {
    n += 1;
    cur = shift(cur, -1);
  }
  return n;
}

export function bestStreak(active: Set<string>): number {
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of [...active].sort()) {
    run = prev !== null && shift(prev, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return best;
}

const ACHIEVEMENTS: [string, string, string, number][] = [
  ['streak_12', '12 дней', 'flame', 12],
  ['run_100', '100 км', 'pulse', 100],
  ['workouts_50', '50 трен.', 'dumbbell', 50],
  ['hiit_pro', 'HIIT-про', 'bolt', 10],
  ['weight_5', '−5 кг', 'trend', 5],
  ['marathon', 'Марафон', 'heart', 42.2],
];

export interface Achievement {
  key: string;
  title: string;
  icon: string;
  earned: boolean;
  progress: number;
  target: number;
}

export function achievements(sessions: SessionRow[], best: number, weights: { date: string; weight: number }[]): Achievement[] {
  const runs = sessions.filter((s) => s.kind === 'run');
  let runKm = 0;
  for (const s of runs) runKm += s.distance_m || 0;
  runKm /= 1000;
  const longestKm = runs.reduce((m, s) => Math.max(m, (s.distance_m || 0) / 1000), 0);
  const lost = weights.length > 1 ? weights[0].weight - weights[weights.length - 1].weight : 0;
  const values: Record<string, number> = {
    streak_12: best,
    run_100: runKm,
    workouts_50: sessions.length,
    hiit_pro: sessions.filter((s) => s.kind === 'hiit').length,
    weight_5: Math.max(lost, 0),
    marathon: longestKm,
  };
  return ACHIEVEMENTS.map(([key, title, icon, target]) => {
    const v = values[key];
    return { key, title, icon, earned: v >= target, progress: r1(Math.min(v, target)), target };
  });
}

const LOWER_BODY = new Set(['legs', 'glutes', 'back_lower']);

export const weightStep = (muscle: string) => (LOWER_BODY.has(muscle) ? 5.0 : 2.5);
export const roundPlate = (w: number) => r0(w / 2.5) * 2.5;

export function exerciseHistory(sessions: SessionRow[], exerciseId: number): SetRow[][] {
  const out: SetRow[][] = [];
  const ordered = [...sessions].sort((a, b) => cmp([b.date, b.id], [a.date, a.id]));
  for (const s of ordered) {
    const sets = s.sets.filter((x) => x.exercise_id === exerciseId);
    if (sets.length) out.push(sets);
  }
  return out;
}

const topWeight = (sets: SetRow[]) => sets.reduce((m, x) => Math.max(m, x.weight || 0), 0);
const isHit = (sets: SetRow[], target: number) => sets.length > 0 && sets.every((x) => x.done && (x.reps || 0) >= target);

export interface Progression {
  action: 'increase' | 'deload' | 'keep';
  from: number;
  to: number;
}

export function progression(history: SetRow[][], targetReps: number, muscle: string): Progression | null {
  if (!history.length) return null;
  const last = topWeight(history[0]);
  if (last <= 0) return null;
  const recent = history.slice(0, 2);
  if (recent.length === 2 && recent.every((s) => isHit(s, targetReps)) && topWeight(recent[1]) === last) {
    return { action: 'increase', from: last, to: last + weightStep(muscle) };
  }
  if (recent.length === 2 && !recent.some((s) => isHit(s, targetReps))) {
    return { action: 'deload', from: last, to: Math.max(roundPlate(last * 0.9), 2.5) };
  }
  return { action: 'keep', from: last, to: last };
}

export interface CoachMessage {
  kind: string;
  text: string;
  exercise_id?: number;
  to?: number;
}

export function coachMessages(args: {
  planExercises: { exercise_id: number; name: string; muscle: string; reps: number }[];
  sessions: SessionRow[];
  week: { done: number; planned: number };
  month: { done: number; goal: number; days_left: number };
  sleepLast3: number[];
  weightChange30d: number | null;
}): CoachMessage[] {
  const { planExercises, sessions, week, month, sleepLast3, weightChange30d } = args;
  const msgs: CoachMessage[] = [];
  if (week.planned && week.done >= week.planned) {
    msgs.push({ kind: 'week', text: `Отличная неделя: ${week.done} из ${week.planned} тренировок выполнено.` });
  } else if (week.planned) {
    const left = week.planned - week.done;
    msgs.push({ kind: 'week', text: `На этой неделе осталось ${left} ${plural(left, 'тренировка', 'тренировки', 'тренировок')} из ${week.planned}.` });
  }

  let shown = 0;
  for (const ex of planExercises) {
    if (shown === 2) break;
    const p = progression(exerciseHistory(sessions, ex.exercise_id), ex.reps, ex.muscle);
    if (!p || p.action === 'keep') continue;
    shown += 1;
    const text =
      p.action === 'increase'
        ? `${ex.name}: две тренировки подряд все подходы на ${ex.reps} повторений — добавь ${fmtNum(p.to - p.from)} кг, до ${fmtNum(p.to)} кг.`
        : `${ex.name}: два раза подряд не добрал повторения — снизь вес до ${fmtNum(p.to)} кг и восстанови технику.`;
    msgs.push({ kind: 'progression', text, exercise_id: ex.exercise_id, to: p.to });
  }

  if (sleepLast3.length === 3 && sleepLast3.every((m) => m < 420)) {
    const avg = r0((sleepLast3[0] + sleepLast3[1] + sleepLast3[2]) / 3);
    msgs.push({
      kind: 'recovery',
      text: `Сон три ночи подряд меньше 7 часов (в среднем ${Math.floor(avg / 60)} ч ${String(avg % 60).padStart(2, '0')} мин). Сегодня лучше снизить интенсивность и добавить растяжку.`,
    });
  }

  const left = month.goal - month.done;
  if (left > 0) {
    const perWeek = r1((left / Math.max(month.days_left, 1)) * 7);
    msgs.push({ kind: 'goal', text: `До цели месяца ${left} ${plural(left, 'тренировка', 'тренировки', 'тренировок')} — это примерно ${fmtNum(perWeek)} в неделю.` });
  } else if (month.goal) {
    msgs.push({ kind: 'goal', text: `Цель месяца выполнена: ${month.done} тренировок. Можно поднять планку в профиле.` });
  }

  if (weightChange30d !== null && weightChange30d <= -0.5) {
    msgs.push({ kind: 'body', text: `Минус ${fmtNum(-weightChange30d)} кг за 30 дней — хороший темп. Держи белок не ниже 1,6 г на кг веса.` });
  }
  return msgs;
}
