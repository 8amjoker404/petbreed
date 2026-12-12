import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api, setAccessToken } from '../api/client';
import { BrandPreloader } from '../components/ui';

export type Account = {
  id: string;
  email: string;
  displayName: string;
  countryCode: string | null;
  permissions: string[];
  emailVerified: boolean;
};

type SessionValue = {
  account: Account | null;
  ready: boolean;
  country: string;
  setCountry: (country: string) => void;
  setAccount: (account: Account | null, token?: string) => void;
};

const SessionContext = createContext<SessionValue | null>(null);
let bootRefresh: Promise<{ accessToken: string; user: Account } | null> | null = null;

function restoreSession() {
  if (!bootRefresh) {
    bootRefresh = api<{ accessToken: string; user: Account } | null>('/auth/refresh', { method: 'POST' })
      .then((result) => {
        if (!result?.accessToken) return null;
        setAccessToken(result.accessToken);
        return result;
      })
      .catch(() => null)
      .finally(() => {
        bootRefresh = null;
      });
  }
  return bootRefresh;
}
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

export function AppProviders({ children }: { children: ReactNode }) {
  const [account, setAccountState] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const [country, setCountry] = useState('');

  useEffect(() => {
    let active = true;
    const started = performance.now();
    let finishTimer: ReturnType<typeof setTimeout> | undefined;
    restoreSession()
      .then((result) => {
        if (!active || !result) return;
        setAccountState(result.user);
        // Keep browse country on "All countries" unless the visitor chooses one.
        // Auto-applying account country hid the marketplace when listings were elsewhere.
      })
      .finally(() => {
        if (active) finishTimer = setTimeout(() => { if (active) setReady(true); }, Math.max(0, 1100 - (performance.now() - started)));
      });
    return () => {
      active = false;
      clearTimeout(finishTimer);
    };
  }, []);

  const value = useMemo<SessionValue>(() => ({
    account,
    ready,
    country,
    setCountry,
    setAccount(next, token) {
      if(next?.id!==account?.id)queryClient.clear();
      if (token) setAccessToken(token);
      if (!next) setAccessToken('');
      setAccountState(next);
    },
  }), [account, ready, country]);

  return (
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={value}>{ready ? children : <BrandPreloader />}</SessionContext.Provider>
    </QueryClientProvider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('Session is unavailable.');
  return value;
}
