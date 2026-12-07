<script lang="ts">
    import { createEventDispatcher, onMount } from 'svelte';
    import { Reply, Copy, Pencil, Trash2, RotateCcw, Plus, Pin, PinOff, BookmarkPlus, Send } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import EmojiPicker from '$lib/components/media/EmojiPicker.svelte';
    import Popover from '$lib/components/overlays/Popover.svelte';

    // Props
    export let x: number = 0;
    export let y: number = 0;
    export let isOpen: boolean = false;
    export let canReply: boolean = false;
    export let canEdit: boolean = false;
    export let canDelete: boolean = false;
    export let canPin: boolean = false;
    export let canSave: boolean = false;
    export let canReact: boolean = true;
    export let isPinned: boolean = false;
    export let messageId: number | null = null;
    export let currentUserId: number | null = null;
    export let existingReactions: any[] = [];
    export let allowRevote: boolean = false;
    export let hasVoted: boolean = false;
    export let canRetry: boolean = false;
    export let canSendNow: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher();

    // Constants
    const quickReactions = ['❤️', '😂', '😮', '😢', '👍'];

    // State
    let menuEl: HTMLDivElement | null = null;
    let showEmojiPicker = false;
    let moreEmojiBtn: HTMLButtonElement | null = null;

    function isInsideMenuOrPicker(target: EventTarget | null): boolean {
        if (!(target instanceof Node)) return false;
        if (menuEl?.contains(target)) return true;
        const el = target instanceof Element ? target : target.parentElement;
        return Boolean(el?.closest('[data-emoji-picker]'));
    }

    // Event handlers
    function handleOutsideClick(e: MouseEvent) {
        if (!menuEl || !isOpen) return;
        if (!isInsideMenuOrPicker(e.target)) {
            e.stopPropagation();
            dispatch('close');
        }
    }

    function handleContextMenu(e: MouseEvent) {
        if (!menuEl || !isOpen) return;

        const target = e.target as Node;
        if (!isInsideMenuOrPicker(target)) {
            const messageElement = (target as Element).closest('[data-message-id]');
            if (!messageElement || messageElement.getAttribute('data-message-id') !== messageId?.toString()) {
                e.preventDefault();
                e.stopPropagation();
                dispatch('close');
            }
        }
    }

    function handleTouchStart(e: TouchEvent) {
        if (!menuEl || !isOpen) return;

        const target = e.target as Node;
        if (!isInsideMenuOrPicker(target)) {
            const messageElement = (target as Element).closest('[data-message-id]');
            if (!messageElement || messageElement.getAttribute('data-message-id') !== messageId?.toString()) {
                e.stopPropagation();
                dispatch('close');
                
                if (typeof window !== 'undefined') {
                    (window as any).__menuJustClosed = true;
                    setTimeout(() => {
                        (window as any).__menuJustClosed = false;
                    }, 200);
                }
            }
        }
    }

    function onAction(type: 'reply' | 'edit' | 'copy' | 'delete' | 'unvote' | 'pin' | 'unpin' | 'save' | 'retry' | 'send_now') {
        dispatch(type);
        dispatch('close');
    }

    function onReaction(emoji: string) {
        const hasReaction = existingReactions.some(r => r.emoji === emoji && r.user_id === currentUserId);
        
        if (hasReaction) {
            dispatch('removeReaction', { emoji, messageId });
        } else {
            dispatch('addReaction', { emoji, messageId });
        }
        showEmojiPicker = false;
        dispatch('close');
    }

    function openFullEmojiPicker(e: MouseEvent) {
        e.stopPropagation();
        showEmojiPicker = true;
    }

    function handleEmojiSelect(e: CustomEvent<{ emoji: string }>) {
        onReaction(e.detail.emoji);
    }

    // Lifecycle hooks
    onMount(() => {
        setTimeout(() => {
            document.addEventListener('click', handleOutsideClick);
            document.addEventListener('contextmenu', handleContextMenu);
            document.addEventListener('touchstart', handleTouchStart);
        }, 100);

        return () => {
            document.removeEventListener('click', handleOutsideClick);
            document.removeEventListener('contextmenu', handleContextMenu);
            document.removeEventListener('touchstart', handleTouchStart);
        };
    });
</script>

{#if isOpen}
<Popover open={isOpen} anchorPoint={{ x, y }} placement="bottom" closeOnOutside={false}>
<div class="menu" bind:this={menuEl}>
    {#if canReact}
    <div class="reactions-section">
        <div class="reactions-title">{$_('message_menu.reactions')}</div>
        <div class="reactions-grid">
            {#each quickReactions as emoji}
                {@const hasReaction = existingReactions.some(r => r.emoji === emoji && r.user_id === currentUserId)}
                <button
                    class="reaction-btn"
                    class:has-reaction={hasReaction}
                    on:click={() => onReaction(emoji)}
                    title={hasReaction ? $_('message_menu.remove_reaction') : $_('message_menu.add_reaction')}
                >
                    <span class="reaction-emoji">{emoji}</span>
                </button>
            {/each}
            <button
                bind:this={moreEmojiBtn}
                class="reaction-btn more"
                on:click={openFullEmojiPicker}
                title={$_('message_menu.more_emoji')}
                type="button"
            >
                <Plus size={16} />
            </button>
        </div>
        <div class="divider"></div>
    </div>
    {/if}

    {#if canReply}
    <button class="item" on:click={() => onAction('reply')}>
        <Reply size={16} class="icon" />
        <span>{$_('message_menu.reply')}</span>
    </button>
    {/if}
    <button class="item" on:click={() => onAction('copy')}>
        <Copy size={16} class="icon" />
        <span>{$_('message_menu.copy')}</span>
    </button>
    {#if canRetry}
    <button class="item" on:click={() => onAction('retry')}>
        <RotateCcw size={16} class="icon" />
        <span>{$_('message_menu.retry')}</span>
    </button>
    {/if}
    {#if canSendNow}
    <button class="item" on:click={() => onAction('send_now')}>
        <Send size={16} class="icon" />
        <span>{$_('message_menu.send_now')}</span>
    </button>
    {/if}
    {#if canSave}
    <button class="item" on:click={() => onAction('save')}>
        <BookmarkPlus size={16} class="icon" />
        <span>{$_('message_menu.save_to_saved')}</span>
    </button>
    {/if}
    {#if canPin && isPinned}
    <button class="item" on:click={() => onAction('unpin')}>
        <PinOff size={16} class="icon" />
        <span>{$_('message_menu.unpin')}</span>
    </button>
    {:else if canPin}
    <button class="item" on:click={() => onAction('pin')}>
        <Pin size={16} class="icon" />
        <span>{$_('message_menu.pin')}</span>
    </button>
    {/if}
    {#if allowRevote && hasVoted}
    <button class="item" on:click={() => onAction('unvote')}>
        <RotateCcw size={16} class="icon" />
        <span>{$_('message_menu.unvote')}</span>
    </button>
    {/if}
    {#if canEdit || canDelete}
        <div class="divider"></div>
        {#if canEdit}
        <button class="item edit" on:click={() => onAction('edit')}>
            <Pencil size={16} class="icon" />
            <span>{$_('message_menu.edit')}</span>
        </button>
        {/if}
        {#if canDelete}
        <button class="item danger" on:click={() => onAction('delete')}>
            <Trash2 size={16} class="icon" />
            <span>{$_('message_menu.delete')}</span>
        </button>
        {/if}
    {/if}
</div>
</Popover>
{/if}

{#if isOpen}
<EmojiPicker
    open={showEmojiPicker}
    triggerButton={moreEmojiBtn}
    on:select={handleEmojiSelect}
    on:close={() => (showEmojiPicker = false)}
/>
{/if}

<style>
    .menu {
        background: var(--color-bg-elevated);
        border: none;
        border-radius: var(--radius-sm, 6px);
        backdrop-filter: blur(12px);
        overflow: hidden;
        min-width: 200px;
        padding: 4px;
    }

    .reactions-section {
        padding: 4px 0;
    }

    .reactions-title {
        padding: 4px 12px;
        font-size: 12px;
        font-weight: 600;
        color: var(--color-text);
        text-transform: uppercase;
        letter-spacing: 0.5px;
    }

    .reactions-grid {
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: 4px;
        padding: 4px 12px;
    }

    .reaction-btn.more {
        background: var(--surface-glass);
        color: var(--color-text);
        border: none;
        opacity: 0.85;
    }

    .reaction-btn.more:hover {
        opacity: 1;
        background: var(--color-accent-soft);
        color: var(--color-accent);
    }

    .reaction-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        background: transparent;
        border: none;
        border-radius: 6px;
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            opacity var(--transition-fast);
        font-size: 18px;
        padding: 0;
    }

    .reaction-btn:hover {
        background: var(--surface-glass);
    }

    .reaction-btn.has-reaction {
        background: var(--color-accent);
        color: var(--color-button-text);
    }

    .reaction-btn.has-reaction:hover {
        background: var(--color-accent);
        opacity: 0.8;
    }

    .reaction-emoji {
        line-height: 1;
        display: block;
    }

    .item {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        background: transparent;
        border: none;
        color: var(--color-text);
        text-align: left;
        padding: 8px 12px;
        border-radius: var(--radius-sm, 6px);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            transform var(--transition-fast), filter var(--transition-fast);
        font-size: 14px;
        line-height: 1.4;
        font-weight: 450;
    }

    .item:hover {
        background: var(--surface-glass);
    }

    .item:active {
        transform: translateX(1px);
        filter: brightness(0.95);
    }

    .item.edit:hover {
        background: var(--color-accent-soft);
        color: var(--color-accent);
    }

    .item.danger:hover {
        background: var(--color-danger-soft);
        color: var(--color-danger);
    }

    .divider {
        height: 1px;
        background: var(--color-border);
        margin: 4px 0;
        border: none;
    }
</style>