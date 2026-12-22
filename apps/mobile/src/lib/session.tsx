import {
  createMockWorld,
  createRealClient,
  createTransport,
  type ApiClient,
} from '@investinder/api-client';
import type { Account } from '@investinder/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Phase } from './home-path';
import { createSecureTokenStore } from './token-store';

export type Persona = 'investor' | 'startup';

interface Session {
  api: ApiClient;
  phase: Phase;
  account: Account | null;
  /** Which side of the app to show. */
  persona: Persona;
  signedIn(account: Account): void;
  signOut(): void;
  retry(): void;
  /** Only in the prototype: guided sessions on fictional data. */
  demo: {
    setPersona(persona: Persona): void;
    offline: boolean;
    setOffline(offline: boolean): void;
  } | null;
}
const SessionContext = createContext<Session | null>(null);

/** Set EXPO_PUBLIC_DATA=live to use the real API. Without it the app runs on the mock world. */
const live = process.env.EXPO_PUBLIC_DATA === 'live';
/** On a phone, set this to the computer's network address, not localhost. */
const baseUrl = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

const createQueries = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { networkMode: 'always' },
    },
  });

function DemoProvider({ children }: { children: ReactNode }) {
  const [world] = useState(() => createMockWorld({ latencyMs: 250 }));
  const [clients] = useState(() => ({
    investor: world.clientFor('investor'),
    startup: world.clientFor('startup'),
  }));
  const [queries] = useState(createQueries);
  const [persona, setPersona] = useState<Persona>('investor');
  const [offline, setOffline] = useState(false);
  const session = useMemo<Session>(
    () => ({
      api: clients[persona],
      phase: 'ready',
      account: null,
      persona,
      signedIn: () => undefined,
      signOut: () => undefined,
      retry: () => undefined,
      demo: {
        offline,
        setPersona(next) {
          queries.clear();
          setPersona(next);
        },
        setOffline(next) {
          world.setOffline(next);
          setOffline(next);
          void queries.invalidateQueries();
        },
      },
    }),
    [clients, persona, offline, queries, world],
  );
  return (
    <QueryClientProvider client={queries}>
      <SessionContext value={session}>{children}</SessionContext>
    </QueryClientProvider>
  );
}

function LiveProvider({ children }: { children: ReactNode }) {
  const [queries] = useState(createQueries);
  const [account, setAccount] = useState<Account | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [attempt, setAttempt] = useState(0);
  const [{ api, tokens }] = useState(() => {
    const store = createSecureTokenStore();
    const transport = createTransport({
      baseUrl,
      tokens: store,
      onSignedOut: () => {
        setAccount(null);
        setPhase('signed_out');
      },
    });
    return { api: createRealClient(transport), tokens: store };
  });

  useEffect(() => {
    let current = true;
    void (async () => {
      if (!(await tokens.load())) return current && setPhase('signed_out');
      try {
        const loaded = await api.account.get();
        if (!current) return;
        setAccount(loaded);
        setPhase('ready');
      } catch {
        // A refused session has already changed the phase to signed_out.
        if (current) setPhase((before) => (before === 'loading' ? 'unreachable' : before));
      }
    })();
    return () => {
      current = false;
    };
  }, [api, tokens, attempt]);

  const session = useMemo<Session>(
    () => ({
      api,
      phase,
      account,
      persona: account?.role === 'startup' ? 'startup' : 'investor',
      signedIn(next) {
        queries.clear();
        setAccount(next);
        setPhase('ready');
      },
      signOut() {
        void api.auth.signOut();
        queries.clear();
        setAccount(null);
        setPhase('signed_out');
      },
      retry() {
        setPhase('loading');
        setAttempt((before) => before + 1);
      },
      demo: null,
    }),
    [api, phase, account, queries],
  );
  return (
    <QueryClientProvider client={queries}>
      <SessionContext value={session}>{children}</SessionContext>
    </QueryClientProvider>
  );
}

export const SessionProvider = live ? LiveProvider : DemoProvider;

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
}
export const useApi = (): ApiClient => useSession().api;
