<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { fly } from 'svelte/transition';
    import { ChevronLeft, ChevronRight } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';

    export let index: number = 0;
    export let total: number = 0;
    export let itemCount: number = 0;
    export let preview: string = '';

    const dispatch = createEventDispatcher<{ prev: void; next: void }>();

    $: current = total > 0 ? index + 1 : 0;
    $: canPrev = index > 0;
    $: canNext = itemCount > 0 && index < itemCount - 1;
</script>

<div class="jump-bar" transition:fly={{ y: 24, duration: 180 }}>
    <button
        type="button"
        class="jump-btn"
        disabled={!canPrev}
        on:click={() => dispatch('prev')}
        aria-label={$_('chat_search.jump_prev')}
    >
        <ChevronLeft size={18} />
    </button>
    <span class="jump-count">{current} / {total}</span>
    {#if preview}
        <span class="jump-preview">{preview}</span>
    {/if}
    <button
        type="button"
        class="jump-btn"
        disabled={!canNext}
        on:click={() => dispatch('next')}
        aria-label={$_('chat_search.jump_next')}
    >
        <ChevronRight size={18} />
    </button>
    <slot />
</div>

<style>
    .jump-bar {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 6px 10px;
        border-top: 1px solid var(--color-border);
        background: var(--color-bg-elevated);
        flex-shrink: 0;
    }

    .jump-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text);
        cursor: pointer;
        transition: background-color var(--transition-fast);
        padding: 0;
        flex-shrink: 0;
    }

    .jump-btn:hover:not(:disabled) {
        background: var(--overlay-hover);
    }

    .jump-btn:disabled {
        opacity: 0.35;
        cursor: default;
    }

    .jump-count {
        font-size: 0.85rem;
        font-weight: 600;
        color: var(--color-text);
        min-width: 3.5em;
        text-align: center;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
    }

    .jump-preview {
        flex: 1;
        min-width: 0;
        font-size: 0.8rem;
        color: var(--color-text-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        text-align: center;
    }
</style>
