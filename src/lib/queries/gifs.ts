import { createInfiniteQuery, createMutation, useQueryClient } from '@tanstack/svelte-query';
import { derived, writable, type Readable, get } from 'svelte/store';
import {
    searchGifs,
    getTrendingGifs,
    getRecentGifs,
    addRecentGif,
    uploadGif,
    uploadGifFromRecent,
    recentGifToGifItem,
    type GifListParams,
} from '$lib/gifs';
import type { GifItem, RecentGif, RecentGifsResponse, UploadedMedia } from '$lib/types/models';
import { loggedIn } from '$lib/stores/auth';

export const gifKeys = {
    all: ['gifs'] as const,
    trending: (limit: number) => [...gifKeys.all, 'trending', limit] as const,
    recent: (limit: number) => [...gifKeys.all, 'recent', limit] as const,
    search: (term: string, limit: number) => [...gifKeys.all, 'search', term, limit] as const,
};

export interface GifInfiniteQueryOptions extends GifListParams {
    enabled?: boolean;
}

function getNextPageParam(lastPageCount: number, lastOffset: number): number | undefined {
    if (lastPageCount === 0) return undefined;
    return lastOffset + lastPageCount;
}

function nextPageParam(
    lastPage: unknown,
    limit: number,
    lastPageParam: unknown,
): number | undefined {
    const pagination = (lastPage as { pagination?: { has_more?: boolean; count?: number; offset?: number } } | null | undefined)
        ?.pagination;
    if (pagination?.has_more && typeof pagination.count === 'number' && typeof pagination.offset === 'number') {
        return getNextPageParam(pagination.count, pagination.offset);
    }
    if (Array.isArray(lastPage)) {
        const offset = typeof lastPageParam === 'number' ? lastPageParam : 0;
        return lastPage.length >= limit ? offset + lastPage.length : undefined;
    }
    return undefined;
}

export function useTrendingGifsQuery(options?: GifInfiniteQueryOptions) {
    const limit = options?.limit ?? 24;
    const enabled = (options?.enabled ?? true) && get(loggedIn);

    return createInfiniteQuery({
        initialPageParam: options?.offset ?? 0,
        queryKey: gifKeys.trending(limit),
        enabled,
        queryFn: async ({ pageParam }) => getTrendingGifs({ limit, offset: pageParam }),
        getNextPageParam: (lastPage, _pages, lastPageParam) => nextPageParam(lastPage, limit, lastPageParam),
    });
}

export function useRecentGifsQuery(options?: GifInfiniteQueryOptions) {
    const limit = options?.limit ?? 24;
    const enabled = (options?.enabled ?? true) && get(loggedIn);

    return createInfiniteQuery({
        initialPageParam: options?.offset ?? 0,
        queryKey: gifKeys.recent(limit),
        enabled,
        queryFn: async ({ pageParam }) => getRecentGifs({ limit, offset: pageParam }),
        getNextPageParam: (lastPage: unknown, _pages, lastPageParam) => nextPageParam(lastPage, limit, lastPageParam),
    });
}

export function recentGifsToGifList(recentResponse: RecentGifsResponse): { gifs: GifItem[]; pagination: any } {
    return {
        gifs: recentResponse.gifs.map(recentGifToGifItem),
        pagination: recentResponse.pagination,
    };
}

export interface SearchGifOptions extends Omit<GifInfiniteQueryOptions, 'enabled'> {
    enabled?: Readable<boolean>;
    minTermLength?: number;
}

export function useSearchGifsQuery(termStore: Readable<string>, options?: SearchGifOptions) {
    const limit = options?.limit ?? 24;
    const minTermLength = options?.minTermLength ?? 2;
    const enabledStore = options?.enabled || writable(true);

    const queryOptions = derived([termStore, enabledStore], ([$term, $enabled]) => {
        const term = $term.trim();
        const enabled = $enabled && term.length >= minTermLength && get(loggedIn);

        return {
            initialPageParam: options?.offset ?? 0,
            queryKey: gifKeys.search(term, limit),
            enabled,
            queryFn: async ({ pageParam }: { pageParam: number }) =>
                searchGifs({ query: term, limit, offset: pageParam }),
            getNextPageParam: (lastPage: unknown, _pages: unknown[], lastPageParam: unknown) =>
                nextPageParam(lastPage, limit, lastPageParam),
        };
    });

    return createInfiniteQuery(queryOptions);
}

export function useUploadGifMutation() {
    const queryClient = useQueryClient();

    return createMutation({
        mutationFn: async (payload: GifItem | RecentGif): Promise<UploadedMedia> => {
            const isRecentGif = 'gif_id' in payload;

            if (isRecentGif) {
                const recentGif = payload;
                return uploadGifFromRecent(recentGif);
            } else {
                const gifItem = payload;
                return uploadGif(gifItem);
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: gifKeys.all });
        },
    });
}

export function useMarkGifRecentMutation() {
    return createMutation({
        mutationFn: async (payload: GifItem | RecentGif) => {
            if ('gif_id' in payload) {
                const recentGif = payload;
                return addRecentGif(recentGifToGifItem(recentGif));
            } else {
                const gifItem = payload;
                return addRecentGif(gifItem);
            }
        },
    });
}