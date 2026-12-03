<script lang="ts">
    import { MessageCircle, Settings } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import { resetSearchInput } from '$lib/stores/searchQuery';

    // Props
    export let onOpenSettings: () => void = () => {};
    export let settingsOpen: boolean = false;
</script>

<nav class="bottom-nav" aria-label={$_('bottom_nav.label')}>
    <div
        class="nav-slider"
        style="transform: translateX({settingsOpen ? 'calc(100% + 12px)' : '0'});"
    ></div>
    <button
        class="nav-tab"
        class:active={!settingsOpen}
        on:click={resetSearchInput}
        aria-label={$_('bottom_nav.chats')}
    >
        <MessageCircle size={22} />
        <span class="nav-label">{$_('bottom_nav.chats')}</span>
    </button>
    <button
        class="nav-tab"
        class:active={settingsOpen}
        on:click={onOpenSettings}
        aria-label={$_('bottom_nav.settings')}
    >
        <Settings size={22} />
        <span class="nav-label">{$_('bottom_nav.settings')}</span>
    </button>
</nav>

<style>
    .bottom-nav {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 900;
        display: flex;
        height: calc(56px + env(safe-area-inset-bottom, 0px));
        padding-bottom: env(safe-area-inset-bottom, 0px);
        background: var(--color-bg-elevated);
        border-radius: 20px 20px 0px 0px;
    }

    .nav-slider {
        position: absolute;
        top: 6px;
        bottom: calc(6px + env(safe-area-inset-bottom, 0px));
        left: 6px;
        width: calc(50% - 12px);
        background: var(--color-accent-soft);
        border-radius: 14px;
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        z-index: 0;
        pointer-events: none;
    }

    .nav-tab {
        position: relative;
        z-index: 1;
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 6px 0;
        border: none;
        background: transparent;
        color: var(--color-text-muted);
        font: inherit;
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
    }

    .nav-tab:hover {
        background: var(--overlay-hover);
    }

    .nav-tab:active {
        background: var(--overlay-active);
    }

    .nav-tab.active {
        color: var(--color-accent);
    }

    .nav-label {
        font-size: 11px;
        line-height: 1;
    }
</style>
