/**
 * Contract test: the offline demo engine must answer every call of the backend's golden
 * transcript (backend/app/tools/export.py) with the same status and the same JSON.
 */
import { describe, expect, it } from '@jest/globals';

import { type Clock, DemoEngine, type Snapshot, shiftDataset } from './engine';
import { daysBetween, epochS, fmtNum, pctChange, r0, r1 } from './core';

// JSON fixtures are large: load them untyped instead of letting tsc infer literal types
const golden = require('./golden.json') as { method: string; path: string; body: unknown; status: number; response: unknown }[];
const snapshot = require('./snapshot.json') as Snapshot;

const fixed: Clock = { today: () => (snapshot as Snapshot).anchor, now: () => (snapshot as Snapshot).now };
const json = (x: unknown) => JSON.parse(JSON.stringify(x));

describe('golden transcript', () => {
  const engine = new DemoEngine(snapshot as unknown as Snapshot, fixed, null);
  (golden as { method: string; path: string; body: unknown; status: number; response: unknown }[]).forEach((call, i) => {
    it(`#${i} ${call.method} ${decodeURIComponent(call.path)} → ${call.status}`, () => {
      const reply = engine.handle(call.method, call.path, call.body, 'demo-token');
      expect(reply.status).toBe(call.status);
      expect(json(reply.body)).toEqual(call.response);
    });
  });
});

describe('core parity details', () => {
  it('rounds half-up like the backend', () => {
    expect([r0(2.5), r0(3.5), r1(0.25), r1(1.05)]).toEqual([3, 4, 0.3, 1.1]);
    expect(fmtNum(2.5)).toBe('2,5');
    expect(pctChange(95, 100)).toBe(-5);
  });
  it('uses the same epoch scale as Python (ordinal days)', () => {
    expect(epochS('0001-01-01T00:00:01')).toBe(86401);
  });
});

describe('demo lifecycle', () => {
  const snap = snapshot as unknown as Snapshot;
  it('shifts the snapshot so that its "today" becomes the real today', () => {
    const clock: Clock = { today: () => '2027-03-04', now: () => '2027-03-04T09:00:00' };
    const engine = new DemoEngine(snap, clock, null);
    const t = engine.handle('GET', '/api/v1/today').body as any;
    expect(t.date).toBe('2027-03-04');
    expect(t.rings.move.value).toBe(612);                 // the anchor day's partial rings
    expect(t.plan.status).toBe('today');
    const shifted = shiftDataset(snap, daysBetween(snap.anchor, '2027-03-04'));
    expect(shifted.sessions.at(-1)!.date > snap.sessions.at(-1)!.date).toBe(true);
  });
  it('persists changes and survives a reload on the next day', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage;
    const day1: Clock = { today: () => '2027-03-04', now: () => '2027-03-04T09:00:00' };
    const e1 = new DemoEngine(snap, day1, storage);
    e1.handle('POST', '/api/v1/activity/water', { ml: 400 });
    const day2: Clock = { today: () => '2027-03-05', now: () => '2027-03-05T09:00:00' };
    const e2 = new DemoEngine(snap, day2, storage);
    const water = (e2.data.activity.find((a) => a.date === '2027-03-05') as any).water_ml;
    expect(water).toBe(2000);                               // yesterday's 1600 + 400, moved to "today"
    e2.reset();
    expect((e2.handle('GET', '/api/v1/today').body as any).vitals.water_ml).toBe(1600);
  });
  it('rejects wrong credentials and unknown routes', () => {
    const engine = new DemoEngine(snap, fixed, null);
    expect(engine.handle('POST', '/api/v1/auth/login', { email: 'demo@forma.app', password: 'nope' }).status).toBe(401);
    expect(engine.handle('GET', '/api/v1/nowhere').status).toBe(404);
    expect(engine.handle('GET', '/api/v1/today', undefined, 'forged').status).toBe(401);
  });
});
