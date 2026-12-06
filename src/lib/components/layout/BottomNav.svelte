<script lang="ts">
    import { MessageCircle, Settings } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import { resetSearchInput } from '$lib/stores/searchQuery';

    // Props
    export let onOpenSettings: () => void = () => {};
    export let settingsOpen: boolean = false;
    export let hidden: boolean = false;
    export let swipeDeltaX: number = 0;

    $: swiping = swipeDeltaX > 0;
    $: viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
    $: navStyle = swiping
        ? `transform: translateX(calc(-100% + ${Math.min(swipeDeltaX, viewportWidth)}px)); transition: none;`
        : hidden
            ? 'transform: translateX(-100%);'
            : 'transform: translateX(0);';
</script>

<nav
    class="bottom-nav"
    class:hidden
    class:swiping
    style={navStyle}
    aria-label={$_('bottom_nav.label')}
    aria-hidden={hidden && !swiping}
>
    <div
        class="nav-slider"
        style="transform: translateX({settingsOpen ? 'calc(100% + 12px)' : '0'});"
    ></div>
    <button
        class="nav-tab"
        class:active={!settingsOpen}
        on:click={resetSearchInput}
        aria-label={$_('bottom_nav.chats')}
        tabindex={hidden ? -1 : 0}
    >
        <MessageCircle size={22} />
        <span class="nav-label">{$_('bottom_nav.chats')}</span>
    </button>
    <button
        class="nav-tab"
        class:active={settingsOpen}
        on:click={onOpenSettings}
        aria-label={$_('bottom_nav.settings')}
        tabindex={hidden ? -1 : 0}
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
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s;
    }

    .bottom-nav.hidden {
        pointer-events: none;
        visibility: hidden;
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s 0.3s;
    }

    .bottom-nav.hidden.swiping {
        visibility: visible;
        pointer-events: none;
        transition: none;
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
        transition: color var(--transition-fast);
    }

    .nav-tab::before {
        content: '';
        position: absolute;
        top: 6px;
        bottom: calc(6px + env(safe-area-inset-bottom, 0px));
        left: 6px;
        right: 6px;
        border-radius: 14px;
        background: var(--overlay-hover);
        opacity: 0;
        transition: opacity var(--transition-fast);
        pointer-events: none;
        z-index: -1;
    }

    @media (hover: hover) {
        .nav-tab:hover::before {
            opacity: 1;
        }

        .nav-tab.active:hover::before {
            opacity: 0;
        }
    }

    .nav-tab:active::before {
        opacity: 1;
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
