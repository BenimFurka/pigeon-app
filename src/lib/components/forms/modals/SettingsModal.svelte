<script lang="ts">
    import { createEventDispatcher, type ComponentType } from 'svelte';
    import { User, Palette, Languages, Settings as SettingsIcon, Bell, Keyboard, Terminal, Images, Shield } from 'lucide-svelte';
    import { t } from 'svelte-i18n';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ProfileSection from '$lib/components/forms/modals/settings/ProfileSection.svelte';
    import AppearanceSection from '$lib/components/forms/modals/settings/AppearanceSection.svelte';
    import LanguagesSection from '$lib/components/forms/modals/settings/LanguagesSection.svelte';
    import HotkeysSection from '$lib/components/forms/modals/settings/HotkeysSection.svelte';
    import NotificationsSection from '$lib/components/forms/modals/settings/NotificationsSection.svelte';
    import PrivacySection from '$lib/components/forms/modals/settings/PrivacySection.svelte';
    import DeveloperSection from '$lib/components/forms/modals/settings/DeveloperSection.svelte';
    import MediaSection from '$lib/components/forms/modals/settings/MediaSection.svelte';
    import ConfigSection from '$lib/components/forms/modals/settings/ConfigSection.svelte';
    import UnsavedChangesDialog from '$lib/components/forms/modals/settings/servers/UnsavedChangesDialog.svelte';
    import { loggedIn } from '$lib/stores/auth';
    import {
        configDraft,
        isConfigDraftDirty,
        resetConfigDraft,
        resetConfigDraftToDefaults,
        commitConfigDraft,
    } from '$lib/stores/configDraft';
    import { apiErrorText } from '$lib/errors';
    import { noticePop } from '$lib/transitions/overlay';

    // Props
    export let open: boolean = false;
    export let initialSection: SettingsSection | null = null;

    // Types
    type SettingsSection = 'profile' | 'appearance' | 'languages' | 'hotkeys' | 'notifications' | 'privacy' | 'media' | 'config' | 'developer';
    type NavItem = { id: SettingsSection; labelKey: string; icon: ComponentType };

    // Event dispatcher
    const dispatch = createEventDispatcher<{ close: void }>();

    // Constants
    const navItems: NavItem[] = [
        { id: 'profile', labelKey: 'settings.nav.profile', icon: User },
        { id: 'appearance', labelKey: 'settings.nav.appearance', icon: Palette },
        { id: 'languages', labelKey: 'settings.nav.languages', icon: Languages },
        { id: 'hotkeys', labelKey: 'settings.nav.hotkeys', icon: Keyboard },
        { id: 'notifications', labelKey: 'settings.nav.notifications', icon: Bell },
        { id: 'privacy', labelKey: 'settings.nav.privacy', icon: Shield },
        { id: 'media', labelKey: 'settings.nav.media', icon: Images },
        { id: 'developer', labelKey: 'settings.nav.developer', icon: Terminal },
        { id: 'config', labelKey: 'settings.nav.config', icon: SettingsIcon },
    ];

    // State
    let activeSection: SettingsSection = 'profile';
    let isSaving = false;
    let saveError: string | null = null;
    let confirmDiscard = false;
    let wasOpen = false;
    const coarsePointer = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches;

    // Computed values
    $: filteredNavItems = navItems.filter(
        (item) => (item.id !== 'profile' && item.id !== 'privacy' || $loggedIn)
            && (item.id !== 'hotkeys' || !coarsePointer)
            && (item.id !== 'media' || !coarsePointer)
    );
    $: showSavePrompt = $isConfigDraftDirty;

    $: if (open !== wasOpen) {
        wasOpen = open;
        if (open) {
            resetConfigDraft();
            saveError = null;
            activeSection = initialSection ?? ($loggedIn ? 'profile' : 'appearance');
        }
    }
    $: if (!open) confirmDiscard = false;

    // Event handlers
    function handleClose() {
        if ($isConfigDraftDirty) {
            confirmDiscard = true;
            return;
        }
        dispatch('close');
    }

    export function requestClose() {
        handleClose();
    }

    function handleDiscardAndClose() {
        confirmDiscard = false;
        resetConfigDraft();
        dispatch('close');
    }

    async function handleConfigSave() {
        if (!$configDraft || !$isConfigDraftDirty) return;

        isSaving = true;
        saveError = null;
        try {
            if (commitConfigDraft()) {
                const { session } = await import('$lib/session');
                const { queryClient } = await import('$lib/query');
                const { wsService } = await import('$lib/ws-service');

                wsService.disconnect();
                queryClient.clear();
                session.clearSession();
                dispatch('close');
                return;
            }
            resetConfigDraft();
        } catch (error) {
            saveError = apiErrorText(error, 'settings.config.saveError');
        } finally {
            isSaving = false;
        }
    }

    function handleConfigReset() {
        if (confirm('Are you sure you want to reset all settings to defaults?')) {
            resetConfigDraftToDefaults();
        }
    }
</script>

<Modal
    open={open}
    title={$t('settings.title')}
    showClose={true}
    maxWidth="720px"
    on:close={handleClose}
>
    <div class="settings-modal">
        <nav class="settings-nav">
            {#each filteredNavItems as item (item.id)}
                <button
                    class:active={activeSection === item.id}
                    on:click={() => (activeSection = item.id)}
                >
                    <svelte:component this={item.icon} size={16} />
                    <span>{$t(item.labelKey)}</span>
                </button>
            {/each}
        </nav>

        <div class="settings-content">
            {#if activeSection === 'profile'}
                <ProfileSection on:close={handleClose} />
            {:else if activeSection === 'appearance'}
                <AppearanceSection />
            {:else if activeSection === 'languages'}
                <LanguagesSection />
            {:else if activeSection === 'hotkeys'}
                <HotkeysSection />
            {:else if activeSection === 'notifications'}
                <NotificationsSection />
            {:else if activeSection === 'privacy'}
                <PrivacySection />
            {:else if activeSection === 'media'}
                <MediaSection />
            {:else if activeSection === 'developer'}
                <DeveloperSection />
            {:else if activeSection === 'config'}
                <ConfigSection on:reset={handleConfigReset} />
            {/if}
        </div>
    </div>

    {#if showSavePrompt}
        <div class="settings-save-prompt" transition:noticePop>
            <div class="settings-prompt-text">{$t('settings.config.savePrompt')}</div>
            <button
                class="btn primary"
                on:click={handleConfigSave}
                disabled={isSaving}
            >
                {#if isSaving}
                    <span>{$t('settings.config.saving')}</span>
                {:else}
                    <span>{$t('settings.config.save')}</span>
                {/if}
            </button>
        </div>
        {#if saveError}
            <div class="settings-prompt-error">{saveError}</div>
        {/if}
    {/if}
</Modal>

<UnsavedChangesDialog
    open={confirmDiscard}
    showSave={false}
    title={$t('settings.config.unsavedTitle')}
    hint={$t('settings.config.unsavedHint')}
    discardLabel={$t('settings.config.unsavedDiscard')}
    keepLabel={$t('settings.config.unsavedKeep')}
    on:discard={handleDiscardAndClose}
    on:cancel={() => (confirmDiscard = false)}
/>

<style lang="scss">
    .settings-modal {
        display: flex;
        min-height: 420px;
        gap: 20px;
    }

    .settings-nav {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 180px;
        border-right: 1px solid var(--color-border);
        padding-right: 20px;
    }

    .settings-nav button {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 12px;
        background: none;
        border: none;
        border-radius: 8px;
        color: var(--color-text);
        background: var(--surface-glass);
        cursor: pointer;
        transition: background-color 0.2s ease, color 0.2s ease;
        text-align: left;
    }

    .settings-nav button:hover {
        backdrop-filter: var(--hover-filter);
    }

    .settings-nav button.active {
        background: var(--color-accent);
        color: var(--color-button-text);
    }

    .settings-content {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
        padding-right: 8px;
    }

    @media (min-width: 641px) {
        .settings-modal {
            height: 100%;
            min-height: 0;
        }

        .settings-nav {
            min-height: 0;
            overflow-y: auto;
            scrollbar-width: thin;
            scrollbar-color: var(--scrollbar-thumb) transparent;
        }

        .settings-nav::-webkit-scrollbar {
            width: 6px;
        }

        .settings-nav::-webkit-scrollbar-track {
            background: transparent;
        }

        .settings-nav::-webkit-scrollbar-thumb {
            background: var(--scrollbar-thumb);
            border-radius: 3px;
        }

        .settings-content {
            min-height: 0;
        }
    }

    .settings-save-prompt {
        position: fixed;
        bottom: 20px;
        left: 20px;
        right: 20px;
        margin-inline: auto;
        background-image:
            linear-gradient(var(--surface-glass), var(--surface-glass)),
            linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        padding: 4px 12px;
        display: flex;
        flex-direction: row;
        gap: 4px;
        align-items: center;
        justify-content: space-between;
        max-width: 500px;
    }

    .settings-prompt-text {
        color: var(--color-text);
        text-align: center;
    }

    .settings-prompt-error {
        background: var(--color-danger-soft);
        color: var(--color-danger);
        padding: 10px 12px;
        border-radius: var(--radius-sm);
        font-size: 0.9rem;
        max-width: 500px;
        width: calc(100vw - 40px);
        margin: 8px auto 0;
    }

    @media (max-width: 640px) {
        .settings-modal {
            flex-direction: column;
            min-height: 0;
        }

        .settings-nav {
            flex-direction: row;
            flex-wrap: nowrap;
            gap: 6px;
            border-right: none;
            border-bottom: 1px solid var(--overlay-border);
            padding-right: 0;
            padding-bottom: 12px;
            overflow-x: auto;
            scrollbar-width: none;
        }

        .settings-nav::-webkit-scrollbar {
            display: none;
        }

        .settings-nav button {
            flex-shrink: 0;
            white-space: nowrap;
            padding: 8px 12px;
        }

        .settings-content {
            padding-right: 0;
            padding-bottom: 80px;
        }
    }
</style>