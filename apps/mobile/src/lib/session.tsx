import {
  createMockWorld,
  createRealClient,
  createTransport,
  type ApiClient,
} from '@investinder/api-client';
import type { Account } from '@investinder/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Network from 'expo-network';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import type { Phase } from './home-path';
import { createOutbox, type Outbox } from './outbox';
import { createOutboxFiles } from './outbox-files';
import { createSecureTokenStore } from './token-store';
import { uuid } from './uuid';
import { createWatchLog, type Watched } from './watch-log';

export type Persona = 'investor' | 'startup';

interface Session {
  api: ApiClient;
  /** Updates on their way to the server. They survive a lost connection and a closed app. */
  outbox: Outbox;
  /** Notes what an investor watched. Does nothing for anyone else. */
  watched(event: Watched): void;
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

/** Sends for `owner`, and tries again when the app comes back or the network does. */
function useOutboxFor(queries: QueryClient, owner: string | null, api: ApiClient): Outbox {
  const [outbox] = useState(() =>
    createOutbox({
      files: createOutboxFiles(),
      onPublished: () => void queries.invalidateQueries({ queryKey: ['startup'] }),
    }),
  );
  useEffect(() => {
    if (!owner) return;
    void outbox.start(owner, api);
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') outbox.kick();
    });
    const network = Network.addNetworkStateListener((state) => {
      if (state.isConnected) outbox.kick();
    });
    return () => {
      app.remove();
      network.remove();
      outbox.stop();
    };
  }, [outbox, owner, api]);
  return outbox;
}

/** Collects what `owner` watches. The app going to the background sends the rest. */
function useWatched(owner: string | null, api: ApiClient): (event: Watched) => void {
  const log = useMemo(
    () => (owner ? createWatchLog({ id: uuid, send: (events) => api.views.send(events) }) : null),
    [owner, api],
  );
  useEffect(() => {
    if (!log) return;
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') log.flush();
    });
    return () => {
      app.remove();
      log.clear();
    };
  }, [log]);
  return useCallback(
    (event) => {
      log?.add(event);
      // The reel on screen reports itself just after the app has left.
      if (AppState.currentState !== 'active') log?.flush();
    },
    [log],
  );
}

function DemoProvider({ children }: { children: ReactNode }) {
  const [world] = useState(() => createMockWorld({ latencyMs: 250 }));
  const [clients] = useState(() => ({
    investor: world.clientFor('investor'),
    startup: world.clientFor('startup'),
  }));
  const [queries] = useState(createQueries);
  const [persona, setPersona] = useState<Persona>('investor');
  const [offline, setOffline] = useState(false);
  const outbox = useOutboxFor(queries, 'demo', clients.startup);
  const watched = useWatched(persona === 'investor' ? 'demo' : null, clients.investor);
  const session = useMemo<Session>(
    () => ({
      api: clients[persona],
      outbox,
      watched,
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
          outbox.kick();
        },
      },
    }),
    [clients, persona, offline, queries, world, outbox, watched],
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

  const outbox = useOutboxFor(queries, account?.role === 'startup' ? account.id : null, api);
  const watched = useWatched(account?.role === 'investor' ? account.id : null, api);

  const session = useMemo<Session>(
    () => ({
      api,
      outbox,
      watched,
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
    [api, phase, account, queries, outbox, watched],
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
export function useOutboxItems() {
  const { outbox } = useSession();
  return useSyncExternalStore(outbox.subscribe, outbox.items, outbox.items);
}
export const useApi = (): ApiClient => useSession().api;
