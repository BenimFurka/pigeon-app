<script lang="ts">
    import { createEventDispatcher, onMount, onDestroy } from 'svelte';
    import { modalStack, modalStackActions, LAYER_BASE, type ModalEntry } from '$lib/stores/modalStack';
    import { writable, derived } from 'svelte/store';
    import { Search, Image, X, Send } from 'lucide-svelte';
    import { useTrendingGifsQuery, useSearchGifsQuery, useUploadGifMutation, useRecentGifsQuery } from '$lib/queries/gifs';
    import type { GifItem, UploadedMedia } from '$lib/types/models';
    import { fade } from 'svelte/transition';
    import { overlayPop, BACKDROP_DURATION } from '$lib/transitions/overlay';
    import { _ } from 'svelte-i18n';
    import Popover from '$lib/components/overlays/Popover.svelte';
    import { createDebouncedSearchTerm, isSearchTermActive } from '$lib/stores/searchQuery';
    import { toAbsoluteMediaUrl } from '$lib/media-cache';

    import { apiErrorText } from '$lib/errors';
    // Props
    export let open: boolean = false;
    export let isMobile: boolean = false;
    export let triggerButton: HTMLButtonElement;
    export let mode: 'upload' | 'attach' = 'upload';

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
    let containerEl: HTMLDivElement;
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

    // Event handlers
    function handleGifClick(gif: GifItem) {
        selectedGif = gif;
    }

    function handleGifKeydown(event: KeyboardEvent, gif: GifItem) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleGifClick(gif);
        }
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

    let sheetEntry: ModalEntry | null = null;
    $: sheetIsTop = sheetEntry !== null && $modalStack.length > 0 && $modalStack[$modalStack.length - 1].id === sheetEntry.id;
    $: sheetZIndex =
        sheetEntry !== null
            ? ($modalStack.find((e) => e.id === sheetEntry?.id)?.zIndex ?? LAYER_BASE.modal)
            : LAYER_BASE.modal;

    $: if (open && isMobile && !sheetEntry) {
        sheetEntry = modalStackActions.open('modal');
    } else if ((!open || !isMobile) && sheetEntry) {
        modalStackActions.close(sheetEntry.id);
        sheetEntry = null;
    }

    function handleKeydown(event: KeyboardEvent) {
        if (!isMobile) return;
        if (event.key === 'Escape' && sheetIsTop) {
            handleClose();
        }
    }

    function handleBackdropClick(event: MouseEvent) {
        if (event.target === containerEl) {
            handleClose();
        }
    }

    // Lifecycle hooks
    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
        return () => {
            window.removeEventListener('keydown', handleKeydown);
            if (sheetEntry) modalStackActions.close(sheetEntry.id);
        };
    });

    onDestroy(() => {
        if (sheetEntry) modalStackActions.close(sheetEntry.id);
    });
</script>

{#if open}
    {#if isMobile}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-noninteractive-element-interactions -->
        <div
            class="gif-picker-backdrop"
            style={`z-index: ${sheetZIndex};`}
            bind:this={containerEl}
            on:click={handleBackdropClick}
            transition:fade={{ duration: BACKDROP_DURATION }}
            role="dialog"
            aria-label={$_('gif_picker.title')}
        >
            <div class="gif-picker mobile" transition:overlayPop={{ origin: 'bottom' }}>
                <div class="picker-header">
                    <div class="drag-handle"></div>
                    <div class="header-content">
                        <div class="search">
                            <div class="search-icon">
                                <Search size={16} />
                            </div>
                            <input
                                type="text"
                                class="search-input"
                                placeholder={$_('gif_picker.search_placeholder')}
                                bind:value={$searchInput}
                            />
                            {#if $searchInput}
                                <button 
                                    class="clear-search" 
                                    on:click={() => searchInput.set('')}
                                >
                                    <X size={16} />
                                </button>
                            {/if}
                        </div>
                        <button 
                            class="close" 
                            on:click={handleClose}
                            title={$_('common.close')}
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>
                <div class="picker-content">
                    {#if error}
                        <div class="error" in:fade>
                            <span>{$_('gif_picker.load_error')}</span>
                        </div>
                    {:else if isLoading && allGifs.length === 0 && !showRecentGifs}
                        <div class="loader" in:fade>
                            <div class="spinner"></div>
                            <span>{$_('common.loading')}</span>
                        </div>
                    {:else if showRecentGifs && !$showSearchResults}
                        <div class="section">
                            <div class="section-header">
                                <h3 class="section-title">{$_('gif_picker.recent')}</h3>
                            </div>
                            {#if recentIsLoading && recentGifs.length === 0}
                                <div class="loader" in:fade>
                                    <div class="spinner"></div>
                                    <span>{$_('common.loading')}</span>
                                </div>
                            {:else}
                                <div class="grid">
                                    {#each recentGifs as gif (gif.id)}
                                        <div
                                            class="item"
                                            class:selected={selectedGif?.id === gif.id}
                                            role="button" tabindex="0" on:keydown={(e) => handleGifKeydown(e, gif)} on:click={() => handleGifClick(gif)}
                                            title={gif.title}
                                        >
                                            <img
                                                src={toAbsoluteMediaUrl(gif.preview_url ?? '')}
                                                alt={gif.title}
                                                loading="lazy"
                                            />
                                            {#if selectedGif?.id === gif.id}
                                                <div class="item-overlay" in:fade>
                                                    <button
                                                        class="send-btn"
                                                        on:click={handleSendGif}
                                                        disabled={$uploadGifMutation.isPending}
                                                    >
                                                        {#if $uploadGifMutation.isPending}
                                                            <div class="btn-spinner"></div>
                                                        {:else}
                                                            <Send size={14} />
                                                        {/if}
                                                    </button>
                                                </div>
                                            {/if}
                                        </div>
                                    {/each}
                                </div>
                            {/if}
                        </div>
                    {/if}
                    
                    {#if $showPopularSection}
                        <div class="section">
                            <div class="section-header">
                                <h3 class="section-title">{$_('gif_picker.popular')}</h3>
                            </div>
                            {#if isLoading && allGifs.length === 0}
                                <div class="loader" in:fade>
                                    <div class="spinner"></div>
                                    <span>{$_('common.loading')}</span>
                                </div>
                            {:else if allGifs.length === 0 && !isLoading}
                                <div class="empty" in:fade>
                                    <Image size={32} />
                                    <p>{$_('gif_picker.no_gifs')}</p>
                                </div>
                            {:else}
                                <div class="grid">
                                    {#each allGifs as gif (gif.id)}
                                        <div
                                            class="item"
                                            class:selected={selectedGif?.id === gif.id}
                                            role="button" tabindex="0" on:keydown={(e) => handleGifKeydown(e, gif)} on:click={() => handleGifClick(gif)}
                                            title={gif.title}
                                        >
                                            <img
                                                src={toAbsoluteMediaUrl(gif.preview_url ?? '')}
                                                alt={gif.title}
                                                loading="lazy"
                                            />
                                            {#if selectedGif?.id === gif.id}
                                                <div class="item-overlay" in:fade>
                                                    <button
                                                        class="send-btn"
                                                        on:click={handleSendGif}
                                                        disabled={$uploadGifMutation.isPending}
                                                    >
                                                        {#if $uploadGifMutation.isPending}
                                                            <div class="btn-spinner"></div>
                                                        {:else}
                                                            <Send size={14} />
                                                        {/if}
                                                    </button>
                                                </div>
                                            {/if}
                                        </div>
                                    {/each}
                                </div>
                                
                                {#if hasMore}
                                    <button
                                        class="load-more"
                                        on:click={loadMore}
                                        disabled={isLoadingMore || $currentQuery.isFetching}
                                    >
                                        {#if isLoadingMore}
                                            <div class="btn-spinner small"></div>
                                        {:else}
                                            {$_('gif_picker.load_more')}
                                        {/if}
                                    </button>
                                {/if}
                            {/if}
                        </div>
                    {:else if allGifs.length === 0 && !isLoading}
                        <div class="empty" in:fade>
                            {#if $showSearchResults}
                                <Image size={32} />
                                <p>{$_('gif_picker.no_results')}</p>
                                <button 
                                    class="back-button" 
                                    on:click={() => searchInput.set('')}
                                >
                                    {$_('gif_picker.back_to_popular')}
                                </button>
                            {:else}
                                <Image size={32} />
                                <p>{$_('gif_picker.no_gifs')}</p>
                            {/if}
                        </div>
                    {:else}
                        <div class="grid">
                            {#each allGifs as gif (gif.id)}
                                <div
                                    class="item"
                                    class:selected={selectedGif?.id === gif.id}
                                    role="button" tabindex="0" on:keydown={(e) => handleGifKeydown(e, gif)} on:click={() => handleGifClick(gif)}
                                    title={gif.title}
                                >
                                    <img
                                        src={toAbsoluteMediaUrl(gif.preview_url ?? '')}
                                        alt={gif.title}
                                        loading="lazy"
                                    />
                                    {#if selectedGif?.id === gif.id}
                                        <div class="item-overlay" in:fade>
                                            <button
                                                class="send-btn"
                                                on:click={handleSendGif}
                                                disabled={$uploadGifMutation.isPending}
                                            >
                                                {#if $uploadGifMutation.isPending}
                                                    <div class="btn-spinner"></div>
                                                {:else}
                                                    <Send size={14} />
                                                {/if}
                                            </button>
                                        </div>
                                    {/if}
                                </div>
                            {/each}
                        </div>
                        
                        {#if hasMore}
                            <button
                                class="load-more"
                                on:click={loadMore}
                                disabled={isLoadingMore || $currentQuery.isFetching}
                            >
                                {#if isLoadingMore}
                                    <div class="btn-spinner small"></div>
                                {:else}
                                    {$_('gif_picker.load_more')}
                                {/if}
                            </button>
                        {/if}
                    {/if}
                </div>
            </div>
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
        <div
            class="gif-picker desktop"
            aria-label={$_('gif_picker.title')}
        >
            <div class="picker-header">
                <div class="search">
                    <div class="search-icon">
                        <Search size={16} />
                    </div>
                    <input
                        type="text"
                        class="search-input"
                        placeholder={$_('gif_picker.search_placeholder')}
                        bind:value={$searchInput}
                    />
                    {#if $searchInput}
                        <button 
                            class="clear-search" 
                            on:click={() => searchInput.set('')}
                        >
                            <X size={16} />
                        </button>
        {/if}
                </div>
                <button 
                    class="close" 
                    on:click={handleClose}
                    title={$_('common.close')}
                >
                    <X size={20} />
                </button>
            </div>
            <div class="picker-content">
                {#if error}
                    <div class="error" in:fade>
                        <span>{$_('gif_picker.load_error')}</span>
                    </div>
                {:else if isLoading && allGifs.length === 0 && !showRecentGifs}
                    <div class="loader" in:fade>
                        <div class="spinner"></div>
                        <span>{$_('common.loading')}</span>
                    </div>
                {:else if showRecentGifs && !$showSearchResults}
                    <div class="section">
                        <div class="section-header">
                            <h3 class="section-title">{$_('gif_picker.recent')}</h3>
                        </div>
                        {#if recentIsLoading && recentGifs.length === 0}
                            <div class="loader" in:fade>
                                <div class="spinner"></div>
                                <span>{$_('common.loading')}</span>
                            </div>
                        {:else}
                            <div class="grid">
                                {#each recentGifs as gif (gif.id)}
                                    <div
                                        class="item"
                                        class:selected={selectedGif?.id === gif.id}
                                        role="button" tabindex="0" on:keydown={(e) => handleGifKeydown(e, gif)} on:click={() => handleGifClick(gif)}
                                        title={gif.title}
                                    >
                                        <img
                                            src={toAbsoluteMediaUrl(gif.preview_url ?? '')}
                                            alt={gif.title}
                                            loading="lazy"
                                        />
                                        {#if selectedGif?.id === gif.id}
                                            <div class="item-overlay" in:fade>
                                                <button
                                                    class="send-btn"
                                                    on:click={handleSendGif}
                                                    disabled={$uploadGifMutation.isPending}
                                                >
                                                    {#if $uploadGifMutation.isPending}
                                                        <div class="btn-spinner"></div>
                                                    {:else}
                                                        <Send size={14} />
                                                    {/if}
                                                </button>
                                            </div>
                                        {/if}
                                    </div>
                                {/each}
                            </div>
                        {/if}
                    </div>
                {/if}
                
                {#if $showPopularSection}
                    <div class="section">
                        <div class="section-header">
                            <h3 class="section-title">{$_('gif_picker.popular')}</h3>
                        </div>
                        {#if isLoading && allGifs.length === 0}
                            <div class="loader" in:fade>
                                <div class="spinner"></div>
                                <span>{$_('common.loading')}</span>
                            </div>
                        {:else if allGifs.length === 0 && !isLoading}
                            <div class="empty" in:fade>
                                <Image size={32} />
                                <p>{$_('gif_picker.no_gifs')}</p>
                    </div>
                {:else}
                    <div class="grid">
                        {#each allGifs as gif (gif.id)}
                            <div
                                class="item"
                                class:selected={selectedGif?.id === gif.id}
                                role="button" tabindex="0" on:keydown={(e) => handleGifKeydown(e, gif)} on:click={() => handleGifClick(gif)}
                                title={gif.title}
                            >
                                <img
                                    src={toAbsoluteMediaUrl(gif.preview_url ?? '')}
                                    alt={gif.title}
                                    loading="lazy"
                                />
                                {#if selectedGif?.id === gif.id}
                                    <div class="item-overlay" in:fade>
                                        <button
                                            class="send-btn"
                                            on:click={handleSendGif}
                                            disabled={$uploadGifMutation.isPending}
                                        >
                                            {#if $uploadGifMutation.isPending}
                                                <div class="btn-spinner"></div>
                                            {:else}
                                                <Send size={14} />
                                            {/if}
                                        </button>
                                    </div>
                                {/if}
                            </div>
                        {/each}
                    </div>
                    
                    {#if hasMore}
                        <button
                            class="load-more"
                            on:click={loadMore}
                            disabled={isLoadingMore || $currentQuery.isFetching}
                        >
                            {#if isLoadingMore}
                                <div class="btn-spinner small"></div>
                            {:else}
                                {$_('gif_picker.load_more')}
                            {/if}
                        </button>
                    {/if}
                {/if}
            </div>
                {:else if allGifs.length === 0 && !isLoading}
                    <div class="empty" in:fade>
                        {#if $showSearchResults}
                            <Image size={32} />
                            <p>{$_('gif_picker.no_results')}</p>
                            <button 
                                class="back-button" 
                                on:click={() => searchInput.set('')}
                            >
                                {$_('gif_picker.back_to_popular')}
                            </button>
                        {:else}
                            <Image size={32} />
                            <p>{$_('gif_picker.no_gifs')}</p>
                        {/if}
        </div>
                {:else}
                    <div class="grid">
                        {#each allGifs as gif (gif.id)}
                            <div
                                class="item"
                                class:selected={selectedGif?.id === gif.id}
                                role="button" tabindex="0" on:keydown={(e) => handleGifKeydown(e, gif)} on:click={() => handleGifClick(gif)}
                                title={gif.title}
                            >
                                <img
                                    src={toAbsoluteMediaUrl(gif.preview_url ?? '')}
                                    alt={gif.title}
                                    loading="lazy"
                                />
                                {#if selectedGif?.id === gif.id}
                                    <div class="item-overlay" in:fade>
                                        <button
                                            class="send-btn"
                                            on:click={handleSendGif}
                                            disabled={$uploadGifMutation.isPending}
                                        >
                                            {#if $uploadGifMutation.isPending}
                                                <div class="btn-spinner"></div>
                                            {:else}
                                                <Send size={14} />
    {/if}
                                        </button>
                                    </div>
                                {/if}
                            </div>
                        {/each}
                    </div>
                    
                    {#if hasMore}
                        <button
                            class="load-more"
                            on:click={loadMore}
                            disabled={isLoadingMore || $currentQuery.isFetching}
                        >
                            {#if isLoadingMore}
                                <div class="btn-spinner small"></div>
                            {:else}
                                {$_('gif_picker.load_more')}
                            {/if}
                        </button>
                    {/if}
                {/if}
            </div>
        </div>
        </Popover>
    {/if}
{/if}

<style>
    .gif-picker.desktop {
        width: 360px;
        max-height: 480px;
        background: var(--color-bg-elevated);
        border-radius: var(--radius-md);
        border: 1px solid var(--color-border);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .gif-picker-backdrop {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: var(--scrim);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding: 0;
    }

    .gif-picker.mobile {
        width: 100%;
        max-width: 100%;
        max-height: 85vh;
        background: var(--color-bg-elevated);
        border-radius: 20px 20px 0 0;
        box-shadow: 0 -4px 20px var(--shadow-color);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        position: relative;
    }

    .drag-handle {
        width: 40px;
        height: 4px;
        background: var(--color-border);
        border-radius: 2px;
        margin: 8px auto;
        flex-shrink: 0;
    }

    .picker-header {
        flex-shrink: 0;
        border-bottom: 1px solid var(--color-border);
        background: var(--color-bg);
    }

    .gif-picker.mobile .picker-header {
        border-bottom: none;
    }

    .header-content {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 16px;
    }

    .search {
        flex: 1;
        position: relative;
        display: flex;
        align-items: center;
    }

    .search-icon {
        position: absolute;
        left: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--color-text-muted);
        pointer-events: none;
        z-index: 1;
    }

    .gif-picker.mobile .search-input {
        padding: 12px;
        padding-left: 40px;
        font-size: 16px;
        border-radius: 12px;
        -webkit-appearance: none;
        appearance: none;
    }

    .gif-picker.desktop .search-input {
        padding: 10px;
        padding-left: 36px;
        font-size: 14px;
        border-radius: var(--radius-md);
    }

    .search-input {
        width: 100%;
        border: none;
        background: var(--color-bg);
        color: var(--color-text);
        outline: none;
        transition: all 0.2s ease;
    }

    .search-input::placeholder {
        color: var(--color-text-muted);
        text-overflow: ellipsis;
    }

    .gif-picker.mobile .clear-search {
        right: 12px;
        padding: 8px;
        border-radius: 8px;
    }

    .gif-picker.desktop .clear-search {
        right: 10px;
        padding: 6px;
        border-radius: var(--radius-sm);
    }

    .clear-search {
        position: absolute;
        background: none;
        border: none;
        color: var(--color-text-muted);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
        z-index: 1;
    }

    .gif-picker.mobile .close {
        padding: 12px;
        border-radius: 12px;
    }

    .gif-picker.desktop .close {
        padding: 8px;
        border-radius: var(--radius-md);
    }

    .close {
        background: none;
        border: none;
        color: var(--color-text-muted);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
        flex-shrink: 0;
    }

    .close:hover {
        color: var(--color-text);
        background: var(--overlay-hover);
        transform: scale(1.05);
    }

    .picker-content {
        flex: 1;
        overflow-y: auto;
    }

    .gif-picker.mobile .picker-content {
        padding: 16px;
        -webkit-overflow-scrolling: touch;
    }

    .gif-picker.desktop .picker-content {
        padding: 16px;
    }

    .section {
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin-bottom: 16px;
    }

    .gif-picker.mobile .section {
        gap: 16px;
        margin-bottom: 24px;
    }

    .section:last-child {
        margin-bottom: 0;
    }

    .section-header {
        padding-bottom: 8px;
        border-bottom: 1px solid var(--color-border);
    }

    .gif-picker.mobile .section-header {
        padding-bottom: 12px;
    }

    .section-title {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: var(--color-text-muted);
        text-transform: uppercase;
        letter-spacing: 0.5px;
    }

    .gif-picker.mobile .section-title {
        font-size: 16px;
    }

    .error {
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--color-danger);
        padding: 24px;
        text-align: center;
    }

    .gif-picker.mobile .error {
        padding: 32px;
        font-size: 16px;
    }

    .loader {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 40px;
        gap: 12px;
        color: var(--color-text-muted);
    }

    .gif-picker.mobile .loader {
        padding: 48px;
        gap: 16px;
        font-size: 16px;
    }

    .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 40px;
        gap: 12px;
        text-align: center;
        color: var(--color-text-muted);
    }

    .gif-picker.mobile .empty {
        padding: 48px;
        gap: 16px;
        font-size: 16px;
    }

    .back-button {
        margin-top: 8px;
        background: none;
        border: none;
        color: var(--color-accent);
        cursor: pointer;
        font-size: 14px;
        text-decoration: underline;
    }

    .gif-picker.mobile .back-button {
        margin-top: 12px;
        font-size: 16px;
        padding: 8px;
    }

    .gif-picker.desktop .grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
    }

    .gif-picker.mobile .grid {
        grid-template-columns: repeat(3, 1fr);
        gap: 12px;
    }

    .grid {
        display: grid;
    }

    @media (max-width: 480px) {
        .gif-picker.mobile .grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 10px;
        }
    }

    .item {
        position: relative;
        aspect-ratio: 1;
        border-radius: var(--radius-md);
        overflow: hidden;
        cursor: pointer;
        border: 2px solid transparent;
        transition: all 0.2s ease;
        background: var(--overlay-hover);
    }

    .gif-picker.mobile .item {
        border-radius: 12px;
    }

    .gif-picker.mobile .item:hover {
        transform: scale(1.02);
    }

    .item img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .item-overlay {
        position: absolute;
        inset: 0;
        background: var(--scrim);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .gif-picker.mobile .item-overlay {
        background: var(--scrim-strong);
    }

    .gif-picker.mobile .send-btn {
        border-radius: 12px;
        padding: 12px 20px;
        font-size: 16px;
    }

    .gif-picker.desktop .send-btn {
        border-radius: var(--radius-md);
        padding: 10px 18px;
        font-size: 14px;
    }

    .send-btn {
        background: var(--color-accent);
        color: white;
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        font-weight: 500;
        transition: all 0.2s ease;
    }

    .send-btn:hover:not(:disabled) {
        opacity: 0.9;
        transform: scale(1.05);
    }

    .send-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }

    .gif-picker.mobile .load-more {
        margin-top: 24px;
        padding: 16px;
        font-size: 16px;
        border-radius: 12px;
    }

    .gif-picker.desktop .load-more {
        margin-top: 20px;
        padding: 12px;
        font-size: 14px;
        border-radius: var(--radius-md);
    }

    .load-more {
        width: 100%;
        border: 1px solid var(--color-border);
        color: var(--color-text);
        cursor: pointer;
        font-weight: 500;
        transition: all 0.2s ease;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
    }

    .load-more:hover:not(:disabled) {
        background: var(--color-border);
        transform: translateY(-1px);
    }

    .gif-picker.mobile .load-more:hover:not(:disabled) {
        transform: translateY(-2px);
    }

    .load-more:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    .gif-picker.mobile .spinner {
        width: 28px;
        height: 28px;
        border: 3px solid var(--color-border);
        border-top: 3px solid var(--color-accent);
    }

    .gif-picker.desktop .spinner {
        width: 24px;
        height: 24px;
        border: 2px solid var(--color-border);
        border-top: 2px solid var(--color-accent);
    }

    .spinner {
        border-radius: 50%;
        animation: spin 1s linear infinite;
    }

    .gif-picker.mobile .btn-spinner {
        width: 18px;
        height: 18px;
        border: 2px solid var(--on-media-border);
        border-top: 2px solid var(--on-media-text);
    }

    .gif-picker.desktop .btn-spinner {
        width: 16px;
        height: 16px;
        border: 2px solid var(--on-media-border);
        border-top: 2px solid var(--on-media-text);
    }

    .btn-spinner {
        border-radius: 50%;
        animation: spin 1s linear infinite;
    }

    .btn-spinner.small {
        width: 12px;
        height: 12px;
        border-width: 1.5px;
    }

    .gif-picker.mobile .btn-spinner.small {
        width: 14px;
        height: 14px;
        border-width: 2px;
    }

    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }

    .gif-picker.mobile .picker-content::-webkit-scrollbar {
        width: 4px;
    }

    .gif-picker.desktop .picker-content::-webkit-scrollbar {
        width: 6px;
    }

    .picker-content::-webkit-scrollbar-track {
        background: transparent;
    }

    .gif-picker.mobile .picker-content::-webkit-scrollbar-thumb {
        background: var(--color-border);
        border-radius: 2px;
    }

    .gif-picker.desktop .picker-content::-webkit-scrollbar-thumb {
        background: var(--color-border);
        border-radius: 3px;
    }

    .picker-content::-webkit-scrollbar-thumb:hover {
        background: var(--color-text-muted);
    }

    @media (max-width: 480px) {
        .gif-picker.mobile .header-content {
            padding: 12px;
        }
        
        .gif-picker.mobile .picker-content {
            padding: 12px;
        }
    }
</style>
