import { createQuery } from '@tanstack/svelte-query';
import { get } from 'svelte/store';
import { makeRequest } from '$lib/api';
import { loggedIn } from '$lib/stores/auth';
import type { LinkPreview } from '$lib/types/models';

export const linkPreviewKeys = {
    all: ['link-preview'] as const,
    detail: (url: string) => [...linkPreviewKeys.all, url] as const,
};

export async function fetchLinkPreview(url: string): Promise<LinkPreview> {
    const res = await makeRequest<LinkPreview>(
        `link-preview?url=${encodeURIComponent(url)}`,
        null,
        true,
        'GET'
    );

    if (!res.data) throw new Error('No link preview data in response');
    return res.data;
}

export function useLinkPreview(url: string | null, options?: { enabled?: boolean }) {
    return createQuery({
        queryKey: linkPreviewKeys.detail(url ?? ''),
        queryFn: () => fetchLinkPreview(url as string),
        staleTime: 6 * 60 * 60 * 1000,
        gcTime: 7 * 24 * 60 * 60 * 1000,
        retry: false,
        enabled: Boolean(url) && (options?.enabled !== false) && get(loggedIn),
    });
}
