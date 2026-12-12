<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { Search, X, LoaderCircle } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';

    // Props
    export let value: string = '';
    export let placeholder: string = '';
    export let loading: boolean = false;
    export let disabled: boolean = false;
    export let alwaysShowClear: boolean = false;
    export let showClear: boolean = true;
    export let autofocus: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        input: { value: string };
        clear: void;
        enter: { value: string };
        focus: FocusEvent;
        blur: FocusEvent;
    }>();

    let inputEl: HTMLInputElement;

    $: showClearButton = showClear && (value.length > 0 || alwaysShowClear) && !disabled;

    export function focus(selectAll: boolean = false) {
        inputEl.focus();
        if (selectAll) inputEl.select();
    }

    export function getInputElement(): HTMLInputElement | undefined {
        return inputEl;
    }

    function handleInput(event: Event) {
        const target = event.target as HTMLInputElement;
        value = target.value;
        dispatch('input', { value: target.value });
    }

    function handleClear(event: MouseEvent) {
        event.preventDefault();
        value = '';
        dispatch('input', { value: '' });
        dispatch('clear');
        inputEl.focus();
    }

    function handleKeydown(event: KeyboardEvent) {
        if (event.key === 'Enter') {
            event.preventDefault();
            dispatch('enter', { value });
        } else if (event.key === 'Escape' && value) {
            event.preventDefault();
            event.stopPropagation();
            handleClear(event as unknown as MouseEvent);
        }
    }
</script>

<div class="search-input {loading ? 'is-loading' : ''}" class:disabled>
    <span class="search-icon" aria-hidden="true">
        {#if loading}
            <LoaderCircle size={18} class="spinner" />
        {:else}
            <Search size={18} />
        {/if}
    </span>
    <!-- svelte-ignore a11y-autofocus -->
    <input
        bind:this={inputEl}
        type="text"
        class="search-input-field"
        {placeholder}
        {disabled}
        {autofocus}
        bind:value
        role="searchbox"
        aria-label={placeholder || $_('sidebar.search_placeholder')}
        on:input={handleInput}
        on:keydown={handleKeydown}
        on:focus
        on:blur
    />
    {#if showClearButton}
        <button
            type="button"
            class="clear-button"
            aria-label={$_('search_input.clear')}
            on:mousedown|preventDefault
            on:click={handleClear}
        >
            <X size={16} />
        </button>
    {/if}
</div>

<style>
    .search-input {
        position: relative;
        display: flex;
        align-items: center;
        width: 100%;
        height: 40px;
        border-radius: 20px;
        background: var(--color-bg-elevated);
        transition: box-shadow var(--transition-fast);
    }

    .search-input:focus-within {
        box-shadow: 0 0 0 2px var(--color-accent-soft);
    }

    .search-input.disabled {
        opacity: 0.6;
    }

    .search-icon {
        position: absolute;
        inset-inline-start: 12px;
        display: flex;
        align-items: center;
        color: var(--color-text-muted);
        pointer-events: none;
        transition: color var(--transition-fast);
    }

    .search-input:focus-within .search-icon {
        color: var(--color-accent);
    }

    .search-icon :global(.spinner) {
        animation: search-spin 0.9s linear infinite;
    }

    @keyframes search-spin {
        to { transform: rotate(360deg); }
    }

    .search-input-field {
        flex: 1;
        min-width: 0;
        height: 100%;
        padding: 0 36px 0 40px;
        border: none;
        background: transparent;
        color: var(--color-text);
        font-size: 0.95rem;
        outline: none;
    }

    .search-input-field::placeholder {
        color: var(--color-text-muted);
        text-overflow: ellipsis;
    }

    .search-input-field:disabled {
        cursor: default;
    }

    .clear-button {
        position: absolute;
        inset-inline-end: 6px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border: none;
        border-radius: 50%;
        background: var(--overlay-subtle);
        color: var(--color-text-muted);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
        padding: 0;
    }

    .clear-button:hover {
        background: var(--overlay-hover);
        color: var(--color-text);
    }
</style>
