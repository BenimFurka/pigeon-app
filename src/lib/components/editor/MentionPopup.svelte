<script lang="ts">
    import { tick, onMount, onDestroy } from 'svelte';
    import { mentionQuery, mentionIndex, getMentionItems, selectMentionCandidate, refreshMentionPopupPosition } from '$lib/editor/mention';
    import type { MentionCandidate } from '$lib/editor/mention';
    import { modalStack, modalStackActions, LAYER_BASE, type ModalEntry } from '$lib/stores/modalStack';
    import Avatar from '$lib/components/shared/Avatar.svelte';

    export let editorId: number = 0;
    export let preferTop: boolean = false;

    const EDGE = 8;
    const GAP = 4;

    $: state = $mentionQuery;
    $: visible = Boolean(state && state.editorId === editorId);
    $: items = visible && state ? getMentionItems(state.query) : [];
    $: show = visible && items.length > 0;
    $: idx = Math.min($mentionIndex, Math.max(items.length - 1, 0));

    let popupEl: HTMLDivElement | undefined;
    let entry: ModalEntry | null = null;
    let popupStyle = 'visibility: hidden;';

    $: zIndex = (() => {
        if (entry === null) return LAYER_BASE.popover;
        const id = entry.id;
        return $modalStack.find((e) => e.id === id)?.zIndex ?? LAYER_BASE.popover;
    })();

    $: if (show && !entry) {
        entry = modalStackActions.open('popover');
    } else if (!show && entry) {
        modalStackActions.close(entry.id);
        entry = null;
    }

    function computePosition() {
        if (!popupEl || !state) return;

        const width = popupEl.offsetWidth;
        const height = popupEl.offsetHeight;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        const spaceBelow = vh - state.bottom - EDGE - GAP;
        const spaceAbove = state.top - EDGE - GAP;

        let above: boolean;
        const preferBelow = !preferTop;
        if (preferBelow) {
            above = spaceBelow < height && spaceAbove > spaceBelow;
        } else {
            above = spaceAbove >= height || (spaceAbove > spaceBelow && spaceBelow < height);
        }

        let x = state.left;
        let y: number;
        if (above) {
            y = state.top - GAP - height;
        } else {
            y = state.bottom + GAP;
        }

        if (x + width > vw - EDGE) x = vw - width - EDGE;
        if (x < EDGE) x = EDGE;
        if (y + height > vh - EDGE) y = Math.max(EDGE, vh - height - EDGE);
        if (y < EDGE) y = EDGE;

        popupStyle = `left: ${x}px; top: ${y}px; z-index: ${zIndex}; visibility: visible;`;
    }

    $: if (show && state) {
        void zIndex;
        void tick().then(computePosition);
    } else if (!show) {
        popupStyle = 'visibility: hidden;';
    }

    onDestroy(() => {
        if (entry) modalStackActions.close(entry.id);
    });

    onMount(() => {
        const vv = window.visualViewport;
        const handler = () => refreshMentionPopupPosition();
        vv?.addEventListener('resize', handler);
        vv?.addEventListener('scroll', handler);
        return () => {
            vv?.removeEventListener('resize', handler);
            vv?.removeEventListener('scroll', handler);
        };
    });

    function handlePick(candidate: MentionCandidate) {
        selectMentionCandidate(candidate.username);
    }
</script>

{#if show}
    <div class="mention-popup" style={popupStyle} role="listbox" bind:this={popupEl}>
        {#each items as candidate, i (candidate.userId)}
            <button
                type="button"
                class="mention-item"
                class:active={i === idx}
                role="option"
                aria-selected={i === idx}
                on:mousedown|preventDefault={() => handlePick(candidate)}
                on:mouseenter={() => mentionIndex.set(i)}
            >
                <Avatar avatarUrl={candidate.avatarUrl ?? null} size="small" />
                <span class="mention-text">
                    <span class="mention-username">@{candidate.username}</span>
                    {#if candidate.name}
                        <span class="mention-name">{candidate.name}</span>
                    {/if}
                </span>
            </button>
        {/each}
    </div>
{/if}

<style lang="scss">
    .mention-popup {
        position: fixed;
        min-width: 200px;
        max-width: 280px;
        max-height: 240px;
        overflow-y: auto;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        box-shadow: 0 8px 24px var(--shadow-color, rgba(0, 0, 0, 0.25));
        padding: 4px;
    }

    .mention-item {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 6px 8px;
        border: none;
        background: transparent;
        border-radius: 6px;
        cursor: pointer;
        text-align: left;
        color: var(--color-text);
    }

    .mention-item.active {
        background: var(--color-accent-soft);
    }

    .mention-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
    }

    .mention-username {
        font-weight: 600;
        color: var(--color-accent);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .mention-name {
        font-size: 0.8rem;
        color: var(--color-text-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
</style>
