<script lang="ts">
    import { createEventDispatcher, onMount, onDestroy, tick } from 'svelte';
    import { fade } from 'svelte/transition';
    import { X, ArrowLeft, SquarePen } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import { overlayPop, BACKDROP_DURATION } from '$lib/transitions/overlay';
    import {
    modalStack,
    modalStackActions,
    nextModalTitleId,
    LAYER_BASE,
    type ModalEntry,
} from '$lib/stores/modalStack';

    // Props
    export let open: boolean = false;
    export let title: string = '';
    export let showClose: boolean = true;
    export let showBack: boolean = false;
    export let showEdit: boolean = false;
    export let maxWidth: string = '500px';
    export let disabled: boolean = false;
    export let closeOnBackdrop: boolean = true;
    export let showFooter: boolean = true;
    export let variant: 'panel' | 'bare' = 'panel';
    export let ariaLabel: string = '';
    export let isTop: boolean = false;
    export let mobileFullscreen: boolean = true;

    const coarsePointer = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches;

    // Event dispatcher
    const dispatch = createEventDispatcher<{ close: void; back: void; edit: void }>();

    let entry: ModalEntry | null = null;
    let panelEl: HTMLDivElement | undefined;
    let previouslyFocused: HTMLElement | null = null;

    const titleId = nextModalTitleId();

    $: isTop = entry !== null && $modalStack.length > 0 && $modalStack[$modalStack.length - 1].id === entry.id;

    $: zIndex =
        entry !== null
            ? ($modalStack.find((e) => e.id === entry?.id)?.zIndex ?? LAYER_BASE.modal)
            : LAYER_BASE.modal;

    $: if (open && !entry) {
        if (typeof document !== 'undefined') {
            previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }
        entry = modalStackActions.open();
    } else if (!open && entry) {
        modalStackActions.close(entry.id);
        entry = null;
        if (!coarsePointer && previouslyFocused && typeof document !== 'undefined' && document.contains(previouslyFocused)) {
            previouslyFocused.focus();
        }
        previouslyFocused = null;
    }

    $: if (open && isTop) {
        void tick().then(() => panelEl?.focus());
    }

    // Event handlers
    function close() {
        if (!disabled) {
            dispatch('close');
        }
    }

    function goBack() {
        if (!disabled) {
            dispatch('back');
        }
    }

    function edit() {
        if (!disabled) {
            dispatch('edit');
        }
    }

    function handleBackdropClick(event: MouseEvent) {
        if (event.target === event.currentTarget && closeOnBackdrop && !disabled && window.innerWidth > 576) {
            close();
        }
    }

    function handleKeydown(event: KeyboardEvent) {
        if (event.key === 'Escape' && open && isTop && !disabled && closeOnBackdrop) {
            event.preventDefault();
            close();
        }
    }

    function handleTrapKeydown(event: KeyboardEvent) {
        if (event.key !== 'Tab' || !panelEl) return;
        const focusable = panelEl.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === panelEl)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    }

    // Lifecycle hooks
    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
    });

    onDestroy(() => {
        window.removeEventListener('keydown', handleKeydown);
        if (entry) {
            modalStackActions.close(entry.id);
            entry = null;
            if (!coarsePointer && previouslyFocused && typeof document !== 'undefined' && document.contains(previouslyFocused)) {
                previouslyFocused.focus();
            }
            previouslyFocused = null;
        }
    });
</script>

{#if open}
<div
    class="modal-backdrop"
    class:bare={variant === 'bare'}
    class:dialog={!mobileFullscreen}
    style={`z-index: ${zIndex};`}
    role="presentation"
    on:click={handleBackdropClick}
    transition:fade={{ duration: BACKDROP_DURATION }}
>
    <!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
    <div
        class="modal-panel"
        class:bare={variant === 'bare'}
        class:dialog={!mobileFullscreen}
        role="dialog"
        aria-modal="true"
        aria-label={variant === 'bare' ? ariaLabel : undefined}
        aria-labelledby={variant === 'bare' ? undefined : titleId}
        style={variant === 'bare' ? undefined : `max-width: ${maxWidth};`}
        tabindex="-1"
        bind:this={panelEl}
        on:keydown={handleTrapKeydown}
        transition:overlayPop={{ fullscreen: variant === 'bare' }}
    >
        {#if variant === 'panel'}
        <header class="modal-header">
            <div class="modal-actions">
                {#if showBack}
                    <button 
                        class="icon-button" 
                        type="button" 
                        on:click={goBack} 
                        aria-label={$_('modal.back')}
                        disabled={disabled}
                    >
                        <ArrowLeft size={20} />
                    </button>
                {/if}
            </div>
            <h2 id={titleId} class="no-text-select">{title}</h2>
            <div class="modal-actions">
                {#if showEdit}
                    <button 
                        class="icon-button" 
                        type="button" 
                        on:click={edit} 
                        aria-label={$_('modal.edit')}
                        disabled={disabled}
                    >
                        <SquarePen size={18} />
                    </button>
                {/if}
                {#if showClose}
                    <button 
                        class="icon-button" 
                        type="button" 
                        on:click={close} 
                        aria-label={$_('modal.close')}
                        disabled={disabled}
                    >
                        <X size={20} />
                    </button>
                {/if}
            </div>
        </header>
        {/if}
        <div class="modal-body" class:bare={variant === 'bare'}>
            <slot></slot>
        </div>
        {#if variant === 'panel' && showFooter && $$slots.footer}
            <div class="modal-footer">
                <slot name="footer"></slot>
            </div>
        {/if}
    </div>
</div>
{/if}

<style>
    .modal-backdrop {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background-color: var(--scrim);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
    }

    .modal-backdrop.bare {
        padding: 0;
    }

    .modal-body.bare {
        padding: 0;
        overflow: hidden;
        display: flex;
        min-width: 0;
        min-height: 0;
    }

    .modal-panel {
        background-image: 
            linear-gradient(var(--surface-glass), var(--surface-glass)),
            linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        border-radius: 8px;
        width: 100%;
        max-height: 90vh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: var(--shadow-surface);
        outline: none;
    }

    .modal-panel.bare {
        background: none;
        border-radius: 0;
        box-shadow: none;
        max-height: none;
        width: 100%;
        height: 100%;
    }

    .modal-header {
        padding: 12px 20px;
        display: flex;
        align-items: center;
        gap: 8px;
        position: relative;
        color: var(--color-text);
    }

    .modal-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
    }

    .modal-header h2 {
        flex: 1;
        min-width: 0;
        margin: 0;
        font-size: 1.15rem;
        font-weight: 600;
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .icon-button {
        background: none;
        border: none;
        padding: 8px;
        margin: -8px;
        color: var(--color-text);
        cursor: pointer;
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background-color 0.2s, color 0.2s;
    }

    .icon-button:hover:not(:disabled) {
        background-color: var(--surface-glass);
        color: var(--color-text);
    }

    .icon-button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    .modal-body {
        padding: 20px;
        overflow-y: auto;
        overflow-x: hidden;
        flex: 1;
        color: var(--color-text);
    }

    .modal-body::-webkit-scrollbar {
        width: 6px;
    }
    
    .modal-body::-webkit-scrollbar-track {
        background: transparent;
    }
    
    .modal-body::-webkit-scrollbar-thumb {
        background: var(--scrollbar-thumb);
        border-radius: 3px;
        transition: background 0.2s ease;
    }
    
    .modal-body::-webkit-scrollbar-thumb:hover {
        background: var(--scrollbar-thumb-hover);
    }
    
    .modal-body::-webkit-scrollbar-thumb:active {
        background: var(--scrollbar-thumb-active);
    }
    
    .modal-body {
        scrollbar-width: thin;
        scrollbar-color: var(--scrollbar-thumb) transparent;
    }
    
    .modal-body:hover {
        scrollbar-color: var(--scrollbar-thumb-hover) transparent;
    }

    .modal-footer {
        padding: 12px 20px;
    }

    :global(.modal-footer > *) {
        min-width: 0;
        max-width: 100%;
        box-sizing: border-box;
    }

    @media (max-width: 576px) {
        .modal-backdrop {
            padding: 0;
            background-image: 
                linear-gradient(var(--surface-glass), var(--surface-glass)),
                linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        }

        .modal-panel {
            max-width: 100%;
            height: 100vh;
            height: var(--window-height, 100vh);
            max-height: 100vh;
            min-height: 100%;
            box-shadow: none;
            background-image: none;
            background-color: var(--color-bg-elevated);
        }

        .modal-backdrop.dialog {
            padding: 16px;
            background-color: var(--scrim);
            background-image: none;
        }

        .modal-panel.dialog {
            height: auto;
            min-height: 0;
            max-height: 85vh;
            border-radius: 12px;
            box-shadow: var(--shadow-surface);
            background-image: none;
            background-color: var(--color-bg-elevated);
        }

        .modal-panel.dialog .modal-header {
            background-color: transparent;
        }

        .modal-panel.dialog .modal-body {
            padding: 16px;
        }

        .modal-panel.dialog .modal-footer {
            padding: 10px 16px 16px;
        }

        .modal-header {
            background-color: var(--surface-glass);
        }
    }
</style>
