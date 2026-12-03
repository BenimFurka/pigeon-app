import type { SearchResults } from '$lib/queries/search';
import type { ChatPreview } from '$lib/types/models';
import { ChatType } from '$lib/types/models';
import { isSearchTermActive } from '$lib/stores/searchQuery';
import { apiErrorText } from '$lib/errors';

export interface SearchQueryState<T> {
    data?: T | null;
    isFetching?: boolean;
    error?: unknown;
}

export interface SearchViewState {
    active: boolean;
    term: string;
    results: SearchResults | null;
    isLoading: boolean;
    error: string | null;
    chatOnly: boolean;
}

export function emptySearchView(): SearchViewState {
    return { active: false, term: '', results: null, isLoading: false, error: null, chatOnly: false };
}

export function resolveSearchView(params: {
    inputTerm: string;
    debouncedTerm: string;
    query?: SearchQueryState<SearchResults> | null;
    chatOnly?: boolean;
}): SearchViewState {
    const { inputTerm, debouncedTerm, query, chatOnly = false } = params;
    const active = isSearchTermActive(debouncedTerm);

    if (!active) {
        return { active: false, term: inputTerm, results: null, isLoading: false, error: null, chatOnly };
    }

    return {
        active: true,
        term: inputTerm,
        results: query?.data || null,
        isLoading: Boolean(query?.isFetching),
        error: query?.error ? apiErrorText(query.error) : null,
        chatOnly,
    };
}

export function hasAnySearchResult(results: SearchResults | null | undefined): boolean {
    if (!results) return false;
    return Boolean(results.chats.length || results.users.length || results.messages.length);
}

export function chatAvatarUrl(chat: ChatPreview): string | null {
    return chat.chat_type === ChatType.DM ? chat.other_user?.avatar_url ?? null : chat.avatar_url ?? null;
}