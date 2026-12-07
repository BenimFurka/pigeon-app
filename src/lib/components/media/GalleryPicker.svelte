<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount } from 'svelte';
    import { fade } from 'svelte/transition';
    import { modalStack, modalStackActions, LAYER_BASE, type ModalEntry } from '$lib/stores/modalStack';
    import { X, Check, Images, Music, FileText, Loader2 } from 'lucide-svelte';
    import { _, format } from 'svelte-i18n';
    import { describeError } from '$lib/errors';
    import GalleryCell from './GalleryCell.svelte';
    import {
        listGalleryMedia,
        checkGalleryPermissions,
        requestGalleryPermissions,
        readGalleryFile,
        clearGalleryThumbnailCache,
        type GalleryKind,
        type GalleryMediaItem,
    } from '$lib/utils/gallery';

    export let open: boolean = false;

    const dispatch = createEventDispatcher<{
        close: void;
        files: File[];
    }>();

    const PAGE_SIZE = 60;

    let tab: GalleryKind = 'media';
    let items: GalleryMediaItem[] = [];
    let loading = false;
    let loadingMore = false;
    let hasMore = true;
    let offset = 0;
    let permissions = { media: false, audio: false };
    let permsChecked = false;
    let selected = new Map<string, GalleryMediaItem>();
    let error: string | null = null;
    let reading = false;
    let initialized = false;

    let scrollEl: HTMLDivElement | undefined;
    let fileInput: HTMLInputElement;

    $: needsPermission = permsChecked && !permissions[tab];
    $: selectedCount = selected.size;

    async function refreshPermissions() {
        permissions = await checkGalleryPermissions();
        permsChecked = true;
    }

    async function loadPage(append: boolean) {
        if (loading || loadingMore) return;
        if (!append) {
            loading = true;
            items = [];
            offset = 0;
            hasMore = true;
            selected = new Map();
        } else {
            loadingMore = true;
        }
        error = null;
        try {
            const page = await listGalleryMedia(tab, offset, PAGE_SIZE);
            items = append ? [...items, ...page] : page;
            offset += page.length;
            hasMore = page.length === PAGE_SIZE;
        } catch (e) {
            error = describeError(e);
            hasMore = false;
        } finally {
            loading = false;
            loadingMore = false;
        }
    }

    async function switchTab(next: GalleryKind) {
        if (next === tab) return;
        tab = next;
        await refreshPermissions();
        if (permissions[next]) {
            loadPage(false);
        }
    }

    async function handleAllow() {
        error = null;
        try {
            permissions = await requestGalleryPermissions([tab]);
        } catch (e) {
            error = describeError(e);
            return;
        }
        if (permissions[tab]) {
            loadPage(false);
        }
    }

    function handleScroll() {
        const el = scrollEl;
        if (!el || loading || loadingMore || !hasMore) return;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
            loadPage(true);
        }
    }

    function handleCellToggle(item: GalleryMediaItem) {
        const next = new Map(selected);
        if (next.has(item.uri)) {
            next.delete(item.uri);
        } else {
            next.set(item.uri, item);
        }
        selected = next;
    }

    async function handleAttach() {
        if (reading || selected.size === 0) return;
        reading = true;
        error = null;
        const files: File[] = [];
        try {
            for (const item of selected.values()) {
                files.push(await readGalleryFile(item));
            }
        } catch (e) {
            error = describeError(e);
            reading = false;
            return;
        }
        reading = false;
        dispatch('files', files);
        handleClose();
    }

    function handleFilePicked(event: Event) {
        const target = event.target as HTMLInputElement;
        if (target.files && target.files.length > 0) {
            dispatch('files', Array.from(target.files));
            target.value = '';
            handleClose();
        }
    }

    function handleClose() {
        dispatch('close');
    }

    let entry: ModalEntry | null = null;
    $: isTop = entry !== null && $modalStack.length > 0 && $modalStack[$modalStack.length - 1].id === entry.id;
    $: zIndex =
        entry !== null
            ? ($modalStack.find((e) => e.id === entry?.id)?.zIndex ?? LAYER_BASE.modal)
            : LAYER_BASE.modal;

    $: if (open && !entry) {
        entry = modalStackActions.open('modal');
    } else if (!open && entry) {
        modalStackActions.close(entry.id);
        entry = null;
    }

    function handleKeydown(event: KeyboardEvent) {
        if (!open || event.key !== 'Escape' || !isTop) return;
        event.preventDefault();
        event.stopPropagation();
        handleClose();
    }

    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
        return () => window.removeEventListener('keydown', handleKeydown);
    });

    $: if (open && !initialized) {
        initialized = true;
        tab = 'media';
        (async () => {
            await refreshPermissions();
            if (permissions.media) {
                loadPage(false);
            }
        })();
    }
    $: if (!open && initialized) {
        initialized = false;
        items = [];
        selected = new Map();
        hasMore = true;
        offset = 0;
        permsChecked = false;
        clearGalleryThumbnailCache();
    }

    onDestroy(() => {
        if (entry) modalStackActions.close(entry.id);
        clearGalleryThumbnailCache();
    });
</script>

{#if open}
    <div class="sheet-backdrop" style={`z-index: ${zIndex};`} transition:fade={{ duration: 150 }} on:click={handleClose} role="presentation"></div>
    <div class="sheet" style={`z-index: ${zIndex + 1};`} role="dialog" aria-label={$_('gallery.title')}>
        <div class="sheet-handle"></div>
        <div class="sheet-header">
            <div class="tabs">
                <button
                    type="button"
                    class="tab"
                    class:active={tab === 'media'}
                    on:click={() => switchTab('media')}
                >
                    <Images size={16} />
                    <span>{$_('gallery.media')}</span>
                </button>
                <button
                    type="button"
                    class="tab"
                    class:active={tab === 'audio'}
                    on:click={() => switchTab('audio')}
                >
                    <Music size={16} />
                    <span>{$_('gallery.audio')}</span>
                </button>
                <button
                    type="button"
                    class="tab"
                    on:click={() => fileInput.click()}
                >
                    <FileText size={16} />
                    <span>{$_('gallery.files')}</span>
                </button>
            </div>
            <button type="button" class="close-btn" on:click={handleClose} aria-label={$_('common.close')}>
                <X size={20} />
            </button>
        </div>

        <div class="sheet-body" bind:this={scrollEl} on:scroll={handleScroll}>
            {#if error}
                <div class="error">{error}</div>
            {/if}

            {#if needsPermission}
                <div class="permission-prompt">
                    <p>{$_('gallery.permission_needed')}</p>
                    <button type="button" class="allow-btn" on:click={handleAllow}>
                        {$_('gallery.allow_access')}
                    </button>
                </div>
            {:else if !permsChecked || (loading && items.length === 0)}
                <div class="loading">
                    <Loader2 size={28} class="spin" />
                </div>
            {:else if items.length === 0 && !loading}
                <div class="empty">
                    <Images size={40} class="empty-icon" />
                    <p>{$_('gallery.empty')}</p>
                </div>
            {:else}
                <div class="grid">
                    {#each items as item (item.uri)}
                        <GalleryCell
                            {item}
                            kind={tab}
                            selected={selected.has(item.uri)}
                            on:toggle={(e) => handleCellToggle(e.detail)}
                        />
                    {/each}
                </div>
                {#if loadingMore}
                    <div class="loading more">
                        <Loader2 size={22} class="spin" />
                    </div>
                {/if}
            {/if}
        </div>

        <div class="sheet-footer">
            <button
                type="button"
                class="attach-btn"
                disabled={selectedCount === 0 || reading}
                on:click={handleAttach}
            >
                {#if reading}
                    <Loader2 size={16} class="spin" />
                {:else}
                    <Check size={16} />
                {/if}
                <span>
                    {#if selectedCount > 0}
                        {$format('gallery.attach_count', { values: { count: selectedCount } })}
                    {:else}
                        {$_('gallery.attach')}
                    {/if}
                </span>
            </button>
        </div>

        <input
            type="file"
            bind:this={fileInput}
            on:change={handleFilePicked}
            multiple
            style="display: none;"
        />
    </div>
{/if}

<style>
    .sheet-backdrop {
        position: fixed;
        inset: 0;
        background: var(--scrim-strong);
    }

    .sheet {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
        max-height: 82vh;
        display: flex;
        flex-direction: column;
        background: var(--color-bg-elevated);
        border-radius: 16px 16px 0 0;
        box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.35);
        animation: slide-up 0.2s ease-out;
    }

    @keyframes slide-up {
        from {
            transform: translateY(100%);
        }
        to {
            transform: translateY(0);
        }
    }

    .sheet-handle {
        width: 40px;
        height: 4px;
        border-radius: 2px;
        background: var(--color-border);
        margin: 8px auto 4px;
        flex-shrink: 0;
    }

    .sheet-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 12px 10px;
        gap: 8px;
        flex-shrink: 0;
    }

    .tabs {
        display: flex;
        gap: 6px;
        flex: 1;
    }

    .tab {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border: none;
        border-radius: 20px;
        background: var(--overlay-subtle);
        color: var(--color-text-muted);
        font-size: 14px;
        cursor: pointer;
        transition: background 0.15s, color 0.15s;
    }

    .tab.active {
        background: var(--color-accent);
        color: var(--color-text);
    }

    .close-btn {
        border: none;
        background: transparent;
        color: var(--color-text-muted);
        padding: 8px;
        cursor: pointer;
        display: flex;
        align-items: center;
    }

    .sheet-body {
        flex: 1;
        overflow-y: auto;
        padding: 4px 12px 12px;
        min-height: 200px;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
    }

    .error {
        color: var(--color-danger);
        background: var(--color-danger-soft);
        padding: 10px;
        border-radius: 8px;
        margin-bottom: 10px;
        font-size: 14px;
    }

    .loading {
        display: flex;
        justify-content: center;
        padding: 48px 0;
    }

    .loading.more {
        padding: 16px 0;
    }

    .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 48px 0;
        color: var(--color-text-muted);
    }

    :global(.empty-icon) {
        opacity: 0.5;
    }

    .permission-prompt {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        padding: 48px 16px;
        text-align: center;
        color: var(--color-text);
    }

    .allow-btn {
        background: var(--color-accent);
        color: var(--color-text);
        border: none;
        border-radius: 8px;
        padding: 12px 28px;
        font-size: 15px;
        cursor: pointer;
    }

    .sheet-footer {
        padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
        border-top: 1px solid var(--color-border);
        flex-shrink: 0;
    }

    .attach-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 13px;
        border: none;
        border-radius: 10px;
        background: var(--color-accent);
        color: var(--color-text);
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
    }

    .attach-btn:disabled {
        opacity: 0.5;
        cursor: default;
    }

    :global(.spin) {
        animation: spin 1s linear infinite;
    }

    @keyframes spin {
        to {
            transform: rotate(360deg);
        }
    }
</style>
