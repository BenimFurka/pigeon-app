<script lang="ts">
    import { t, format } from 'svelte-i18n';
    import { ArrowLeft, Download, X, Check, Plus } from 'lucide-svelte';
    import ServerFields from './ServerFields.svelte';
    import UnsavedChangesDialog from './UnsavedChangesDialog.svelte';
    import { addServer, importServersJson } from '$lib/stores/servers';

    export let onBack: () => void = () => {};

    let fields: ServerFields;
    let name = '';
    let secure = true;
    let host = '';
    let port = 7443;
    let showImport = false;
    let importText = '';
    let importMessage: string | null = null;
    let confirmLeave = false;

    const DEFAULTS = { name: '', secure: true, host: '', port: 7443 };

    $: dirty =
        name !== DEFAULTS.name ||
        secure !== DEFAULTS.secure ||
        host !== DEFAULTS.host ||
        port !== DEFAULTS.port ||
        importText.trim() !== '';

    function requestBack() {
        if (dirty) {
            confirmLeave = true;
        } else {
            onBack();
        }
    }

    function saveServer() {
        if (!fields?.isValid()) {
            confirmLeave = false;
            return;
        }
        addServer({
            name,
            secure,
            host: host.trim(),
            port,
        });
        onBack();
    }

    function handleDiscard() {
        confirmLeave = false;
        onBack();
    }

    function handleImport() {
        const result = importServersJson(importText);
        if (result.error) {
            importMessage = $t('settings.servers.importError');
        } else {
            importMessage = $format('settings.servers.imported', { values: { count: result.added } });
            importText = '';
        }
    }
</script>

<section class="settings-section">
    <button type="button" class="dev-back" on:click={requestBack}>
        <ArrowLeft size={18} />
        <span>{$t('modal.back')}</span>
    </button>
    <h3 class="settings-section-title">{$t('settings.servers.addTitle')}</h3>

    <div class="server-form">
        <ServerFields bind:this={fields} idPrefix="server-add" bind:name bind:secure bind:host bind:port />

        <div class="server-form-actions">
            <button type="button" class="btn primary" on:click={saveServer}>
                <Check size={14} />
                <span>{$t('settings.servers.save')}</span>
            </button>
            <button type="button" class="btn text" on:click={requestBack}>
                <X size={14} />
                <span>{$t('settings.servers.cancel')}</span>
            </button>
        </div>
    </div>

    <div class="settings-group">
        <div class="settings-group-header">
            <Download size={18} />
            <span>{$t('settings.servers.import')}</span>
        </div>

        {#if showImport}
            <textarea
                class="settings-input server-import-input"
                rows="4"
                placeholder={$t('settings.servers.importPlaceholder')}
                bind:value={importText}
            ></textarea>
            {#if importMessage}
                <div class="settings-hint">{importMessage}</div>
            {/if}
            <div class="server-form-actions">
                <button type="button" class="btn primary" on:click={handleImport} disabled={!importText.trim()}>
                    <Download size={14} />
                    <span>{$t('settings.servers.importButton')}</span>
                </button>
                <button
                    type="button"
                    class="btn text"
                    on:click={() => {
                        showImport = false;
                        importMessage = null;
                        importText = '';
                    }}
                >
                    <X size={14} />
                    <span>{$t('settings.servers.cancel')}</span>
                </button>
            </div>
        {:else}
            <button type="button" class="btn text" on:click={() => { showImport = true; importMessage = null; }}>
                <Plus size={14} />
                <span>{$t('settings.servers.importToggle')}</span>
            </button>
        {/if}
    </div>
</section>

<UnsavedChangesDialog
    open={confirmLeave}
    on:save={saveServer}
    on:discard={handleDiscard}
    on:cancel={() => (confirmLeave = false)}
/>

<style lang="scss">
    .dev-back {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        align-self: flex-start;
        padding: 6px 10px;
        margin: -6px 0 0 -10px;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-accent);
        font: inherit;
        font-size: 0.95rem;
        cursor: pointer;
        transition: background-color var(--transition-fast);
    }

    .dev-back:hover {
        background: var(--overlay-hover);
    }

    .server-form {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        border-radius: var(--radius-sm);
        background: var(--surface-glass);
    }

    .server-form-actions {
        display: flex;
        gap: 8px;
        margin-top: 4px;
    }

    .server-import-input {
        font-family: monospace;
        resize: vertical;
    }
</style>
