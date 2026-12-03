/** Session state: token restore on launch, sign in / up / out. The demo signs in by itself. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { DEMO_EMAIL, DEMO_PASSWORD } from '../demo/engine';
import { api, clearCache, IS_DEMO, setAuth } from './client';
import { loadToken, saveToken } from './storage';
import type { Me } from './types';

interface AuthState {
  ready: boolean;
  signedIn: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const expire = useRef<() => void>(() => {});
  const apply = useCallback(async (t: string | null) => {
    setAuth(t, () => expire.current());
    setToken(t);
    if (!IS_DEMO) await saveToken(t);
    clearCache();
  }, []);

  useEffect(() => {
    expire.current = () => {
      apply(null);
    };
  }, [apply]);

  useEffect(() => {
    (async () => {
      if (IS_DEMO) {
        const r = await api<{ token: string; user: Me }>('POST', '/auth/login', { email: DEMO_EMAIL, password: DEMO_PASSWORD });
        await apply(r.token);
      } else {
        const saved = await loadToken();
        setAuth(saved, () => expire.current());
        setToken(saved);
      }
      setReady(true);
    })();
  }, [apply]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      signedIn: Boolean(token),
      async signIn(email, password) {
        const r = await api<{ token: string }>('POST', '/auth/login', { email, password });
        await apply(r.token);
      },
      async signUp(name, email, password) {
        const r = await api<{ token: string }>('POST', '/auth/register', { name, email, password });
        await apply(r.token);
      },
      async signOut() {
        await apply(null);
      },
    }),
    [ready, token, apply],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
