import { createQuery } from '@tanstack/svelte-query';
import { derived, get, type Readable } from 'svelte/store';
import { makeRequest } from '$lib/api';
import type { ChatPreview, Message, UserPublic } from '$lib/types/models';
import { loggedIn } from '$lib/stores/auth';
import { SEARCH_MIN_LENGTH } from '$lib/stores/searchQuery';

export interface SearchTotals {
  users: number;
  chats: number;
  messages: number;
}

export interface SearchResults {
  users: UserPublic[];
  chats: ChatPreview[];
  messages: Array<{
    message: Message;
    chat: ChatPreview;
    sender: UserPublic;
  }>;
  totals?: SearchTotals;
}

export interface UseSearchOptions {
  enabled?: boolean;
  scope?: string;
  limit?: number;
  offset?: number;
  chatId?: number | null;
}

export const searchKeys = {
  all: ['search'] as const,
  params: (term: string, scope: string, limit?: number, chatId?: number | null, offset?: number) =>
    ['search', term, scope, limit ?? 'default', chatId ?? 'all', offset ?? 0] as const,
};

const emptyResults: SearchResults = { users: [], chats: [], messages: [] };

export function useSearch(
  termStore: Readable<string>,
  options?: UseSearchOptions | Readable<UseSearchOptions>
) {
  const optionsStore: Readable<UseSearchOptions | undefined> =
    options && typeof (options as Readable<UseSearchOptions>).subscribe === 'function'
      ? (options as Readable<UseSearchOptions>)
      : derived([], () => options as UseSearchOptions | undefined);

  const queryOptions = derived([termStore, optionsStore], ([rawTerm, opts]) => {
    const term = rawTerm.trim();
    const scope = opts?.scope ?? 'users,chats,messages';
    const limit = opts?.limit;
    const offset = opts?.offset ?? 0;
    const chatId = opts?.chatId ?? null;
    const enabled = (opts?.enabled ?? true) && term.length >= SEARCH_MIN_LENGTH && get(loggedIn);

    return {
      queryKey: searchKeys.params(term || '', scope, limit, chatId, offset),
      enabled,
      placeholderData: emptyResults,
      queryFn: async (): Promise<SearchResults> => {
        const limitParam = typeof limit === 'number' ? `&limit=${limit}` : '';
        const offsetParam = offset > 0 ? `&offset=${offset}` : '';
        const chatParam = typeof chatId === 'number' && chatId > 0 ? `&chat_id=${chatId}` : '';
        const endpoint = `/search?q=${encodeURIComponent(term)}&scope=${encodeURIComponent(scope)}${limitParam}${offsetParam}${chatParam}`;
        const res = await makeRequest<SearchResults>(endpoint, null, true, 'GET');
        if (!res.data) {
          return emptyResults;
        }
        return res.data;
      },
      gcTime: 2 * 60_000,
      staleTime: 30_000,
    };
  });

  return createQuery(queryOptions);
}
