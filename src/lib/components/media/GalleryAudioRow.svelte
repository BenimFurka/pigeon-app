<script lang="ts">
    import { createEventDispatcher, onMount } from 'svelte';
    import { Music } from 'lucide-svelte';
    import type { GalleryMediaItem } from '$lib/utils/gallery';
    import { galleryThumbnailUri } from '$lib/utils/gallery';

    export let item: GalleryMediaItem;
    export let selected: boolean = false;

    const dispatch = createEventDispatcher<{ toggle: GalleryMediaItem }>();

    // icon stays for tracks without a cover.
    let coverUrl: string | null = null;
    onMount(async () => {
        coverUrl = await galleryThumbnailUri(item.uri, 128);
    });

    function formatDuration(ms?: number): string {
        if (!ms || ms <= 0) return '';
        const totalSec = Math.round(ms / 1000);
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }
</script>

<button
    type="button"
    class="audio-row"
    class:selected
    on:click={() => dispatch('toggle', item)}
>
    <span class="audio-icon" aria-hidden="true">
        {#if coverUrl}
            <img src={coverUrl} alt="" loading="lazy" on:error={() => (coverUrl = null)} />
        {:else}
            <Music size={18} />
        {/if}
    </span>
    <span class="audio-meta">
        <span class="audio-title">{item.artist || item.name}</span>
        <span class="audio-sub">
            {#if item.artist}{item.name}{/if}
            {#if item.artist && item.duration} • {/if}
            {formatDuration(item.duration)}
        </span>
    </span>
    <span class="selection-badge" class:selected aria-hidden="true">
        {#if selected}
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>
        {/if}
    </span>
</button>

<style>
    .audio-row {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 10px 8px;
        border: none;
        border-bottom: 1px solid var(--color-border);
        background: transparent;
        color: var(--color-text);
        text-align: left;
        cursor: pointer;
    }

    .audio-row:last-child {
        border-bottom: none;
    }

    .audio-row.selected {
        background: var(--color-accent-soft);
    }

    .audio-icon {
        width: 34px;
        height: 34px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--overlay-subtle);
        color: var(--color-accent);
        flex-shrink: 0;
        overflow: hidden;
    }

    .audio-icon img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .audio-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .audio-title,
    .audio-sub {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .audio-title {
        font-size: 14px;
        font-weight: 600;
    }

    .audio-sub {
        font-size: 12px;
        color: var(--color-text-muted);
    }

    .selection-badge {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid var(--color-border);
        background: var(--color-bg-elevated);
        color: var(--color-button-text);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        box-sizing: border-box;
    }

    .selection-badge.selected {
        background: var(--color-accent);
        border-color: var(--color-accent);
    }
</style>
