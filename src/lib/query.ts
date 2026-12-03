import { QueryClient } from '@tanstack/svelte-query';

const SEVEN_DAYS = 1000 * 60 * 60 * 24 * 7;

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      gcTime: SEVEN_DAYS,
      networkMode: 'offlineFirst',
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (failureCount, _error) => {
        if (isBrowserOffline()) return false;
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
    },
    mutations: {
      networkMode: 'online',
      retry: 0,
    },
  },
});
