<script lang="ts">
    import { onDestroy } from 'svelte';
    import { t } from 'svelte-i18n';
    import {
        hotkeys,
        formatHotkey,
        bindingFromEvent,
        type HotkeyAction,
    } from '$lib/stores/hotkeys';

    const HOTKEY_ACTIONS: { action: HotkeyAction; labelKey: string }[] = [
        { action: 'edit_last_message', labelKey: 'settings.hotkeys.edit_last_message' },
        { action: 'toggle_settings', labelKey: 'settings.hotkeys.toggle_settings' },
        { action: 'send_message', labelKey: 'settings.hotkeys.send_message' },
        { action: 'send_message_full_editor', labelKey: 'settings.hotkeys.send_message_full_editor' },
        { action: 'focus_search', labelKey: 'settings.hotkeys.focus_search' },
    ];

    let capturingHotkey: HotkeyAction | null = null;

    function stopCapture() {
        if (typeof window !== 'undefined') {
            window.removeEventListener('keydown', onCapture, true);
        }
        capturingHotkey = null;
    }

    function startCapture(action: HotkeyAction) {
        if (capturingHotkey === action) {
            stopCapture();
            return;
        }
        stopCapture();
        capturingHotkey = action;
        if (typeof window !== 'undefined') {
            window.addEventListener('keydown', onCapture, true);
        }
    }

    function onCapture(event: KeyboardEvent) {
        if (!capturingHotkey) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            stopCapture();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const binding = bindingFromEvent(event);
        if (!binding) return;
        hotkeys.updateBinding(capturingHotkey, binding);
        stopCapture();
    }

    function handleReset() {
        hotkeys.reset();
        stopCapture();
    }

    onDestroy(stopCapture);
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.hotkeys.sectionTitle')}</h3>
    <div class="settings-row-hint">{$t('settings.hotkeys.sectionHint')}</div>

    <div class="settings-rows">
        {#each HOTKEY_ACTIONS as item (item.action)}
            <div class="settings-row">
                <div>
                    <div class="settings-row-title">{$t(item.labelKey)}</div>
                </div>
                <button
                    type="button"
                    class="settings-hotkey-capture"
                    class:capturing={capturingHotkey === item.action}
                    on:click={() => startCapture(item.action)}
                >
                    {#if capturingHotkey === item.action}
                        {$t('settings.hotkeys.pressKey')}
                    {:else}
                        {formatHotkey($hotkeys[item.action])}
                    {/if}
                </button>
            </div>
        {/each}

        <div class="settings-actions">
            <button class="btn text" on:click={handleReset}>
                <span>{$t('settings.hotkeys.reset')}</span>
            </button>
        </div>
    </div>
</section>

<style lang="scss">
</style>