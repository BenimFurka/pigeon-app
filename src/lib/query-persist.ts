import { dehydrate, hydrate, type QueryClient } from '@tanstack/svelte-query';
import { get, set, del } from 'idb-keyval';
import { get as getStore } from 'svelte/store';
import { servers } from '$lib/stores/servers';

export const QUERY_CACHE_KEY = 'pigeon-query-cache-v1';
export const QUERY_CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 7;

function currentCacheKey(): string {
  const activeId = getStore(servers).activeId;
  return activeId ? `${QUERY_CACHE_KEY}:${activeId}` : QUERY_CACHE_KEY;
}

const PERSISTED_ROOT_KEYS = new Set(['chats', 'messages', 'profiles', 'avatars', 'polls']);
const SAVE_THROTTLE_MS = 1000;

type PersistedBlob = {
  buster: string;
  timestamp: number;
  clientState: ReturnType<typeof dehydrate>;
};

function shouldDehydrateQuery(query: {
  queryKey: readonly unknown[];
  state: { status: string; data: unknown };
}): boolean {
  const root = query.queryKey[0];
  if (typeof root !== 'string' || !PERSISTED_ROOT_KEYS.has(root)) {
    return false;
  }
  if (query.state.status !== 'success') return false;
  if (query.state.data === undefined) return false;
  return true;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeCache: (() => void) | null = null;
let restorePromise: Promise<void> | null = null;
let activeClient: QueryClient | null = null;

async function saveQueryClient(queryClient: QueryClient): Promise<void> {
  try {
    const clientState = dehydrate(queryClient, {
      shouldDehydrateQuery,
    });
    const payload: PersistedBlob = {
      buster: 'v1',
      timestamp: Date.now(),
      clientState,
    };
    await set(currentCacheKey(), payload);
  } catch (err) {
    console.warn('[query-persist] save failed:', err);
  }
}

function scheduleSave(queryClient: QueryClient): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void saveQueryClient(queryClient);
  }, SAVE_THROTTLE_MS);
}

export function setupQueryPersistence(queryClient: QueryClient): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }

  if (restorePromise && activeClient === queryClient) {
    return restorePromise;
  }

  activeClient = queryClient;

  restorePromise = (async () => {
    try {
      const stored = await get<PersistedBlob>(currentCacheKey());
      if (stored?.clientState && stored.buster === 'v1') {
        const age = Date.now() - (stored.timestamp || 0);
        if (age <= QUERY_CACHE_MAX_AGE) {
          hydrate(queryClient, stored.clientState);
        } else {
          await del(currentCacheKey());
        }
      }
    } catch (err) {
      console.warn('[query-persist] restore failed:', err);
    }

    if (unsubscribeCache) {
      unsubscribeCache();
    }

    unsubscribeCache = queryClient.getQueryCache().subscribe(() => {
      scheduleSave(queryClient);
    });
  })();

  return restorePromise;
}

export async function clearPersistedQueryCache(): Promise<void> {
  try {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    await del(currentCacheKey());
  } catch (err) {
    console.warn('[query-persist] clear failed:', err);
  }
}

export function stopQueryPersistence(): void {
  if (unsubscribeCache) {
    unsubscribeCache();
    unsubscribeCache = null;
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  restorePromise = null;
  activeClient = null;
}
