import { derived, writable, type Readable } from 'svelte/store';

export const SEARCH_MIN_LENGTH = 1;

export type SearchTab = 'all' | 'chats' | 'users' | 'messages';
export const SEARCH_TABS: SearchTab[] = ['all', 'chats', 'users', 'messages'];
export const searchTab = writable<SearchTab>('all');

export const SEARCH_DEBOUNCE_MS = 250;

export function isSearchTermActive(term: string, minLength: number = SEARCH_MIN_LENGTH): boolean {
    return term.trim().length >= minLength;
}

export function createDebouncedSearchTerm(
    source: Readable<string>,
    delay: number = SEARCH_DEBOUNCE_MS
): Readable<string> {
    return derived(source, ($value, set) => {
        const handle = setTimeout(() => set($value.trim()), delay);
        return () => clearTimeout(handle);
    }, '');
}

export const searchInput = writable('');
export const searchChatOnly = writable(false);

export const debouncedSearchTerm = createDebouncedSearchTerm(searchInput);

export const searchFocusRequest = writable(0);

export function requestSearchFocus(): void {
    searchFocusRequest.update((n) => n + 1);
}

export function resetSearchInput(): void {
    searchInput.set('');
    searchTab.set('all');
    searchChatOnly.set(false);
}