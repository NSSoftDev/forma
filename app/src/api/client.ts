/**
 * API client. In the normal build it talks to the FastAPI backend over HTTP; in the demo
 * build (EXPO_PUBLIC_DEMO=1) the very same calls are answered in-process by the offline
 * demo engine, which mirrors the backend 1:1.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';

import { DemoEngine, type Snapshot } from '../demo/engine';

export const IS_DEMO = process.env.EXPO_PUBLIC_DEMO === '1';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const PREFIX = '/api/v1';

let engine: DemoEngine | null = null;
export function demoEngine(): DemoEngine {
  if (!engine) engine = new DemoEngine(require('../demo/snapshot.json') as Snapshot);
  return engine;
}

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === 'string' ? detail : (detail as any)?.message ?? `HTTP ${status}`);
  }
}

let token: string | null = null;
let onUnauthorized: () => void = () => {};
export function setAuth(t: string | null, onExpired?: () => void) {
  token = t;
  if (onExpired) onUnauthorized = onExpired;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (IS_DEMO) {
    const reply = demoEngine().handle(method, PREFIX + path, body, token ?? undefined);
    if (reply.status >= 400) throw new ApiError(reply.status, (reply.body as any)?.detail);
    return reply.body as T;
  }
  const res = await fetch(API_URL + PREFIX + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null as T;
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, payload?.detail ?? res.statusText);
  }
  return payload as T;
}

// ── tiny query cache: stale-while-revalidate + global invalidation after writes ──

const cache = new Map<string, unknown>();
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Call after any mutation: every mounted query refetches. */
export function invalidate() {
  version += 1;
  listeners.forEach((fn) => fn());
}

export function clearCache() {
  cache.clear();
  invalidate();
}

export function useApi<T>(path: string | null) {
  const v = useSyncExternalStore(subscribe, () => version, () => version);
  const [state, setState] = useState<{ path: string | null; data: T | undefined }>({ path, data: path ? (cache.get(path) as T | undefined) : undefined });
  const [error, setError] = useState<ApiError | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const out = await api<T>('GET', path);
      cache.set(path, out);
      if (alive.current) {
        setState({ path, data: out });
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof ApiError ? e : new ApiError(0, String(e)));
    }
  }, [path]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!path) return;
    let cancelled = false; // a newer path or invalidation supersedes this request
    api<T>('GET', path).then(
      (out) => {
        cache.set(path, out);
        if (!cancelled) {
          setState({ path, data: out });
          setError(null);
        }
      },
      (e) => {
        if (!cancelled) setError(e instanceof ApiError ? e : new ApiError(0, String(e)));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, v]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // show cached data for a new path right away while it revalidates
  const data = state.path === path ? state.data : path ? (cache.get(path) as T | undefined) : undefined;
  return { data, error, reload: load };
}
