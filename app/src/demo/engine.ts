/**
 * Offline demo engine: answers the app's API calls in-process, exactly like the FastAPI
 * backend would (same routes, payloads, status codes and error bodies).
 *
 * The data is a snapshot of the backend's demo account (snapshot.json, exported by
 * `python -m app.tools.export`). On load every date is shifted so the snapshot's "today"
 * becomes the real today; changes are kept in localStorage on the web.
 */
import { type SessionRow, epochS, shift, daysBetween } from './core';
import * as V from './views';
import type { Dataset } from './views';

export interface Snapshot extends Dataset {
  anchor: string;
  now: string;
}

export interface Clock {
  today(): string;
  now(): string; // user-local 'YYYY-MM-DDTHH:MM:SS'
}

export interface Reply {
  status: number;
  body: unknown;
}

export const DEMO_EMAIL = 'demo@forma.app';
export const DEMO_PASSWORD = 'forma-demo';
const DEMO_TOKEN = 'demo-token';
const STORAGE_KEY = 'forma-demo-v1';

export const systemClock: Clock = {
  today: () => systemClock.now().slice(0, 10),
  now: () => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  },
};

/** Move every date (and workout start time) of a dataset by `days`. */
export function shiftDataset(data: Dataset, days: number): Dataset {
  if (!days) return data;
  const sd = (s: string) => shift(s, days);
  return {
    ...data,
    enrollment: data.enrollment ? { ...data.enrollment, started_on: sd(data.enrollment.started_on) } : null,
    sessions: data.sessions.map((s) => ({ ...s, date: sd(s.date), started_at: sd(s.started_at.slice(0, 10)) + s.started_at.slice(10) })),
    activity: data.activity.map((a) => ({ ...a, date: sd(a.date) })),
    weights: data.weights.map((w) => ({ ...w, date: sd(w.date) })),
    nutrition: data.nutrition.map((n) => ({ ...n, date: sd(n.date) })),
  };
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

class HttpError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === 'string' ? detail : 'error');
  }
}
const notFound = (what: string) => new HttpError(404, `${what} not found`);

function webStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export class DemoEngine {
  data: Dataset;
  private savedOn: string;

  constructor(private snapshot: Snapshot, private clock: Clock = systemClock, private storage: Storage | null = webStorage()) {
    const today = clock.today();
    this.data = this.restore(today) ?? shiftDataset(clone(snapshot), daysBetween(snapshot.anchor, today));
    this.savedOn = today;
  }

  /** Back to the pristine snapshot (Profile → "Сбросить демо-данные"). */
  reset(): void {
    const today = this.clock.today();
    this.data = shiftDataset(clone(this.snapshot), daysBetween(this.snapshot.anchor, today));
    this.savedOn = today;
    this.persist();
  }

  private restore(today: string): Dataset | null {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw) as { savedOn: string; anchor: string; data: Dataset };
      if (saved.anchor !== this.snapshot.anchor) return null; // a newer snapshot shipped
      return shiftDataset(saved.data, daysBetween(saved.savedOn, today)); // keep the demo "alive" day after day
    } catch {
      return null;
    }
  }

  private persist(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify({ savedOn: this.savedOn, anchor: this.snapshot.anchor, data: this.data }));
    } catch {
      /* storage full or unavailable — the demo still works in memory */
    }
  }

  private session(id: number): SessionRow {
    const s = this.data.sessions.find((x) => x.id === id);
    if (!s) throw notFound('session');
    return s;
  }

  private viewSession(s: SessionRow) {
    return V.sessionView(this.data, s);
  }

  private nextId(rows: { id: number }[]): number {
    return rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  }

  /** Handle one API call. `path` includes the /api/v1 prefix and an optional query string. */
  handle(method: string, path: string, body?: any, token?: string | null): Reply {
    try {
      const out = this.route(method.toUpperCase(), path, body ?? {}, token);
      if (method.toUpperCase() !== 'GET') this.persist();
      return out;
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, body: { detail: e.detail } };
      if (e instanceof V.NotFound) return { status: 404, body: { detail: `${e.message} not found` } };
      if (e instanceof V.Invalid) return { status: 422, body: { detail: e.message } };
      throw e;
    }
  }

  private route(method: string, fullPath: string, body: any, token?: string | null): Reply {
    const [rawPath, query = ''] = fullPath.split('?');
    const path = rawPath.replace(/^\/api\/v1/, '');
    const qs = new URLSearchParams(query);
    const ok = (b: unknown, status = 200): Reply => ({ status, body: b });
    const today = this.clock.today();
    const data = this.data;

    if (method === 'POST' && path === '/auth/login') {
      if (String(body.email || '').toLowerCase() !== DEMO_EMAIL || body.password !== DEMO_PASSWORD) {
        throw new HttpError(401, 'wrong email or password');
      }
      return ok({ token: DEMO_TOKEN, user: V.meView(data) });
    }
    if (method === 'POST' && path === '/auth/register') {
      throw new HttpError(403, 'registration is disabled in the offline demo');
    }
    if (token !== undefined && token !== DEMO_TOKEN) throw new HttpError(401, 'Not authenticated');

    let m: RegExpMatchArray | null;
    switch (`${method} ${path}`) {
      case 'GET /me':
        return ok(V.meView(data));
      case 'PATCH /me': {
        if (body.name !== undefined && body.name !== null) data.user.name = String(body.name).trim();
        if (body.tz !== undefined && body.tz !== null) {
          try {
            new Intl.DateTimeFormat('en', { timeZone: body.tz });
          } catch {
            throw new HttpError(422, 'unknown time zone');
          }
          data.user.tz = body.tz;
        }
        for (const [k, v] of Object.entries(body.goals ?? {})) if (v !== null && k in data.user.goals) (data.user.goals as any)[k] = v;
        return ok(V.meView(data));
      }
      case 'GET /today':
        return ok(V.todayView(data, today));
      case 'GET /week':
        return ok(V.weekView(data, today));
      case 'POST /activity/water': {
        let a = data.activity.find((x) => x.date === today);
        if (!a) {
          a = { date: today, move_kcal: 0, exercise_min: 0, steps: 0, sleep_min: 0, water_ml: 0, resting_hr: null };
          data.activity.push(a);
          data.activity.sort((x, y) => (x.date < y.date ? -1 : 1));
        }
        a.water_ml = Math.max(0, (a.water_ml || 0) + Number(body.ml || 0));
        return ok(V.todayView(data, today).vitals);
      }
      case 'GET /programs':
        return ok(V.programsView(data));
      case 'GET /plan/week':
        return ok(V.planWeekView(data, today));
      case 'GET /exercises':
        return ok(V.exercisesView(data, qs.get('q'), qs.get('muscle')));
      case 'GET /sessions': {
        const limit = Number(qs.get('limit') ?? 20);
        const offset = Number(qs.get('offset') ?? 0);
        const rows = data.sessions
          .filter((s) => s.status === 'done')
          .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.started_at !== b.started_at ? (a.started_at < b.started_at ? 1 : -1) : b.id - a.id));
        return ok({ total: rows.length, items: rows.slice(offset, offset + limit).map(V.sessionSummary) });
      }
      case 'GET /sessions/active': {
        const s = data.sessions.find((x) => x.status === 'active');
        return ok(s ? this.viewSession(s) : null);
      }
      case 'POST /sessions': {
        const active = data.sessions.find((x) => x.status === 'active');
        if (active) throw new HttpError(409, { message: 'another workout is in progress', session_id: active.id });
        const bp = V.newSession(data, body.day_id ?? null, today, this.clock.now());
        let setId = data.sessions.flatMap((s) => s.sets).reduce((mx, x) => Math.max(mx, x.id), 0);
        const s: SessionRow = { ...bp, id: this.nextId(data.sessions), sets: bp.sets.map((x) => ({ ...x, id: ++setId })) };
        data.sessions.push(s);
        return ok(this.viewSession(s), 201);
      }
      case 'GET /progress':
        return ok(V.progressView(data, today, qs.get('range') ?? 'month'));
      case 'GET /coach':
        return ok(V.coachView(data, today));
      case 'POST /body/weight': {
        const day = body.date || today;
        if (day > today) throw new HttpError(422, 'date is in the future');
        const w = data.weights.find((x) => x.date === day);
        const value = Math.floor(Number(body.weight) * 10 + 0.5) / 10;
        if (w) w.weight = value;
        else {
          data.weights.push({ date: day, weight: value });
          data.weights.sort((a, b) => (a.date < b.date ? -1 : 1));
        }
        return ok(V.progressView(data, today, 'month').weight);
      }
      case 'GET /nutrition/today':
        return ok(V.nutritionView(data, today));
      case 'POST /nutrition/today': {
        let n = data.nutrition.find((x) => x.date === today);
        if (!n) {
          n = { date: today, protein_g: 0, carbs_g: 0, fat_g: 0 };
          data.nutrition.push(n);
          data.nutrition.sort((a, b) => (a.date < b.date ? -1 : 1));
        }
        n.protein_g += Number(body.protein_g || 0);
        n.carbs_g += Number(body.carbs_g || 0);
        n.fat_g += Number(body.fat_g || 0);
        return ok(V.nutritionView(data, today));
      }
    }

    if (method === 'GET' && (m = path.match(/^\/programs\/([\w-]+)$/))) return ok(V.programView(data, m[1]));

    if (method === 'POST' && (m = path.match(/^\/programs\/([\w-]+)\/enroll$/))) {
      const p = data.programs.find((x) => x.slug === m![1]);
      if (!p) throw notFound('program');
      if (!data.enrollment) data.enrollment = { program_id: p.id, started_on: today };
      else if (data.enrollment.program_id !== p.id) data.enrollment = { program_id: p.id, started_on: today };
      return ok(V.planWeekView(data, today));
    }

    if ((m = path.match(/^\/sessions\/(\d+)$/))) {
      const s = this.session(Number(m[1]));
      if (method === 'GET') return ok(this.viewSession(s));
      if (method === 'DELETE') {
        if (s.status !== 'active') throw new HttpError(409, 'only a workout in progress can be discarded');
        data.sessions = data.sessions.filter((x) => x.id !== s.id);
        return ok(null, 204);
      }
    }

    if (method === 'PATCH' && (m = path.match(/^\/sessions\/(\d+)\/sets\/(\d+)$/))) {
      const s = this.session(Number(m[1]));
      const st = s.sets.find((x) => x.id === Number(m![2]));
      if (!st) throw notFound('set');
      Object.assign(st, V.validateSetPatch(body));
      return ok(this.viewSession(s));
    }

    if (method === 'POST' && (m = path.match(/^\/sessions\/(\d+)\/sets$/))) {
      const s = this.session(Number(m[1]));
      if (s.status !== 'active') throw new HttpError(409, 'workout already finished');
      const exerciseId = Number(body.exercise_id);
      if (!data.exercises.some((e) => e.id === exerciseId)) throw notFound('exercise');
      const same = s.sets.filter((x) => x.exercise_id === exerciseId);
      const last = same.length ? same.reduce((a, b) => (b.position > a.position ? b : a)) : null;
      const pos = last ? last.position + 1 : s.sets.reduce((mx, x) => Math.max(mx, x.position), 0) + 1;
      for (const x of s.sets) if (x.position >= pos) x.position += 1;
      const id = data.sessions.flatMap((x) => x.sets).reduce((mx, x) => Math.max(mx, x.id), 0) + 1;
      s.sets.push({
        id, exercise_id: exerciseId, position: pos, weight: last ? last.weight : 0, reps: last ? last.target_reps : 10,
        target_reps: last ? last.target_reps : 10, rest_s: last ? last.rest_s : 90, done: false,
      });
      s.sets.sort((a, b) => a.position - b.position);
      return ok(this.viewSession(s), 201);
    }

    if (method === 'POST' && (m = path.match(/^\/sessions\/(\d+)\/finish$/))) {
      const s = this.session(Number(m[1]));
      if (s.status !== 'active') throw new HttpError(409, 'workout already finished');
      const before = clone(data);
      const fields = V.finishFields(before, before.sessions.find((x) => x.id === s.id)!, body.duration_s ?? null,
        body.avg_hr ?? null, body.max_hr ?? null, body.distance_m ?? null, epochS(this.clock.now()));
      Object.assign(s, fields);
      return ok(V.finishReport(before, data, s.id, today));
    }

    throw new HttpError(404, 'Not Found');
  }
}
