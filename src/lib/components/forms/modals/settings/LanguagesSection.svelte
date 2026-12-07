<script lang="ts">
    import { onMount } from 'svelte';
    import { t } from 'svelte-i18n';
    import { Check, Download, Plus, Trash2 } from 'lucide-svelte';
    import config, { saveConfigToStorage } from '$lib/config';
    import { configDraft, updateConfigDraft } from '$lib/stores/configDraft';
    import { languageLibrary, MAX_LANGUAGES, type SavedLanguage } from '$lib/i18n/library';
    import {
        activeLocaleCode,
        availableLocales,
        changeLocale,
        FALLBACK_LOCALE,
        getBundledMessages,
        importLanguagePack,
        refreshIntl,
        removeLanguagePack
    } from '$lib/i18n';
    import {
        HOUR_CYCLES,
        LANGUAGE_PACK_VERSION,
        computeLanguageCoverage,
        languageFileName,
        serializeLanguagePack,
        type HourCyclePreference,
        type LanguageMessages,
        type LanguagePackMeta
    } from '$lib/i18n/schema';
    import { baseLocale, hourCycleOptions, resolveHourCycle } from '$lib/i18n/intl';
    import { apiErrorText } from '$lib/errors';

    const SAMPLE_DATE = new Date(2026, 0, 1, 14, 5);

    let status: { kind: 'ok' | 'error'; text: string } | null = null;
    let fileInput: HTMLInputElement;
    let enReference: LanguageMessages = {};
    let referenceReady = false;

    $: customs = $languageLibrary;
    $: bundled = $availableLocales.filter((entry) => entry.source === 'bundled');
    $: activeCode = $activeLocaleCode;
    $: activeMeta = $availableLocales.find((entry) => entry.code === activeCode) ?? null;
    $: timeFormat = $config.app.timeFormat ?? 'auto';
    $: preview = formatPreview(timeFormat, activeMeta?.hourCycle ?? 'auto', activeCode);
    $: coverageByCode = new Map(
        customs.map((saved) => [saved.code, computeLanguageCoverage(saved.pack.messages, enReference)])
    );

    onMount(async () => {
        enReference = await getBundledMessages(FALLBACK_LOCALE);
        referenceReady = true;
    });

    function formatPreview(
        preference: HourCyclePreference,
        packDefault: HourCyclePreference,
        locale: string
    ): string {
        const cycle = resolveHourCycle(preference, packDefault);
        return new Intl.DateTimeFormat(baseLocale(locale), {
            hour: 'numeric',
            minute: '2-digit',
            ...hourCycleOptions(cycle)
        }).format(SAMPLE_DATE);
    }

    function selectLanguage(code: string) {
        changeLocale(code);
        config.update((current) => ({ ...current, app: { ...current.app, defaultLanguage: code } }));
        saveConfigToStorage();
        if ($configDraft) updateConfigDraft('app.defaultLanguage', code);
    }

    function selectTimeFormat(value: HourCyclePreference) {
        config.update((current) => ({ ...current, app: { ...current.app, timeFormat: value } }));
        saveConfigToStorage();
        if ($configDraft) updateConfigDraft('app.timeFormat', value);
        refreshIntl();
    }

    function handleTimeFormatChange(event: Event) {
        selectTimeFormat((event.currentTarget as HTMLSelectElement).value as HourCyclePreference);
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

    function exportCustom(saved: SavedLanguage) {
        download(serializeLanguagePack(saved.pack), languageFileName(saved.pack.meta));
        status = { kind: 'ok', text: $t('settings.languages.exported') };
    }

    async function exportBundled(entry: (typeof bundled)[number]) {
        const messages = await getBundledMessages(entry.code);
        const meta: LanguagePackMeta = {
            formatVersion: LANGUAGE_PACK_VERSION,
            code: entry.code,
            name: entry.name,
            englishName: entry.englishName,
            direction: entry.direction,
            hourCycle: entry.hourCycle
        };
        download(serializeLanguagePack({ meta, messages }), languageFileName(meta));
        status = { kind: 'ok', text: $t('settings.languages.exported') };
    }

    function removeCustom(saved: SavedLanguage) {
        removeLanguagePack(saved.code);
        status = {
            kind: 'ok',
            text: $t('settings.languages.removed', { values: { name: saved.pack.meta.name } })
        };
    }

    function openImport() {
        fileInput.click();
    }

    async function handleImportFile(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        input.value = '';
        await finishImport(text, file.name);
    }

    async function finishImport(text: string, fileName?: string) {
        const fallback = fileName
            ?.replace(/\.pigeon-language\.json$/i, '')
            .replace(/\.json$/i, '');
        const result = await importLanguagePack(
            text,
            fallback ? { code: fallback, name: fallback } : {}
        );
        if (!result.ok) {
            status = { kind: 'error', text: apiErrorText(result.error) };
            return;
        }

        const { pack, coverage, warnings, status: mode } = result;
        const head = $t(
            mode === 'updated' ? 'settings.languages.updated' : 'settings.languages.imported',
            { values: { name: pack.meta.name } }
        );
        const percent = $t('settings.languages.coverage', {
            values: { percent: coverage.percent }
        });
        const notes = warnings.length
            ? ` · ${$t('settings.languages.importedWithNotes', { values: { note: apiErrorText(warnings[0]) } })}`
            : '';
        status = { kind: 'ok', text: `${head} · ${percent}${notes}` };
    }
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.languages.sectionTitle')}</h3>

    <div class="settings-rows">
        <div class="settings-row time-row">
            <div>
                <div class="settings-row-title">{$t('settings.languages.timeFormatTitle')}</div>
                <div class="settings-row-hint">{$t('settings.languages.timeFormatHint')}</div>
            </div>
            <div class="time-controls">
                <select
                    class="settings-select time-select"
                    value={timeFormat}
                    aria-label={$t('settings.languages.timeFormatTitle')}
                    on:change={handleTimeFormatChange}
                >
                    {#each HOUR_CYCLES as cycle (cycle)}
                        <option value={cycle}>{$t(`settings.languages.timeFormat.${cycle}`)}</option>
                    {/each}
                </select>
                <span class="time-preview" aria-live="polite">{preview}</span>
            </div>
        </div>
    </div>

    <div class="lang-list" role="radiogroup" aria-label={$t('settings.languages.listLabel')}>
        {#each customs as saved (saved.code)}
            <div class="lang-row" class:active={activeCode === saved.code}>
                <button
                    type="button"
                    class="lang-main"
                    role="radio"
                    aria-checked={activeCode === saved.code}
                    on:click={() => selectLanguage(saved.code)}
                >
                    <span class="lang-names">
                        <span class="lang-name">{saved.pack.meta.name}</span>
                        {#if saved.pack.meta.englishName && saved.pack.meta.englishName !== saved.pack.meta.name}
                            <span class="lang-sub">{saved.pack.meta.englishName}</span>
                        {/if}
                    </span>
                    {#if referenceReady && coverageByCode.get(saved.code)}
                        <span class="lang-coverage">
                            {$t('settings.languages.coverage', {
                                values: { percent: coverageByCode.get(saved.code)?.percent ?? 0 }
                            })}
                        </span>
                    {/if}
                    {#if activeCode === saved.code}
                        <span class="lang-check"><Check size={16} /></span>
                    {/if}
                </button>
                <button
                    type="button"
                    class="lang-action"
                    title={$t('settings.languages.export', { values: { name: saved.pack.meta.name } })}
                    aria-label={$t('settings.languages.export', { values: { name: saved.pack.meta.name } })}
                    on:click={() => exportCustom(saved)}
                >
                    <Download size={15} />
                </button>
                <button
                    type="button"
                    class="lang-action danger"
                    title={$t('settings.languages.remove', { values: { name: saved.pack.meta.name } })}
                    aria-label={$t('settings.languages.remove', { values: { name: saved.pack.meta.name } })}
                    on:click={() => removeCustom(saved)}
                >
                    <Trash2 size={15} />
                </button>
            </div>
        {/each}

        <button
            type="button"
            class="lang-add"
            disabled={customs.length >= MAX_LANGUAGES}
            on:click={openImport}
        >
            <Plus size={16} />
            <span>{$t('settings.languages.add')}</span>
        </button>
        <input
            class="hidden-input"
            type="file"
            accept=".json,application/json"
            bind:this={fileInput}
            on:change={handleImportFile}
        />

        <div class="lang-separator" role="separator"></div>

        {#each bundled as entry (entry.code)}
            <div class="lang-row" class:active={activeCode === entry.code}>
                <button
                    type="button"
                    class="lang-main"
                    role="radio"
                    aria-checked={activeCode === entry.code}
                    on:click={() => selectLanguage(entry.code)}
                >
                    <span class="lang-names">
                        <span class="lang-name">{entry.name}</span>
                        {#if entry.englishName && entry.englishName !== entry.name}
                            <span class="lang-sub">{entry.englishName}</span>
                        {/if}
                    </span>
                    {#if activeCode === entry.code}
                        <span class="lang-check"><Check size={16} /></span>
                    {/if}
                </button>
                <button
                    type="button"
                    class="lang-action"
                    title={$t('settings.languages.export', { values: { name: entry.name } })}
                    aria-label={$t('settings.languages.export', { values: { name: entry.name } })}
                    on:click={() => exportBundled(entry)}
                >
                    <Download size={15} />
                </button>
            </div>
        {/each}
    </div>

    {#if status?.text}
        <p class:error={status.kind === 'error'} class="lang-status" role="status">
            {status.text}
        </p>
    {/if}
</section>

<style lang="scss">
    .time-controls {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
    }

    @media (max-width: 640px) {
        .time-row {
            flex-direction: column;
            align-items: stretch;
        }

        .time-controls {
            width: 100%;
        }

        .time-select {
            flex: 1;
            min-width: 0;
        }
    }

    .time-select {
        width: auto;
    }

    .time-preview {
        min-width: 62px;
        font-variant-numeric: tabular-nums;
        color: var(--color-text-muted);
        text-align: right;
    }

    .lang-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin-top: 12px;
    }

    .lang-row {
        display: flex;
        align-items: center;
        gap: 2px;
        border-radius: var(--radius-sm);
        padding: 0 4px;
        transition: background-color var(--transition-fast);
    }

    .lang-row:hover {
        background: var(--overlay-hover);
    }

    .lang-row.active {
        background: var(--overlay-active);
    }

    .lang-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 8px;
        background: none;
        border: none;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
    }

    .lang-main:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: -2px;
        border-radius: var(--radius-sm);
    }

    .lang-names {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .lang-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .lang-sub {
        font-size: 0.8rem;
        color: var(--color-text-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .lang-coverage {
        flex-shrink: 0;
        font-size: 0.78rem;
        color: var(--color-text-muted);
        font-variant-numeric: tabular-nums;
    }

    .lang-check {
        flex-shrink: 0;
        color: var(--color-accent);
    }

    .lang-action {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 6px;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-text-muted);
        cursor: pointer;
        transition: color var(--transition-fast), background-color var(--transition-fast);
    }

    .lang-action:hover {
        color: var(--color-text);
        background: var(--overlay-hover);
    }

    .lang-action.danger:hover {
        color: var(--color-danger);
    }

    .lang-action:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: -2px;
    }

    .lang-add {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 8px;
        margin-top: 2px;
        background: none;
        border: 1px dashed var(--color-border);
        border-radius: var(--radius-sm);
        font: inherit;
        color: var(--color-text-muted);
        text-align: left;
        cursor: pointer;
        transition: color var(--transition-fast), border-color var(--transition-fast);
    }

    .lang-add:hover:not(:disabled) {
        color: var(--color-text);
        border-color: var(--color-accent);
    }

    .lang-add:disabled {
        opacity: 0.5;
        cursor: default;
    }

    .lang-add:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
    }

    .lang-separator {
        height: 1px;
        margin: 10px 0;
        background: var(--color-border);
    }

    .hidden-input {
        display: none;
    }

    .lang-status {
        margin: 12px 0 0;
        min-height: 1.2em;
        padding: 8px 12px;
        border-radius: var(--radius-sm);
        font-size: 0.85rem;
        color: var(--color-text);
        background: var(--surface-glass);
    }

    .lang-status.error {
        color: var(--color-danger);
        background: var(--color-danger-soft);
    }
</style>
