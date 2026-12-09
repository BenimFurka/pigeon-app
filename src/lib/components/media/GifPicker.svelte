<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { writable, derived } from 'svelte/store';
    import { useTrendingGifsQuery, useSearchGifsQuery, useUploadGifMutation, useRecentGifsQuery } from '$lib/queries/gifs';
    import type { GifItem, UploadedMedia } from '$lib/types/models';
    import { _ } from 'svelte-i18n';
    import Popover from '$lib/components/overlays/Popover.svelte';
    import GifPickerBody from './GifPickerBody.svelte';
    import { createDebouncedSearchTerm, isSearchTermActive } from '$lib/stores/searchQuery';

    import { apiErrorText } from '$lib/errors';
    // Props
    export let open: boolean = false;
    export let triggerButton: HTMLButtonElement | null = null;
    export let mode: 'upload' | 'attach' = 'upload';
    export let inline: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
        selected: { gif: GifItem; media: UploadedMedia | null };
    }>();

    // Stores
    const searchInput = writable('');
    const searchEnabled = writable(false);

    // State
    let selectedGif: GifItem | null = null;
    let isLoadingMore = false;

    // Computed values
    const debouncedSearch = createDebouncedSearchTerm(searchInput, 300);
    const showSearchResults = derived(debouncedSearch, $value => isSearchTermActive($value));
    const showPopularSection = derived([searchInput, showSearchResults], ([$searchInput, $showSearchResults]) => {
        return $searchInput.trim() === '' && !$showSearchResults;
    });
    const trendingQuery = useTrendingGifsQuery();
    const searchQuery = useSearchGifsQuery(debouncedSearch, { enabled: searchEnabled });
    const recentQuery = useRecentGifsQuery();
    const uploadGifMutation = useUploadGifMutation();

    $: currentQuery = $showSearchResults ? searchQuery : trendingQuery;
    $: isLoading = $currentQuery.isFetching && !isLoadingMore;
    $: error = $currentQuery.error ? apiErrorText($currentQuery.error) : null;
    $: pages = $currentQuery.data?.pages ?? [];
    $: searchEnabled.set(open && $showSearchResults);
    $: allGifs = pages.flatMap((page: any) => {
        if (Array.isArray(page)) return page;
        if (page.data && Array.isArray(page.data)) return page.data;
        if (page.gifs && Array.isArray(page.gifs)) return page.gifs;
        return [];
    });
    $: hasMore = pages.length > 0 && (() => {
        const last = pages[pages.length - 1] as any;
        if (last?.pagination?.has_more) return true;
        return Array.isArray(last) && last.length >= 24;
    })();
    $: recentPages = $recentQuery.data?.pages ?? [];
    $: recentGifs = recentPages.flatMap((page: any) => {
        if (Array.isArray(page)) {
            return page.map((gif: any) => ({
                id: gif.gif_id,
                title: gif.title || '',
                preview_url: gif.preview_url,
                url: gif.url,
                width: gif.width,
                height: gif.height,
                isRecent: true,
                originalData: gif
            }));
        }
        if (page.data && Array.isArray(page.data)) {
            return page.data.map((gif: any) => ({
                id: gif.gif_id,
                title: gif.title || '',
                preview_url: gif.preview_url,
                url: gif.url,
                width: gif.width,
                height: gif.height,
                isRecent: true,
                originalData: gif
            }));
        }
        if (page.gifs && Array.isArray(page.gifs)) {
            return page.gifs.map((gif: any) => ({
                id: gif.gif_id,
                title: gif.title || '',
                preview_url: gif.preview_url,
                url: gif.url,
                width: gif.width,
                height: gif.height,
                isRecent: true,
                originalData: gif
            }));
        }
        return [];
    });
    $: recentIsLoading = $recentQuery.isFetching && recentGifs.length === 0;
    $: showRecentGifs = $searchInput.trim() === '' && recentGifs.length > 0;
    $: bodyVariant = (inline ? 'inline' : 'desktop') as 'inline' | 'desktop';

    // Event handlers
    function handleGifClick(gif: GifItem) {
        selectedGif = gif;
    }

    async function handleSendGif() {
        if (!selectedGif) return;

        if (mode === 'attach') {
            dispatch('selected', { gif: selectedGif, media: null });
            selectedGif = null;
            searchInput.set('');
            return;
        }

        if ($uploadGifMutation.isPending) return;

        try {
            const payload = (selectedGif as any).isRecent ? (selectedGif as any).originalData : selectedGif;
            const media = await $uploadGifMutation.mutateAsync(payload);
            dispatch('selected', { gif: selectedGif, media });
            selectedGif = null;
            searchInput.set('');
        } catch (err) {
            console.error('Failed to send GIF:', err);
        }
    }

    function handleClose() {
        if (!$uploadGifMutation.isPending) {
            dispatch('close');
            selectedGif = null;
            searchInput.set('');
        }
    }

    async function loadMore() {
        if (hasMore && !$currentQuery.isFetching) {
            isLoadingMore = true;
            await $currentQuery.fetchNextPage();
            isLoadingMore = false;
        }
    }
</script>

{#if open}
    {#if inline}
        <div class="gif-picker inline" aria-label={$_('gif_picker.title')}>
            <GifPickerBody
                variant={bodyVariant}
                bind:searchValue={$searchInput}
                showClose={false}
                showSearchResults={$showSearchResults}
                showPopularSection={$showPopularSection}
                {error}
                {isLoading}
                {allGifs}
                {recentGifs}
                {recentIsLoading}
                {showRecentGifs}
                {selectedGif}
                {hasMore}
                {isLoadingMore}
                isFetching={$currentQuery.isFetching}
                sending={$uploadGifMutation.isPending}
                on:gifClick={(e) => handleGifClick(e.detail.gif)}
                on:send={handleSendGif}
                on:loadMore={loadMore}
                on:close={handleClose}
            />
        </div>
    {:else}
        <Popover
            {open}
            trigger={triggerButton}
            placement="bottom"
            offset={8}
            viewportPadding={16}
            on:close={handleClose}
        >
            <div class="gif-picker desktop" aria-label={$_('gif_picker.title')}>
                <GifPickerBody
                    variant={bodyVariant}
                    bind:searchValue={$searchInput}
                    showSearchResults={$showSearchResults}
                    showPopularSection={$showPopularSection}
                    {error}
                    {isLoading}
                    {allGifs}
                    {recentGifs}
                    {recentIsLoading}
                    {showRecentGifs}
                    {selectedGif}
                    {hasMore}
                    {isLoadingMore}
                    isFetching={$currentQuery.isFetching}
                    sending={$uploadGifMutation.isPending}
                    on:gifClick={(e) => handleGifClick(e.detail.gif)}
                    on:send={handleSendGif}
                    on:loadMore={loadMore}
                    on:close={handleClose}
                />
            </div>
        </Popover>
    {/if}
{/if}

<style>
    .gif-picker.desktop {
        width: 360px;
        max-height: 480px;
        height: 480px;
        background: var(--color-bg-elevated);
        border-radius: var(--radius-md);
        border: 1px solid var(--color-border);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .gif-picker.inline {
        width: 100%;
        height: 100%;
        min-height: 0;
        background: var(--color-bg-elevated);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }
</style>
