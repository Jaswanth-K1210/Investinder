import { createMockWorld, type ApiClient } from '@investinder/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type Persona = 'investor' | 'startup';

interface Session {
  persona: Persona;
  api: ApiClient;
  offline: boolean;
  setPersona: (persona: Persona) => void;
  setOffline: (offline: boolean) => void;
}
const SessionContext = createContext<Session | null>(null);

const world = createMockWorld({ latencyMs: 250 });
const clients = { investor: world.clientFor('investor'), startup: world.clientFor('startup') };

/** The prototype signs nobody in. It switches between two fictional people in one mock world. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [persona, setPersona] = useState<Persona>('investor');
  const [offline, setOffline] = useState(false);
  const [queries] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, networkMode: 'always' },
          mutations: { networkMode: 'always' },
        },
      }),
  );
  const session = useMemo(
    () => ({
      persona,
      api: clients[persona],
      offline,
      setPersona: (next: Persona) => {
        queries.clear();
        setPersona(next);
      },
      setOffline: (next: boolean) => {
        world.setOffline(next);
        setOffline(next);
        void queries.invalidateQueries();
      },
    }),
    [persona, offline, queries],
  );
  return (
    <QueryClientProvider client={queries}>
      <SessionContext value={session}>{children}</SessionContext>
    </QueryClientProvider>
  );
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
}
export const useApi = (): ApiClient => useSession().api;
