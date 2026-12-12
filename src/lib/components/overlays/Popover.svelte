<script lang="ts">
    import { createEventDispatcher, onMount, tick } from 'svelte';
    import { overlayPop } from '$lib/transitions/overlay';
    import { modalStack, modalStackActions, LAYER_BASE, type ModalEntry } from '$lib/stores/modalStack';

    // Props
    export let open: boolean = false;
    export let trigger: HTMLElement | null = null;
    export let placement: 'bottom' | 'top' = 'bottom';
    export let offset: number = 8;
    export let viewportPadding: number = 8;
    export let closeOnOutside: boolean = true;
    export let closeOnEscape: boolean = true;
    export let anchorPoint: { x: number; y: number } | null = null;

    // Event dispatcher
    const dispatch = createEventDispatcher<{ close: void }>();

    let popoverEl: HTMLDivElement | null = null;
    let entry: ModalEntry | null = null;
    let left = 0;
    let top = 0;
    let resizeObserver: ResizeObserver | null = null;

    $: isTop = entry !== null && $modalStack.length > 0 && $modalStack[$modalStack.length - 1].id === entry.id;

    $: zIndex =
        entry !== null
            ? ($modalStack.find((e) => e.id === entry?.id)?.zIndex ?? LAYER_BASE.popover)
            : LAYER_BASE.popover;

    $: if (open && !entry) {
        entry = modalStackActions.open('popover');
    } else if (!open && entry) {
        modalStackActions.close(entry.id);
        entry = null;
    }

    function computePosition() {
        if (!popoverEl) return;

        const width = popoverEl.offsetWidth;
        const height = popoverEl.offsetHeight;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        let rect: { left: number; right: number; top: number; bottom: number };
        if (anchorPoint) {
            rect = { left: anchorPoint.x, right: anchorPoint.x, top: anchorPoint.y, bottom: anchorPoint.y };
        } else if (trigger) {
            const r = trigger.getBoundingClientRect();
            rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        } else {
            left = viewportPadding;
            top = viewportPadding;
            return;
        }

        const fitsBelow = rect.bottom + offset + height <= vh - viewportPadding;
        const fitsAbove = rect.top - offset - height >= viewportPadding;
        let side: 'bottom' | 'top' = placement;
        if (!fitsBelow && fitsAbove) side = 'top';
        else if (!fitsBelow && !fitsAbove) side = height + 2 * offset <= vh ? 'top' : 'bottom';

        let x = rect.left;
        let y = side === 'bottom' ? rect.bottom + offset : rect.top - offset - height;

        if (x + width > vw - viewportPadding) x = vw - width - viewportPadding;
        if (x < viewportPadding) x = viewportPadding;

        if (y + height > vh - viewportPadding) y = Math.max(viewportPadding, vh - height - viewportPadding);
        if (y < viewportPadding) y = viewportPadding;

        left = x;
        top = y;
    }

    function handleKeydown(event: KeyboardEvent) {
        if (!open || !closeOnEscape || event.key !== 'Escape') return;
        if (!isTop) return;
        event.preventDefault();
        event.stopPropagation();
        dispatch('close');
    }

    function handlePointerDown(event: MouseEvent | TouchEvent) {
        if (!open || !closeOnOutside) return;
        const target = event.target as Node | null;
        if (!target) return;
        if (popoverEl?.contains(target)) return;
        if (trigger?.contains(target)) return;
        dispatch('close');
    }

    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
        document.addEventListener('mousedown', handlePointerDown, true);
        document.addEventListener('touchstart', handlePointerDown, true);
        window.addEventListener('resize', computePosition);
        window.addEventListener('scroll', computePosition, true);
        const vv = window.visualViewport;
        vv?.addEventListener('resize', computePosition);
        vv?.addEventListener('scroll', computePosition);

        return () => {
            resizeObserver?.disconnect();
            resizeObserver = null;
            window.removeEventListener('keydown', handleKeydown);
            document.removeEventListener('mousedown', handlePointerDown, true);
            document.removeEventListener('touchstart', handlePointerDown, true);
            window.removeEventListener('resize', computePosition);
            window.removeEventListener('scroll', computePosition, true);
            vv?.removeEventListener('resize', computePosition);
            vv?.removeEventListener('scroll', computePosition);
            if (entry) modalStackActions.close(entry.id);
        };
    });

    function observeResize(el: HTMLElement) {
        if (typeof ResizeObserver === 'undefined') return;
        resizeObserver?.disconnect();
        resizeObserver = new ResizeObserver(() => computePosition());
        resizeObserver.observe(el);
    }

    $: if (popoverEl) observeResize(popoverEl);

    $: if (open && popoverEl) {
        void tick().then(computePosition);
    }
</script>

{#if open}
<!-- svelte-ignore a11y-no-noninteractive-element-interactions a11y-click-events-have-key-events -->
<div
    class="popover"
    style={`left: ${left}px; top: ${top}px; z-index: ${zIndex};`}
    bind:this={popoverEl}
    role="dialog"
    on:click|stopPropagation
    transition:overlayPop={{ origin: placement === 'top' ? 'bottom' : 'top' }}
>
    <slot></slot>
</div>
{/if}

<style>
    .popover {
        position: fixed;
        margin: 0;
        outline: none;
    }
</style>