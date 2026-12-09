<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { fade } from 'svelte/transition';
    import { Search, Image, X, Send } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import type { GifItem } from '$lib/types/models';
    import { toAbsoluteMediaUrl } from '$lib/media-cache';

    export let variant: 'desktop' | 'inline' = 'desktop';
    export let searchValue: string = '';
    export let showClose: boolean = true;
    export let showSearchResults: boolean = false;
    export let showPopularSection: boolean = false;
    export let error: string | null = null;
    export let isLoading: boolean = false;
    export let allGifs: GifItem[] = [];
    export let recentGifs: GifItem[] = [];
    export let recentIsLoading: boolean = false;
    export let showRecentGifs: boolean = false;
    export let selectedGif: GifItem | null = null;
    export let hasMore: boolean = false;
    export let isLoadingMore: boolean = false;
    export let isFetching: boolean = false;
    export let sending: boolean = false;

    const dispatch = createEventDispatcher<{
        gifClick: { gif: GifItem };
        send: void;
        loadMore: void;
        close: void;
    }>();

    function handleGifClick(gif: GifItem) {
        dispatch('gifClick', { gif });
    }

    function handleGifKeydown(event: KeyboardEvent, gif: GifItem) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleGifClick(gif);
        }
    }
</script>

<div
    class="gif-picker-body"
    class:desktop={variant === 'desktop'}
    class:mobile={variant === 'inline'}
    class:inline={variant === 'inline'}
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
                bind:value={searchValue}
            />
            {#if searchValue}
                <button
                    type="button"
                    class="clear-search"
                    aria-label={$_('common.close')}
                    on:click={() => (searchValue = '')}
                >
                    <X size={16} />
                </button>
            {/if}
        </div>
        {#if showClose}
            <button
                type="button"
                class="close"
                on:click={() => dispatch('close')}
                title={$_('common.close')}
                aria-label={$_('common.close')}
            >
                <X size={20} />
            </button>
        {/if}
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
        {:else if showRecentGifs && !showSearchResults}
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
                                    src={toAbsoluteMediaUrl(gif.preview_url)}
                                    alt={gif.title}
                                    loading="lazy"
                                />
                                {#if selectedGif?.id === gif.id}
                                    <div class="item-overlay" in:fade>
                                        <button
                                            type="button"
                                            class="send-btn"
                                            on:click|stopPropagation={() => dispatch('send')}
                                            disabled={sending}
                                        >
                                            {#if sending}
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

        {#if showPopularSection}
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
                                    src={toAbsoluteMediaUrl(gif.preview_url)}
                                    alt={gif.title}
                                    loading="lazy"
                                />
                                {#if selectedGif?.id === gif.id}
                                    <div class="item-overlay" in:fade>
                                        <button
                                            type="button"
                                            class="send-btn"
                                            on:click|stopPropagation={() => dispatch('send')}
                                            disabled={sending}
                                        >
                                            {#if sending}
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
                            type="button"
                            class="load-more"
                            on:click={() => dispatch('loadMore')}
                            disabled={isLoadingMore || isFetching}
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
                {#if showSearchResults}
                    <Image size={32} />
                    <p>{$_('gif_picker.no_results')}</p>
                    <button
                        type="button"
                        class="back-button"
                        on:click={() => (searchValue = '')}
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
                            src={toAbsoluteMediaUrl(gif.preview_url)}
                            alt={gif.title}
                            loading="lazy"
                        />
                        {#if selectedGif?.id === gif.id}
                            <div class="item-overlay" in:fade>
                                <button
                                    type="button"
                                    class="send-btn"
                                    on:click|stopPropagation={() => dispatch('send')}
                                    disabled={sending}
                                >
                                    {#if sending}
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
                    type="button"
                    class="load-more"
                    on:click={() => dispatch('loadMore')}
                    disabled={isLoadingMore || isFetching}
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

<style>
    .gif-picker-body {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        overflow: hidden;
    }

    .picker-header {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
        border-bottom: 1px solid var(--color-border);
        background: var(--color-bg);
        padding: 10px 12px;
    }

    .gif-picker-body.mobile .picker-header {
        border-bottom: none;
        padding: 12px 16px 4px;
    }

    .search {
        flex: 1;
        position: relative;
        display: flex;
        align-items: center;
        min-width: 0;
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

    .gif-picker-body.mobile .search-input {
        padding: 12px;
        padding-left: 40px;
        font-size: 16px;
        border-radius: 12px;
        -webkit-appearance: none;
        appearance: none;
    }

    .gif-picker-body.desktop .search-input {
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
        transition: background-color 0.2s ease;
    }

    .search-input::placeholder {
        color: var(--color-text-muted);
        text-overflow: ellipsis;
    }

    .gif-picker-body.mobile .clear-search {
        right: 12px;
        padding: 8px;
        border-radius: 8px;
    }

    .gif-picker-body.desktop .clear-search {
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
        transition: background-color 0.2s, color 0.2s;
        z-index: 1;
    }

    .gif-picker-body.mobile .close {
        padding: 12px;
        border-radius: 12px;
    }

    .gif-picker-body.desktop .close {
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
        transition: background-color 0.2s, color 0.2s, transform 0.2s;
        flex-shrink: 0;
    }

    .close:hover {
        color: var(--color-text);
        background: var(--overlay-hover);
        transform: scale(1.05);
    }

    .picker-content {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
    }

    .gif-picker-body.mobile .picker-content {
        padding: 16px;
        -webkit-overflow-scrolling: touch;
    }

    .gif-picker-body.desktop .picker-content {
        padding: 16px;
    }

    .section {
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin-bottom: 16px;
    }

    .gif-picker-body.mobile .section {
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

    .gif-picker-body.mobile .section-header {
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

    .gif-picker-body.mobile .section-title {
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

    .gif-picker-body.mobile .error {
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

    .gif-picker-body.mobile .loader {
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

    .gif-picker-body.mobile .empty {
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

    .gif-picker-body.mobile .back-button {
        margin-top: 12px;
        font-size: 16px;
        padding: 8px;
    }

    .gif-picker-body.desktop .grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
    }

    .gif-picker-body.mobile .grid {
        grid-template-columns: repeat(3, 1fr);
        gap: 12px;
    }

    .grid {
        display: grid;
    }

    @media (max-width: 480px) {
        .gif-picker-body.mobile .grid {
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
        transition: border-color 0.2s ease, transform 0.2s ease;
        background: var(--overlay-hover);
    }

    .gif-picker-body.mobile .item {
        border-radius: 12px;
    }

    .gif-picker-body.mobile .item:hover {
        transform: scale(1.02);
    }

    .item.selected {
        border-color: var(--color-accent);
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

    .gif-picker-body.mobile .item-overlay {
        background: var(--scrim-strong);
    }

    .gif-picker-body.mobile .send-btn {
        border-radius: 12px;
        padding: 12px 20px;
        font-size: 16px;
    }

    .gif-picker-body.desktop .send-btn {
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
        transition: opacity 0.2s ease, transform 0.2s ease;
    }

    .send-btn:hover:not(:disabled) {
        opacity: 0.9;
        transform: scale(1.05);
    }

    .send-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }

    .gif-picker-body.mobile .load-more {
        margin-top: 24px;
        padding: 16px;
        font-size: 16px;
        border-radius: 12px;
    }

    .gif-picker-body.desktop .load-more {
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
        transition: background-color 0.2s ease, transform 0.2s ease;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        background: transparent;
    }

    .load-more:hover:not(:disabled) {
        background: var(--color-border);
        transform: translateY(-1px);
    }

    .load-more:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }

    .gif-picker-body.mobile .spinner {
        width: 28px;
        height: 28px;
        border: 3px solid var(--color-border);
        border-top: 3px solid var(--color-accent);
    }

    .gif-picker-body.desktop .spinner {
        width: 24px;
        height: 24px;
        border: 2px solid var(--color-border);
        border-top: 2px solid var(--color-accent);
    }

    .spinner {
        border-radius: 50%;
        animation: spin 1s linear infinite;
    }

    .gif-picker-body.mobile .btn-spinner {
        width: 18px;
        height: 18px;
        border: 2px solid var(--on-media-border);
        border-top: 2px solid var(--on-media-text);
    }

    .gif-picker-body.desktop .btn-spinner {
        width: 16px;
        height: 16px;
        border: 2px solid var(--on-media-border);
        border-top: 2px solid var(--on-media-text);
    }

    .btn-spinner {
        animation: spin 1s linear infinite;
        border-radius: 50%;
    }

    .btn-spinner.small {
        width: 12px;
        height: 12px;
        border-width: 1.5px;
    }

    .gif-picker-body.mobile .btn-spinner.small {
        width: 14px;
        height: 14px;
        border-width: 2px;
    }

    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }

    .gif-picker-body.mobile .picker-content::-webkit-scrollbar {
        width: 4px;
    }

    .gif-picker-body.desktop .picker-content::-webkit-scrollbar {
        width: 6px;
    }

    .picker-content::-webkit-scrollbar-track {
        background: transparent;
    }

    .gif-picker-body.mobile .picker-content::-webkit-scrollbar-thumb {
        background: var(--color-border);
        border-radius: 2px;
    }

    .gif-picker-body.desktop .picker-content::-webkit-scrollbar-thumb {
        background: var(--color-border);
        border-radius: 3px;
    }

    .picker-content::-webkit-scrollbar-thumb:hover {
        background: var(--color-text-muted);
    }

    @media (max-width: 480px) {
        .gif-picker-body.mobile .picker-header {
            padding: 12px;
        }

        .gif-picker-body.mobile .picker-content {
            padding: 12px;
        }
    }
</style>
