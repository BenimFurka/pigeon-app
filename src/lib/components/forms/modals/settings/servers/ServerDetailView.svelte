<script lang="ts">
    import { t } from 'svelte-i18n';
    import { ArrowLeft, Share2, Trash2, Check, X } from 'lucide-svelte';
    import ServerFields from './ServerFields.svelte';
    import UnsavedChangesDialog from './UnsavedChangesDialog.svelte';
    import {
        servers,
        updateServer,
        removeServer,
        serverToJson,
        type ServerProfile,
    } from '$lib/stores/servers';

    export let profile: ServerProfile;
    export let onBack: () => void = () => {};
    export let onDeleted: () => void = () => {};

    let fields: ServerFields;
    let name = profile.name;
    let secure = profile.secure;
    let host = profile.host;
    let port = profile.port;
    let copied = false;
    let confirmDelete = false;
    let confirmLeave = false;

    $: dirty =
        name !== profile.name ||
        secure !== profile.secure ||
        host !== profile.host ||
        port !== profile.port;
    $: isActive = $servers.activeId === profile.id;

    function requestBack() {
        if (dirty) {
            confirmLeave = true;
        } else {
            onBack();
        }
    }

    function handleSave() {
        if (!fields?.isValid()) {
            confirmLeave = false;
            return;
        }
        updateServer(profile.id, {
            name,
            secure,
            host: host.trim(),
            port,
        });
        confirmLeave = false;
        onBack();
    }

    function handleDiscard() {
        confirmLeave = false;
        onBack();
    }

    async function handleExport() {
        try {
            await navigator.clipboard.writeText(serverToJson(profile));
            copied = true;
            setTimeout(() => (copied = false), 1500);
        } catch {
            copied = false;
        }
    }

    function handleDelete() {
        if (isActive) return;
        confirmDelete = false;
        removeServer(profile.id);
        onDeleted();
    }
</script>

<section class="settings-section">
    <button type="button" class="dev-back" on:click={requestBack}>
        <ArrowLeft size={18} />
        <span>{$t('modal.back')}</span>
    </button>
    <h3 class="settings-section-title">{profile.name}</h3>

    <div class="server-form">
        <ServerFields bind:this={fields} idPrefix="server-edit" bind:name bind:secure bind:host bind:port />

        <div class="server-form-actions">
            <button type="button" class="btn primary" on:click={handleSave} disabled={!dirty}>
                <Check size={14} />
                <span>{$t('settings.servers.save')}</span>
            </button>
            <button type="button" class="btn text" on:click={requestBack}>
                <X size={14} />
                <span>{$t('settings.servers.cancel')}</span>
            </button>
        </div>
    </div>

    <div class="server-extra-actions">
        <button type="button" class="btn text" on:click={handleExport}>
            <Share2 size={14} />
            <span>{$t('settings.servers.export')}</span>
        </button>
        {#if copied}
            <span class="settings-hint">{$t('settings.servers.exported')}</span>
        {/if}
        <button
            type="button"
            class="btn text danger"
            on:click={() => (confirmDelete = true)}
            disabled={isActive}
            title={isActive ? $t('settings.servers.cannotDeleteActive') : undefined}
        >
            <Trash2 size={14} />
            <span>{$t('settings.servers.delete')}</span>
        </button>
    </div>

    {#if confirmDelete}
        <div class="delete-confirm" role="alert">
            <span>{$t('settings.servers.deleteConfirm')}</span>
            <div class="delete-confirm-actions">
                <button type="button" class="btn primary danger" on:click={handleDelete}>
                    {$t('settings.servers.delete')}
                </button>
                <button type="button" class="btn text" on:click={() => (confirmDelete = false)}>
                    {$t('settings.servers.cancel')}
                </button>
            </div>
        </div>
    {/if}
</section>

<UnsavedChangesDialog
    open={confirmLeave}
    on:save={handleSave}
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

    .server-extra-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
    }

    .btn.text.danger {
        color: var(--color-danger);
    }

    .btn.primary.danger {
        background: var(--color-danger);
        color: var(--color-button-text);
    }

    .delete-confirm {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        border-radius: var(--radius-sm);
        background: var(--color-danger-soft);
        color: var(--color-danger);
    }

    .delete-confirm-actions {
        display: flex;
        gap: 8px;
    }
</style>
