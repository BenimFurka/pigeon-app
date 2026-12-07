<script lang="ts">
    import { onMount, onDestroy, createEventDispatcher } from 'svelte';
    import { Music, Image as ImageIcon, Film } from 'lucide-svelte';
    import type { GalleryMediaItem } from '$lib/utils/gallery';
    import { galleryThumbnailUri } from '$lib/utils/gallery';

    export let item: GalleryMediaItem;
    export let selected: boolean = false;
    export let kind: 'media' | 'audio' = 'media';

    const dispatch = createEventDispatcher<{ toggle: GalleryMediaItem }>();

    let thumbUrl: string | null = null;
    let el: HTMLDivElement | undefined;
    let observer: IntersectionObserver | null = null;
    let loaded = false;

    function isVideo(): boolean {
        return (item.mime || '').startsWith('video/');
    }

    function fallbackIcon() {
        if (kind === 'audio') return Music;
        return isVideo() ? Film : ImageIcon;
    }

    function formatDuration(ms?: number): string {
        if (!ms || ms <= 0) return '';
        const totalSec = Math.round(ms / 1000);
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    async function loadThumb() {
        if (loaded) return;
        loaded = true;
        const url = await galleryThumbnailUri(item.uri, 256);
        if (url) thumbUrl = url;
    }

    onMount(() => {
        if (typeof IntersectionObserver === 'undefined') {
            loadThumb();
            return;
        }
        observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    observer?.disconnect();
                    observer = null;
                    loadThumb();
                }
            },
            { rootMargin: '300px' }
        );
        if (el) observer.observe(el);
    });

    onDestroy(() => {
        observer?.disconnect();
    });
</script>

<div
    class="gallery-cell"
    class:selected
    class:audio={kind === 'audio'}
    bind:this={el}
    role="button"
    tabindex="0"
    on:click={() => dispatch('toggle', item)}
    on:keydown={(e) => e.key === 'Enter' && dispatch('toggle', item)}
>
    <div class="thumb">
        {#if thumbUrl}
            <img src={thumbUrl} alt={item.name} loading="lazy" />
        {:else}
            {@const Icon = fallbackIcon()}
            <Icon size={28} class="placeholder-icon" />
        {/if}
        {#if kind === 'audio' && item.artist}
            <div class="artist">{item.artist}</div>
        {/if}
        {#if item.duration}
            <div class="duration">{formatDuration(item.duration)}</div>
        {/if}
        <div class="selection-badge" class:selected aria-hidden="true">
            {#if selected}
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>
            {/if}
        </div>
    </div>
    {#if kind === 'audio'}
        <div class="name" title={item.name}>{item.name}</div>
    {/if}
</div>

<style>
    .gallery-cell {
        position: relative;
        min-width: 0;
        border-radius: 8px;
        overflow: hidden;
        cursor: pointer;
        background: var(--color-bg-elevated);
        border: 2px solid transparent;
        transition: border-color 0.15s;
    }

    .gallery-cell.selected {
        border-color: var(--color-accent);
    }

    .thumb {
        position: relative;
        width: 100%;
        aspect-ratio: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--overlay-subtle);
        overflow: hidden;
    }

    .thumb img {
        width: 100%;
        max-width: 100%;
        height: 100%;
        object-fit: cover;
    }

    :global(.placeholder-icon) {
        color: var(--color-text-muted);
        opacity: 0.6;
    }

    .artist,
    .duration {
        position: absolute;
        bottom: 6px;
        font-size: 10px;
        color: var(--on-media-text);
        background: var(--scrim);
        border-radius: 4px;
        padding: 2px 5px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .artist {
        left: 6px;
        max-width: 65%;
    }

    .duration {
        right: 6px;
        width: fit-content;
    }

    .selection-badge {
        position: absolute;
        top: 6px;
        right: 6px;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid var(--on-media-text);
        background: var(--scrim);
        color: var(--on-media-text);
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
    }

    .selection-badge.selected {
        background: var(--color-accent);
        border-color: var(--color-accent);
        color: var(--color-button-text);
    }

    .name {
        font-size: 11px;
        color: var(--color-text);
        padding: 6px 6px 8px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: center;
    }
</style>
