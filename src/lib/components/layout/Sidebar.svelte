<script lang="ts">
    import { Settings, Plus, Link2 } from "lucide-svelte";
    import { _ } from 'svelte-i18n';

    // Props
    export let isSettingsOpen: boolean = false;
    export let onOpenSettings: () => void = () => {};
    export let onOpenCreateChat: () => void = () => {};
    export let onOpenJoinByInvite: () => void = () => {};

    // Event handlers
    function handleToggle() {
        onOpenSettings();
    }
</script>

<div class="sidebar">
    <div class="sidebar-actions">
        <button
            class="sidebar-button"
            title={$_('sidebar.create_chat')}
            aria-label={$_('sidebar.create_chat')}
            on:click={() => onOpenCreateChat()}
        >
            <Plus size={20} />
        </button>
        <button
            class="sidebar-button"
            title={$_('sidebar.join_by_invite')}
            aria-label={$_('sidebar.join_by_invite')}
            on:click={() => onOpenJoinByInvite()}
        >
            <Link2 size={20} />
        </button>
        <button
            class="sidebar-button {isSettingsOpen ? 'active' : ''}"
            on:click={handleToggle}
            title={$_('sidebar.settings')}
            aria-label={$_('sidebar.settings')}
        >
            <Settings size={20} />
        </button>
    </div>
</div>

<style>
    .sidebar {
        padding: 10px 0;
        position: absolute;
        display: flex;
        flex-direction: column-reverse;
        align-items: center;
        justify-content: space-between;
        background-color: var(--color-bg-elevated);
        width: 42px;
        min-width: 0;
        height: var(--window-height);
        z-index: 5;
        gap: 10px;
    }
    
    .sidebar-actions {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
    }
    
    .sidebar-button {
        background: transparent;
        border: none;
        color: var(--color-text);
        cursor: pointer;
        padding: 6px;
        border-radius: var(--radius-sm);
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            opacity var(--transition-fast), filter var(--transition-fast);
        width: 36px;
        height: 36px;
        opacity: 0.7;
    }
    
    .sidebar-button:hover {
        background: var(--surface-glass);
        filter: var(--hover-filter);
        opacity: 1;
    }
    
    .sidebar-button.active {
        background: var(--color-accent);
        color: var(--color-text);
    }
</style>
