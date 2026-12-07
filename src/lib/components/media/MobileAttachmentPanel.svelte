<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount } from 'svelte';
    import { X, Images, Music, FileText, Loader2, Plus, Film, Image as ImageIcon, ChevronDown, ChevronUp, Paperclip } from 'lucide-svelte';
    import { _, format } from 'svelte-i18n';
    import { describeError } from '$lib/errors';
    import GalleryCell from './GalleryCell.svelte';
    import GalleryAudioRow from './GalleryAudioRow.svelte';
    import {
        listGalleryMedia,
        checkGalleryPermissions,
        requestGalleryPermissions,
        clearGalleryThumbnailCache,
        type GalleryKind,
        type GalleryMediaItem,
    } from '$lib/utils/gallery';
    import { formatFileSize } from '$lib/utils/media';
    import { ALL_PERMISSIONS, hasPermission, permissionForFile } from '$lib/utils/permissions';

    type PanelTab = GalleryKind | 'files';

    export let allowedPermissions: number = ALL_PERMISSIONS;
    export let initialMedia: GalleryMediaItem[] = [];
    export let initialFiles: File[] = [];
    export let initialTab: PanelTab | undefined = undefined;
    export let collapsible: boolean = false;

    const dispatch = createEventDispatcher<{
        close: void;
        selection: { media: GalleryMediaItem[]; files: File[] };
    }>();

    const PAGE_SIZE = 60;
    const MAX_FILE_SIZE = 10 * 1024 * 1024;

    let tab: PanelTab = 'media';
    let items: GalleryMediaItem[] = [];
    let loading = false;
    let loadingMore = false;
    let hasMore = true;
    let offset = 0;
    let permissions = { media: false, audio: false };
    let permsChecked = false;
    let selectedMedia = new Map<string, GalleryMediaItem>();
    let selectedFiles: File[] = [];
    let collapsed = false;
    let error: string | null = null;

    let scrollEl: HTMLDivElement | undefined;
    let fileInput: HTMLInputElement;

    $: selectedCount = selectedMedia.size + selectedFiles.length;
    $: needsPermission = tab !== 'files' && permsChecked && !permissions[tab];

    async function refreshPermissions() {
        permissions = await checkGalleryPermissions();
        permsChecked = true;
    }

    function emitSelection() {
        dispatch('selection', {
            media: Array.from(selectedMedia.values()),
            files: selectedFiles,
        });
    }

    async function loadPage(append: boolean) {
        if (loading || loadingMore || tab === 'files') return;
        if (!append) {
            loading = true;
            items = [];
            offset = 0;
            hasMore = true;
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

    async function switchTab(next: PanelTab) {
        if (next === tab) return;
        tab = next;
        if (next === 'files') return;
        await refreshPermissions();
        if (permissions[next]) {
            loadPage(false);
        }
    }

    async function handleAllow() {
        if (tab === 'files') return;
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
        if (!el || loading || loadingMore || !hasMore || tab === 'files') return;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
            loadPage(true);
        }
    }

    function handleCellToggle(item: GalleryMediaItem) {
        const next = new Map(selectedMedia);
        if (next.has(item.uri)) {
            next.delete(item.uri);
        } else {
            next.set(item.uri, item);
        }
        selectedMedia = next;
        emitSelection();
    }

    function fileKey(file: File): string {
        return `${file.name}:${file.size}:${file.lastModified}`;
    }

    function addFiles(newFiles: File[]) {
        const accepted: File[] = [];
        for (const file of newFiles) {
            if (file.size > MAX_FILE_SIZE) {
                error = $format('attachments.file_too_large', { values: { fileName: file.name, maxSize: '10MB' } });
                continue;
            }
            if (!hasPermission(allowedPermissions, permissionForFile(file))) {
                error = $_('attachments.no_permission');
                continue;
            }
            accepted.push(file);
        }
        if (accepted.length > 0) {
            selectedFiles = [...selectedFiles, ...accepted];
            error = null;
            emitSelection();
        }
    }

    function handleFilePicked(event: Event) {
        const target = event.target as HTMLInputElement;
        if (target.files && target.files.length > 0) {
            addFiles(Array.from(target.files));
        }
        target.value = '';
    }

    function removeFile(index: number) {
        selectedFiles = selectedFiles.filter((_, i) => i !== index);
        emitSelection();
    }

    function fileIcon(file: File) {
        const type = file.type || '';
        if (type.startsWith('image/')) return ImageIcon;
        if (type.startsWith('video/')) return Film;
        if (type.startsWith('audio/')) return Music;
        return FileText;
    }

    function handleClose() {
        dispatch('close');
    }

    onMount(() => {
        tab = initialTab ?? 'media';
        selectedMedia = new Map(initialMedia.map((item) => [item.uri, item]));
        if (initialFiles.length > 0) {
            addFiles(initialFiles);
        }
        if (tab === 'files') return;
        (async () => {
            await refreshPermissions();
            if (permissions[tab]) {
                loadPage(false);
            }
        })();
    });

    onDestroy(() => {
        clearGalleryThumbnailCache();
    });
</script>

<div class="mobile-attach-panel" class:collapsed role="dialog" aria-label={$_('gallery.title')}>
    {#if collapsed}
        <div class="collapsed-bar">
            <Paperclip size={16} />
            <span class="collapsed-text">
                {#if selectedCount > 0}
                    {$format('gallery.selected_count', { values: { count: selectedCount } })}
                {:else}
                    {$_('pending_attachments.title')}
                {/if}
            </span>
            <button
                type="button"
                class="collapse-btn"
                on:click={() => (collapsed = false)}
                aria-label={$_('gallery.expand')}
                title={$_('gallery.expand')}
            >
                <ChevronUp size={18} />
            </button>
            <button type="button" class="close-btn" on:click={handleClose} aria-label={$_('common.close')}>
                <X size={18} />
            </button>
        </div>
    {:else}
    <div class="panel-header">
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
                class:active={tab === 'files'}
                on:click={() => switchTab('files')}
            >
                <FileText size={16} />
                <span>{$_('gallery.files')}</span>
            </button>
        </div>
        <div class="header-side">
            {#if selectedCount > 0}
                <span class="selected-count">
                    {$format('gallery.selected_count', { values: { count: selectedCount } })}
                </span>
            {/if}
            {#if collapsible}
                <button
                    type="button"
                    class="collapse-btn"
                    on:click={() => (collapsed = true)}
                    aria-label={$_('gallery.collapse')}
                    title={$_('gallery.collapse')}
                >
                    <ChevronDown size={18} />
                </button>
            {/if}
            <button type="button" class="close-btn" on:click={handleClose} aria-label={$_('common.close')}>
                <X size={20} />
            </button>
        </div>
    </div>

    <div class="panel-body" bind:this={scrollEl} on:scroll={handleScroll}>
        {#if error}
            <div class="error">{error}</div>
        {/if}

        {#if tab === 'files'}
            <div class="files-list">
                {#each selectedFiles as file, index (fileKey(file))}
                    {@const Icon = fileIcon(file)}
                    <div class="file-row">
                        <span class="file-icon"><Icon size={18} /></span>
                        <span class="file-meta">
                            <span class="file-name" title={file.name}>{file.name}</span>
                            <span class="file-size">{formatFileSize(file.size)}</span>
                        </span>
                        <button
                            type="button"
                            class="file-remove"
                            on:click={() => removeFile(index)}
                            aria-label={$_('common.remove')}
                        >
                            <X size={16} />
                        </button>
                    </div>
                {/each}
                {#if selectedFiles.length === 0}
                    <div class="files-empty">{$_('gallery.files_empty')}</div>
                {/if}
                <button type="button" class="add-more-row" on:click={() => fileInput.click()}>
                    <span class="add-more-icon"><Plus size={18} /></span>
                    <span>{$_('attachments.add_more_files')}</span>
                </button>
            </div>
        {:else if needsPermission}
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
        {:else if tab === 'audio'}
            <div class="audio-list">
                {#each items as item (item.uri)}
                    <GalleryAudioRow
                        {item}
                        selected={selectedMedia.has(item.uri)}
                        on:toggle={(e) => handleCellToggle(e.detail)}
                    />
                {/each}
            </div>
            {#if loadingMore}
                <div class="loading more">
                    <Loader2 size={22} class="spin" />
                </div>
            {/if}
        {:else}
            <div class="grid">
                {#each items as item (item.uri)}
                    <GalleryCell
                        {item}
                        kind={tab}
                        selected={selectedMedia.has(item.uri)}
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
    {/if}

    <input
        type="file"
        bind:this={fileInput}
        on:change={handleFilePicked}
        multiple
        style="display: none;"
    />
</div>

<style>
    .mobile-attach-panel {
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
        height: min(52vh, 420px);
        min-height: 0;
        display: flex;
        flex-direction: column;
        background: var(--color-bg-elevated);
        border-top: 1px solid var(--color-border);
        border-radius: 16px 16px 0 0;
        box-shadow: 0 -8px 30px rgba(0, 0, 0, 0.25);
        animation: panel-in 0.18s ease-out;
        flex: 0 1 auto;
    }

    @media (max-height: 620px) {
        .mobile-attach-panel:not(.collapsed) {
            height: 38vh;
        }
    }

    @keyframes panel-in {
        from {
            transform: translateY(12px);
            opacity: 0.6;
        }
        to {
            transform: translateY(0);
            opacity: 1;
        }
    }

    .mobile-attach-panel.collapsed {
        height: auto;
        min-height: 0;
        max-height: none;
    }

    .collapsed-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
    }

    :global(.collapsed-bar > svg) {
        color: var(--color-accent);
        flex-shrink: 0;
    }

    .collapsed-text {
        flex: 1;
        min-width: 0;
        font-size: 14px;
        color: var(--color-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .collapse-btn {
        border: none;
        background: transparent;
        color: var(--color-text-muted);
        padding: 8px;
        cursor: pointer;
        display: flex;
        align-items: center;
        flex-shrink: 0;
    }

    .panel-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px 10px;
        gap: 8px;
        flex-shrink: 0;
    }

    .tabs {
        display: flex;
        gap: 6px;
        flex: 1;
        min-width: 0;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .tabs::-webkit-scrollbar {
        display: none;
    }

    .tab {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 12px;
        border: none;
        border-radius: 20px;
        background: var(--overlay-subtle);
        color: var(--color-text-muted);
        font-size: 13px;
        cursor: pointer;
        transition: background 0.15s, color 0.15s;
        white-space: nowrap;
    }

    .tab.active {
        background: var(--color-accent);
        color: var(--color-button-text);
    }

    .header-side {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
    }

    .selected-count {
        font-size: 12px;
        color: var(--color-text-muted);
        white-space: nowrap;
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

    .panel-body {
        flex: 1;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 4px 12px 12px;
        min-height: 0;
    }

    .grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
    }

    .audio-list {
        display: flex;
        flex-direction: column;
    }

    .files-list {
        display: flex;
        flex-direction: column;
    }

    .file-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 4px;
        border-bottom: 1px solid var(--color-border);
    }

    .file-icon {
        width: 34px;
        height: 34px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--overlay-subtle);
        color: var(--color-accent);
        flex-shrink: 0;
    }

    .file-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .file-name,
    .file-size {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .file-name {
        font-size: 14px;
    }

    .file-size {
        font-size: 12px;
        color: var(--color-text-muted);
    }

    .file-remove {
        border: none;
        background: transparent;
        color: var(--color-text-muted);
        padding: 6px;
        cursor: pointer;
        display: flex;
        align-items: center;
    }

    .files-empty {
        padding: 24px 0;
        text-align: center;
        color: var(--color-text-muted);
        font-size: 14px;
    }

    .add-more-row {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        margin-top: 8px;
        padding: 12px 8px;
        border: none;
        border: 1px dashed var(--color-border);
        border-radius: 10px;
        background: transparent;
        color: var(--color-text);
        font-size: 14px;
        cursor: pointer;
    }

    .add-more-icon {
        width: 34px;
        height: 34px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--overlay-subtle);
        color: var(--color-accent);
        flex-shrink: 0;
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
        color: var(--color-button-text);
        border: none;
        border-radius: 8px;
        padding: 12px 28px;
        font-size: 15px;
        cursor: pointer;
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
