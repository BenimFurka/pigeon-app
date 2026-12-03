import { getServerUrl } from '$lib/config';
import { getIsTauriEnvironment } from '$lib/tauri-env';

const CACHE_NAME = 'pigeon-media-v1';
const MAX_CACHE_ENTRIES = 400;
const MAX_FILE_BYTES = 50 * 1024 * 1024; // no 50MB

const memoryObjectUrls = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

export function toAbsoluteMediaUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('blob:') || pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  const baseUrl = getServerUrl();
  const cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl.slice(1) : pathOrUrl;
  return `${baseUrl}/${cleanPath}`;
}

async function openCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  try {
    return await caches.open(CACHE_NAME);
  } catch (err) {
    console.warn('[media-cache] Cache API unavailable:', err);
    return null;
  }
}

async function responseToObjectUrl(response: Response): Promise<string> {
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

async function touchLru(cache: Cache, requestUrl: string): Promise<void> {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_CACHE_ENTRIES) return;

    const overflow = keys.length - MAX_CACHE_ENTRIES + 1;
    for (let i = 0; i < overflow && i < keys.length; i++) {
      const key = keys[i];
      if (key.url === requestUrl) continue;
      await cache.delete(key);
      const abs = key.url;
      const mem = memoryObjectUrls.get(abs);
      if (mem) {
        URL.revokeObjectURL(mem);
        memoryObjectUrls.delete(abs);
      }
    }
  } catch (err) {
    console.warn('[media-cache] LRU eviction failed:', err);
  }
}

export async function resolveMediaUrl(
  pathOrUrl: string,
  opts?: { forceNetwork?: boolean }
): Promise<string> {
  const absolute = toAbsoluteMediaUrl(pathOrUrl);
  if (!absolute) {
    throw new Error('Empty media URL');
  }

  if (absolute.startsWith('blob:') || absolute.startsWith('data:')) {
    return absolute;
  }

  if (!opts?.forceNetwork) {
    const mem = memoryObjectUrls.get(absolute);
    if (mem) return mem;
  }

  const existing = inflight.get(absolute);
  if (existing && !opts?.forceNetwork) {
    return existing;
  }

  const task = (async () => {
    const cache = await openCache();

    if (cache && !opts?.forceNetwork) {
      try {
        const cached = await cache.match(absolute);
        if (cached && cached.ok) {
          const objectUrl = await responseToObjectUrl(cached);
          memoryObjectUrls.set(absolute, objectUrl);
          return objectUrl;
        }
      } catch (err) {
        console.warn('[media-cache] cache match failed:', err);
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('Media unavailable offline');
    }

    const isTauri = await getIsTauriEnvironment();
    if (isTauri) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const bytes = await invoke<number[]>('download_media', {
          options: { url: absolute }
        });
        const blob = new Blob([new Uint8Array(bytes)]);
        const objectUrl = URL.createObjectURL(blob);
        memoryObjectUrls.set(absolute, objectUrl);
        return objectUrl;
      } catch (err) {
        throw new Error(err instanceof Error ? err.message : 'Failed to fetch media');
      }
    }

    let response: Response;
    try {
      response = await fetch(absolute);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : 'Failed to fetch media');
    }

    if (!response.ok) {
      throw new Error(`Media HTTP ${response.status}`);
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    const shouldCache = cache && (contentLength === 0 || contentLength <= MAX_FILE_BYTES);

    if (shouldCache) {
      try {
        await cache.put(absolute, response.clone());
        void touchLru(cache, absolute);
      } catch (err) {
        console.warn('[media-cache] cache put failed:', err);
      }
    }

    const objectUrl = await responseToObjectUrl(response);
    memoryObjectUrls.set(absolute, objectUrl);
    return objectUrl;
  })();

  inflight.set(absolute, task);
  try {
    return await task;
  } finally {
    inflight.delete(absolute);
  }
}

export async function prefetchMedia(urls: string[]): Promise<void> {
  const unique = [...new Set(urls.filter(Boolean))];
  await Promise.allSettled(unique.map((u) => resolveMediaUrl(u)));
}

export async function clearMediaCache(): Promise<void> {
  for (const url of memoryObjectUrls.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  memoryObjectUrls.clear();
  inflight.clear();

  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(CACHE_NAME);
  } catch (err) {
    console.warn('[media-cache] failed to delete cache:', err);
  }
}

export async function hasMediaCached(pathOrUrl: string): Promise<boolean> {
  const absolute = toAbsoluteMediaUrl(pathOrUrl);
  if (!absolute) return false;
  if (memoryObjectUrls.has(absolute)) return true;
  const cache = await openCache();
  if (!cache) return false;
  try {
    const hit = await cache.match(absolute);
    return Boolean(hit && hit.ok);
  } catch {
    return false;
  }
}
