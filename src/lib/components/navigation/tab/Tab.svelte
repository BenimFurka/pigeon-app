<script lang="ts">
    // Props
    export let text: string = '';
    export let id: string = '';
    export let active: boolean = false;
    export let onClick: (e: MouseEvent) => void = () => {};
</script>

<button 
    id={id} 
    class="tab"
    class:active
    on:click={onClick}
>
    {text}
</button>

<style>
    .tab {
        flex: 1;
        min-width: 0;
        padding: 12px;
        text-align: center;
        cursor: pointer;
        color: var(--color-accent);
        background: none;
        border: none;
        outline: none;
        font: inherit;
        border-bottom: 2px solid var(--surface-glass);
        transition: background-color var(--transition-fast), color var(--transition-fast),
            border-color var(--transition-fast);
        position: relative;
        z-index: 1;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .tab.active {
        background: none;
        border-bottom: 2px solid transparent;
    }

    .tab:hover:not(.active) {
        background-color: var(--surface-glass);
    }
</style>