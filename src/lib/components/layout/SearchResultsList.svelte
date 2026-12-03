<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount } from 'svelte';
    import { _ } from 'svelte-i18n';
    import SearchResultCard from '$lib/components/layout/SearchResultCard.svelte';
    import type { ChatPreview, UserPublic } from '$lib/types/models';
    import { chatAvatarUrl, emptySearchView, hasAnySearchResult, type SearchViewState } from '$lib/utils/searchState';
    import { searchTab, SEARCH_TABS, type SearchTab } from '$lib/stores/searchQuery';

    export let view: SearchViewState = emptySearchView();
    export let selectedChatId: number | null = null;
    export let messagesOnly: boolean = false;
    export let activeMessageId: number | null = null;

    const dispatch = createEventDispatcher<{
        select: { chat: ChatPreview; messageId?: number };
        userSelect: { user: UserPublic };
    }>();

    $: results = view.results;

    type FlatItem =
        | { kind: 'chat'; chat: ChatPreview }
        | { kind: 'user'; user: UserPublic }
        | { kind: 'message'; chat: ChatPreview; messageId: number };

    $: showChats = !messagesOnly && ($searchTab === 'all' || $searchTab === 'chats') && (results?.chats.length ?? 0) > 0;
    $: showUsers = !messagesOnly && ($searchTab === 'all' || $searchTab === 'users') && (results?.users.length ?? 0) > 0;
    $: showMessages = (messagesOnly || $searchTab === 'all' || $searchTab === 'messages') && (results?.messages.length ?? 0) > 0;

    $: flatItems = buildFlatItems(results, $searchTab, messagesOnly);
    let activeIndex = -1;
    let listEl: HTMLDivElement | undefined;

    $: if (flatItems.length === 0) activeIndex = -1;
    else if (activeIndex >= flatItems.length) activeIndex = flatItems.length - 1;

    $: chatsStart = 0;
    $: usersStart = showChats ? (results?.chats.length ?? 0) : 0;
    $: messagesStart = usersStart + (showUsers ? (results?.users.length ?? 0) : 0);

    let lastKey = '';
    $: {
        const key = `${view.term}|${$searchTab}|${flatItems.length}`;
        if (key !== lastKey) {
            lastKey = key;
            activeIndex = flatItems.length ? 0 : -1;
        }
    }

    function buildFlatItems(
        res: SearchViewState['results'],
        tab: SearchTab,
        onlyMessages: boolean
    ): FlatItem[] {
        if (!res) return [];
        const items: FlatItem[] = [];
        if (!onlyMessages && (tab === 'all' || tab === 'chats')) {
            for (const chat of res.chats) items.push({ kind: 'chat', chat });
        }
        if (!onlyMessages && (tab === 'all' || tab === 'users')) {
            for (const user of res.users) items.push({ kind: 'user', user });
        }
        if (onlyMessages || tab === 'all' || tab === 'messages') {
            for (const m of res.messages) items.push({ kind: 'message', chat: m.chat, messageId: m.message.id });
        }
        return items;
    }

    function selectItem(index: number) {
        const item = flatItems.at(index);
        if (!item) return;
        if (item.kind === 'chat') dispatch('select', { chat: item.chat });
        else if (item.kind === 'user') dispatch('userSelect', { user: item.user });
        else dispatch('select', { chat: item.chat, messageId: item.messageId });
    }

    function isSearchContext(target: EventTarget | null): boolean {
        const el = target as HTMLElement | null;
        if (!el) return false;
        return Boolean(el.closest('.search-input-field') || el.closest('.search-results'));
    }

    function handleWindowKeydown(event: KeyboardEvent) {
        if (!view.active || flatItems.length === 0) return;
        if (!isSearchContext(event.target)) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            activeIndex = (activeIndex + 1) % flatItems.length;
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            activeIndex = activeIndex <= 0 ? flatItems.length - 1 : activeIndex - 1;
        } else if (event.key === 'Home') {
            event.preventDefault();
            activeIndex = 0;
        } else if (event.key === 'End') {
            event.preventDefault();
            activeIndex = flatItems.length - 1;
        } else if (event.key === 'Enter' && activeIndex >= 0) {
            event.preventDefault();
            selectItem(activeIndex);
        }
    }

    $: if (activeIndex >= 0 && listEl) {
        const cards = listEl.querySelectorAll<HTMLElement>('.search-card');
        if (activeIndex < cards.length) {
            cards[activeIndex].scrollIntoView({ block: 'nearest' });
        }
    }

    function tabLabel(tab: SearchTab): string {
        switch (tab) {
            case 'all': return $_('chat_list.tab_all');
            case 'chats': return $_('chat_list.chats');
            case 'users': return $_('chat_list.users');
            case 'messages': return $_('chat_list.messages');
        }
    }

    onMount(() => {
        window.addEventListener('keydown', handleWindowKeydown);
        return () => window.removeEventListener('keydown', handleWindowKeydown);
    });
    onDestroy(() => window.removeEventListener('keydown', handleWindowKeydown));
</script>

<div class="search-view">
    {#if !messagesOnly}
    <div class="search-tabs" role="tablist">
        {#each SEARCH_TABS as tab (tab)}
            <button
                type="button"
                class="search-tab"
                class:active={$searchTab === tab}
                role="tab"
                aria-selected={$searchTab === tab}
                on:click={() => (searchTab.set(tab))}
            >
                {tabLabel(tab)}
            </button>
        {/each}
    </div>
    {/if}

    <div class="search-results" bind:this={listEl}>
        {#if view.isLoading}
            <div class="loading">{$_('chat_list.searching')}</div>
        {:else if view.error}
            <div class="error">{view.error}</div>
        {:else if !hasAnySearchResult(results)}
            <div class="empty">{$_('chat_list.nothing_found')}</div>
        {:else}
            {#if showChats}
                <div class="search-group">
                    <div class="group-title">{$_('chat_list.chats')}</div>
                    {#each results?.chats ?? [] as chat, i (chat.id)}
                        <SearchResultCard
                            avatarUrl={chatAvatarUrl(chat)}
                            title={chat.name || `${$_('chat_list.chat')} #${chat.id}`}
                            subtitle={chat.description || ''}
                            badge={chat.chat_type}
                            active={selectedChatId === Number(chat.id) || chatsStart + i === activeIndex}
                            on:click={() => dispatch('select', { chat })}
                        />
                    {/each}
                </div>
            {/if}

            {#if showUsers}
                <div class="search-group">
                    <div class="group-title">{$_('chat_list.users')}</div>
                    {#each results?.users ?? [] as user, i (user.id)}
                        <SearchResultCard
                            avatarUrl={user.avatar_url}
                            title={user.name || user.username}
                            subtitle={`@${user.username}`}
                            mutedSubtitle={true}
                            badge={user.is_bot ? $_('chat_list.bot') : ''}
                            altBadge={Boolean(user.is_bot)}
                            active={usersStart + i === activeIndex}
                            on:click={() => dispatch('userSelect', { user })}
                        />
                    {/each}
                </div>
            {/if}

            {#if showMessages}
                <div class="search-group">
                    <div class="group-title">{$_('chat_list.messages')}</div>
                    {#each results?.messages ?? [] as item, i (item.message.id)}
                        <SearchResultCard
                            avatarUrl={chatAvatarUrl(item.chat)}
                            title={item.chat.name || item.chat.other_user?.name || ''}
                            subtitle={`${item.sender.name || item.sender.username}: ${item.message.content}`}
                            mutedSubtitle={true}
                            badge={new Date(item.message.created_at).toLocaleString()}
                            active={item.message.id === activeMessageId || (activeMessageId == null && messagesStart + i === activeIndex)}
                            on:click={() => dispatch('select', { chat: item.chat, messageId: item.message.id })}
                        />
                    {/each}
                </div>
            {/if}
        {/if}
    </div>
</div>

<style>
    .search-view {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
    }

    .search-tabs {
        display: flex;
        gap: 4px;
        padding: 8px 10px 4px;
        flex-shrink: 0;
    }

    .search-tab {
        flex: 1;
        padding: 6px 4px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text-muted);
        font-size: 0.8rem;
        font-weight: 500;
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .search-tab:hover {
        background: var(--overlay-hover);
        color: var(--color-text);
    }

    .search-tab.active {
        background: var(--color-accent-soft);
        color: var(--color-accent);
    }

    .search-results {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-width: thin;
        scrollbar-color: var(--scrollbar-thumb) transparent;
    }

    .search-results::-webkit-scrollbar {
        width: 6px;
    }

    .search-results::-webkit-scrollbar-thumb {
        background: var(--scrollbar-thumb);
        border-radius: 3px;
    }

    .search-group {
        display: flex;
        flex-direction: column;
        gap: 0;
        margin: 8px 0;
    }

    .search-group :global(.search-card:last-child) {
        border-bottom: none;
    }

    .group-title {
        font-size: 0.9rem;
        font-weight: 600;
        opacity: 0.7;
        padding: 0 5px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
    }

    .loading, .error, .empty {
        padding: 20px;
        text-align: center;
        opacity: 0.6;
    }

    .error {
        color: var(--color-danger);
    }

    @media (max-width: 576px) {
        .search-results {
            padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
        }
    }
</style>
