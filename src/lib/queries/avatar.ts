import { createQuery, useQueryClient } from '@tanstack/svelte-query';
import { get } from 'svelte/store';
import { loggedIn } from '$lib/stores/auth';
import { resolveMediaUrl } from '$lib/media-cache';

export const avatarKeys = {
  all: ['avatars'] as const,
  detail: (id: number | string) => [...avatarKeys.all, id] as const,
};

export function useAvatar(avatarUrl: string | undefined | null, options?: { enabled?: boolean }) {
  return createQuery({
    queryKey: avatarKeys.detail(avatarUrl ?? ''),
    queryFn: async (): Promise<string | null> => {
      if (!avatarUrl) return null;

      try {
        return await resolveMediaUrl(avatarUrl);
      } catch (error) {
        console.error('Error loading avatar:', error);
        return null;
      }
    },
    staleTime: 5 * 60_000,
    gcTime: 1000 * 60 * 60 * 24 * 7,
    retry: (count) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
      return count < 1;
    },
    enabled: (options?.enabled !== false) && get(loggedIn),
  });
}

export function useAvatarInvalidation() {
  const qc = useQueryClient();
  return {
    invalidateAvatar: (id: number | string) =>
      qc.invalidateQueries({ queryKey: avatarKeys.detail(id) }),
  };
}
