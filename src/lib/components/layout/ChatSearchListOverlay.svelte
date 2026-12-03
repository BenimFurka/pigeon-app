<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount } from 'svelte';
    import { _ } from 'svelte-i18n';
    import { Search } from 'lucide-svelte';
    import SearchResultCard from '$lib/components/layout/SearchResultCard.svelte';
    import { chatAvatarUrl } from '$lib/utils/searchState';
    import type { ChatPreview, UserPublic, Message } from '$lib/types/models';

    interface ChatSearchItem {
        message: Message;
        chat: ChatPreview;
        sender: UserPublic;
    }

    export let results: ChatSearchItem[] = [];
    export let isLoading: boolean = false;
    export let termActive: boolean = false;

    const dispatch = createEventDispatcher<{
        select: { messageId: number };
        close: void;
    }>();

    let activeIndex = -1;
    let listEl: HTMLDivElement | undefined;

    $: if (results.length === 0) activeIndex = -1;
    else if (activeIndex >= results.length) activeIndex = results.length - 1;

    let lastResultsRef: unknown = null;
    $: if (results !== lastResultsRef) {
        lastResultsRef = results;
        activeIndex = results.length ? 0 : -1;
    }

    function selectMessage(index: number) {
        const item = results.at(index);
        if (!item) return;
        dispatch('select', { messageId: item.message.id });
    }

    function handleWindowKeydown(event: KeyboardEvent) {
        const el = event.target as HTMLElement | null;
        if (!el?.closest('.chat-search-panel')) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            activeIndex = results.length ? (activeIndex + 1) % results.length : -1;
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            activeIndex = results.length ? (activeIndex <= 0 ? results.length - 1 : activeIndex - 1) : -1;
        } else if (event.key === 'Enter' && activeIndex >= 0) {
            event.preventDefault();
            selectMessage(activeIndex);
        }
    }

    $: if (activeIndex >= 0 && listEl) {
        const cards = listEl.querySelectorAll<HTMLElement>('.search-card');
        if (activeIndex < cards.length) {
            cards[activeIndex].scrollIntoView({ block: 'nearest' });
        }
    }

    onMount(() => {
        window.addEventListener('keydown', handleWindowKeydown);
        return () => window.removeEventListener('keydown', handleWindowKeydown);
    });
    onDestroy(() => window.removeEventListener('keydown', handleWindowKeydown));
</script>

<div class="chat-search-panel">
    <div class="chat-search-results" bind:this={listEl}>
        {#if !termActive}
            <div class="chat-search-hint">
                <Search size={28} />
                <span>{$_('chat_search.hint')}</span>
            </div>
        {:else if isLoading}
            <div class="chat-search-status">{$_('chat_list.searching')}</div>
        {:else if results.length === 0}
            <div class="chat-search-status">{$_('chat_list.nothing_found')}</div>
        {:else}
            {#each results as item, i (item.message.id)}
                <SearchResultCard
                    avatarUrl={chatAvatarUrl(item.chat)}
                    title={item.sender.name || item.sender.username}
                    subtitle={item.message.content}
                    mutedSubtitle={true}
                    badge={new Date(item.message.created_at).toLocaleString()}
                    active={i === activeIndex}
                    on:click={() => selectMessage(i)}
                />
            {/each}
        {/if}
    </div>
</div>

<style>
    .chat-search-panel {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
        background: var(--color-bg);
    }

    .chat-search-results {
        flex: 1 1 0%;
        min-height: 0;
        overflow-y: auto;
        padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    }

    .chat-search-hint,
    .chat-search-status {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 48px 16px;
        color: var(--color-text-muted);
        text-align: center;
        font-size: 0.9rem;
    }
</style>
