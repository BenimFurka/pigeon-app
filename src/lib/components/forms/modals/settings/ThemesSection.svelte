<script lang="ts">
    import { createEventDispatcher, onMount } from 'svelte';
    import { X, Share2, Upload } from 'lucide-svelte';
    import { t } from 'svelte-i18n';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import Popover from '$lib/components/overlays/Popover.svelte';
    import { loadBundledThemes, type BundledTheme } from '$lib/themes';
    import {
        applyThemeFile,
        exportPalette,
        exportTheme,
        getCurrentTheme,
        importTheme,
        paletteFileName,
        suggestThemeName,
        themeFileName
    } from '$lib/theme';
    import { themeLibrary, MAX_THEMES, type SavedTheme } from '$lib/theme/library';
    import { apiErrorText } from '$lib/errors';
    import { accent } from '$lib/stores/accent';
    import type { ThemeFile } from '$lib/theme/schema';

    export let open: boolean = false;

    const dispatch = createEventDispatcher<{ close: void }>();

    let bundled: BundledTheme[] = [];
    let status: { kind: 'ok' | 'error'; text: string } | null = null;
    let fileInput: HTMLInputElement;
    let themeName = '';
    let shareOpen = false;
    let shareTrigger: HTMLButtonElement | null = null;

    $: suggestedName = suggestThemeName($accent);
    $: namePlaceholder = suggestedName;

    onMount(async () => {
        bundled = await loadBundledThemes();
    });

    function previewStyle(theme: ThemeFile): string {
        const accent = theme.accent ?? {};
        const bgLinked = theme.bgLinked ?? true;
        const bg = bgLinked ? {} : (theme.bg ?? {});
        const parts: string[] = [];

        const put = (token: string, value: number | undefined) => {
            if (typeof value !== 'number' || !Number.isFinite(value)) return;
            parts.push(`${token}:${value}`);
        };

        put('--hue-accent', accent.h);
        put('--accent-l', accent.l);
        put('--accent-c', accent.c);

        if (!bgLinked) {
            put('--hue-bg', bg.h ?? accent.h);
            put('--bg-l', bg.l);
            put('--bg-c', bg.c);
        } else {
            put('--hue-bg', accent.h);
        }

        return parts.join(';');
    }

    function apply(theme: ThemeFile, label: string) {
        applyThemeFile(theme);
        status = { kind: 'ok', text: $t('settings.appearance.themes.applied', { values: { name: label } }) };
    }

    function applyBundled(item: BundledTheme) {
        apply(item.theme, item.theme.name ?? item.id);
    }

    function applySaved(entry: SavedTheme) {
        apply(entry.theme, entry.name);
    }

    function download(text: string, filename: string) {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function handleExportFile() {
        const name = themeName.trim() || suggestedName;
        download(exportTheme(name), themeFileName(name));
        shareOpen = false;
        status = { kind: 'ok', text: $t('settings.appearance.exported') };
    }

    function handleExportPalette() {
        const name = themeName.trim() || suggestedName;
        download(exportPalette(name), paletteFileName(name));
        shareOpen = false;
        status = { kind: 'ok', text: $t('settings.appearance.paletteExported') };
    }

    async function handleExportClipboard() {
        const text = exportTheme(themeName.trim() || suggestedName);
        shareOpen = false;
        try {
            await navigator.clipboard.writeText(text);
            status = { kind: 'ok', text: $t('settings.appearance.copied') };
        } catch {
            status = { kind: 'error', text: $t('settings.appearance.clipboardFailed') };
        }
    }

    async function handleImportClipboard() {
        shareOpen = false;
        try {
            finishImport(await navigator.clipboard.readText());
        } catch {
            status = { kind: 'error', text: $t('settings.appearance.clipboardFailed') };
        }
    }

    function handleImportFile(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            finishImport(String(reader.result ?? ''));
            input.value = '';
        };
        reader.readAsText(file);
    }

    function finishImport(text: string) {
        const result = importTheme(text);
        if (result.error) {
            status = { kind: 'error', text: $t('settings.appearance.importFailed', { values: { reason: apiErrorText(result.error) } }) };
            return;
        }
        if (result.warnings.length) {
            status = {
                kind: 'ok',
                text: $t('settings.appearance.importedWithNotes', { values: { note: apiErrorText(result.warnings[0]) } })
            };
            return;
        }
        status = { kind: 'ok', text: $t('settings.appearance.imported') };
    }

    function handleSaveToLibrary() {
        const name = (themeName.trim() || suggestedName).slice(0, 64);
        const saved = themeLibrary.add(getCurrentTheme(), name);
        if (saved) {
            status = { kind: 'ok', text: $t('settings.appearance.saved', { values: { name } }) };
            themeName = '';
        } else {
            status = { kind: 'error', text: $t('settings.appearance.libraryFull', { values: { max: MAX_THEMES } }) };
        }
    }

    function handleRemoveSaved(id: string) {
        themeLibrary.remove(id);
        status = { kind: 'ok', text: $t('settings.appearance.removed') };
    }
</script>

<Modal
    {open}
    title={$t('settings.appearance.themes.title')}
    showClose={true}
    maxWidth="640px"
    on:close={() => dispatch('close')}
>
    <div class="themes">
        <section class="themes-group">
            <h4 class="themes-group-title">{$t('settings.appearance.themes.bundledTitle')}</h4>
            <div class="theme-grid">
                {#each bundled as item (item.id)}
                    <button
                        type="button"
                        class="theme-card"
                        on:click={() => applyBundled(item)}
                        title={item.theme.name ?? item.id}
                    >
                        <span class="palette-preview theme-card-swatch" style={previewStyle(item.theme)}>
                            <span class="theme-card-bubble own"></span>
                            <span class="theme-card-bubble other"></span>
                        </span>
                        <span class="theme-card-name">{item.theme.name ?? item.id}</span>
                    </button>
                {/each}
            </div>
        </section>

        <section class="themes-group">
            <h4 class="themes-group-title">
                {$t('settings.appearance.themes.savedTitle')}
                <span class="themes-count">{$themeLibrary.length} / {MAX_THEMES}</span>
            </h4>
            {#if $themeLibrary.length}
                <div class="theme-grid">
                    {#each $themeLibrary as entry (entry.id)}
                        <div class="theme-card-wrap">
                            <button type="button" class="theme-card" on:click={() => applySaved(entry)}>
                                <span class="palette-preview theme-card-swatch" style={previewStyle(entry.theme)}>
                                    <span class="theme-card-bubble own"></span>
                                    <span class="theme-card-bubble other"></span>
                                </span>
                                <span class="theme-card-name">{entry.name}</span>
                            </button>
                            <button
                                type="button"
                                class="theme-card-remove"
                                title={$t('settings.appearance.removeTheme', { values: { name: entry.name } })}
                                aria-label={$t('settings.appearance.removeTheme', { values: { name: entry.name } })}
                                on:click={() => handleRemoveSaved(entry.id)}
                            >
                                <X size={13} />
                            </button>
                        </div>
                    {/each}
                </div>
            {:else}
                <p class="themes-empty">{$t('settings.appearance.themes.savedEmpty')}</p>
            {/if}
        </section>

        <div class="themes-actions">
            <input
                class="settings-input themes-name"
                type="text"
                bind:value={themeName}
                placeholder={namePlaceholder}
                maxlength="64"
                aria-label={$t('settings.appearance.themeName')}
            />
            <button class="btn" on:click={handleSaveToLibrary}>
                <span>{$t('settings.appearance.saveToLibrary')}</span>
            </button>
            <button
                class="btn outline"
                bind:this={shareTrigger}
                aria-expanded={shareOpen}
                on:click={() => (shareOpen = !shareOpen)}
            >
                <Share2 size={15} />
                <span>{$t('settings.appearance.themes.share')}</span>
            </button>
            <button class="btn outline" on:click={() => fileInput.click()}>
                <Upload size={15} />
                <span>{$t('settings.appearance.themes.importShort')}</span>
            </button>
            <input
                class="hidden-input"
                type="file"
                accept=".json,application/json"
                bind:this={fileInput}
                on:change={handleImportFile}
            />
        </div>

        <p class:error={status?.kind === 'error'} class="themes-status" role="status">
            {status?.text ?? ''}
        </p>
    </div>

    <Popover
        open={shareOpen}
        trigger={shareTrigger}
        placement="top"
        on:close={() => (shareOpen = false)}
    >
        <div class="share-menu">
            <button class="share-item" on:click={handleExportFile}>
                <span>{$t('settings.appearance.exportFile')}</span>
            </button>
            <button class="share-item" on:click={handleExportClipboard}>
                <span>{$t('settings.appearance.exportClipboard')}</span>
            </button>
            <button class="share-item" on:click={handleImportClipboard}>
                <span>{$t('settings.appearance.importClipboard')}</span>
            </button>
            <div class="share-separator"></div>
            <button class="share-item" on:click={handleExportPalette}>
                <span>{$t('settings.appearance.exportPalette')}</span>
            </button>
        </div>
    </Popover>
</Modal>

<style lang="scss">
    .themes {
        display: flex;
        flex-direction: column;
        gap: 20px;
    }

    .themes-group {
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-width: 0;
    }

    .themes-group-title {
        margin: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.85rem;
        font-weight: 600;
        color: var(--color-text-muted);
    }

    .themes-count {
        margin-left: auto;
        font-weight: 400;
        font-variant-numeric: tabular-nums;
    }

    .theme-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
        gap: 8px;
        min-width: 0;
    }

    .theme-card-wrap {
        position: relative;
        min-width: 0;
    }

    .theme-card {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
        width: 100%;
        padding: 6px;
        min-width: 0;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        color: var(--color-text);
        font-size: 0.78rem;
        line-height: 1.2;
        text-align: left;
        cursor: pointer;
        transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
    }

    .theme-card:hover {
        border-color: var(--color-accent);
    }

    .theme-card:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
    }

    .theme-card-swatch {
        display: block;
        position: relative;
        width: 100%;
        height: 40px;
        border-radius: 4px;
        border: 1px solid var(--overlay-border);
        background: var(--color-bg);
        overflow: hidden;
    }

    .theme-card-bubble {
        position: absolute;
        height: 9px;
        width: 38%;
        border-radius: 5px;
    }

    .theme-card-bubble.other {
        left: 9%;
        top: 8px;
        background: var(--color-bg-elevated);
    }

    .theme-card-bubble.own {
        right: 9%;
        top: 22px;
        background: var(--color-accent);
    }

    .theme-card-name {
        min-width: 0;
        padding: 0 2px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .theme-card-remove {
        position: absolute;
        top: 10px;
        right: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        padding: 0;
        background: var(--surface-glass);
        border: 1px solid transparent;
        border-radius: 50%;
        color: var(--color-text-muted);
        cursor: pointer;
        opacity: 0;
        transition: opacity var(--transition-fast), color var(--transition-fast);
    }

    .theme-card-wrap:hover .theme-card-remove,
    .theme-card-remove:focus-visible {
        opacity: 1;
    }

    .theme-card-remove:hover {
        color: var(--color-danger);
        border-color: var(--color-border);
    }

    .theme-card-remove:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: 1px;
    }

    @media (hover: none) {
        .theme-card-remove {
            opacity: 1;
        }
    }

    .themes-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
    }

    .themes-actions .btn {
        margin: 0;
    }

    .themes-name {
        flex: 1;
        min-width: 140px;
    }

    .themes-empty {
        margin: 0;
        font-size: 0.9rem;
        color: var(--color-text-muted);
    }

    .hidden-input {
        display: none;
    }

    .themes-status {
        margin: 0;
        min-height: 1.2em;
        padding: 8px 12px;
        border-radius: var(--radius-sm);
        font-size: 0.85rem;
        color: var(--color-text);
        background: var(--surface-glass);
    }

    .themes-status.error {
        color: var(--color-danger);
        background: var(--color-danger-soft);
    }

    .share-menu {
        display: flex;
        flex-direction: column;
        min-width: 200px;
        padding: 4px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        box-shadow: 0 8px 24px var(--shadow-color-strong);
    }

    .share-item {
        padding: 8px 10px;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-text);
        font-size: 0.85rem;
        text-align: left;
        cursor: pointer;
        white-space: nowrap;
    }

    .share-item:hover {
        background: var(--overlay-hover);
    }

    .share-item:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: -2px;
    }

    .share-separator {
        height: 1px;
        margin: 4px 6px;
        background: var(--color-border);
    }
</style>
