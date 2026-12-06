<script lang="ts">
    import { useChats } from '$lib/queries/chats';
    import SearchResultsList from '$lib/components/layout/SearchResultsList.svelte';
    import ChatElement from '$lib/components/shared/ChatElement.svelte';
    import { ChatType, type ChatPreview, type UserPublic, type MessageDraft } from '$lib/types/models';
    import { createEventDispatcher, onMount } from 'svelte';
    import { cubicOut } from 'svelte/easing';
    import type { TransitionConfig } from 'svelte/transition';
    import { chatNavigationTarget, clearChatOpenRequest, rememberSelectedChat } from '$lib/stores/chatNavigation';
    import { requestMessageJump } from '$lib/stores/messageJump';
    import { _ } from 'svelte-i18n';
    import { queryClient } from '$lib/query';
    import { messageKeys } from '$lib/queries/messages';
    import { fetchMessages } from '$lib/queries/messages';
    import { profileKeys } from '$lib/queries/profile';
    import { get } from 'svelte/store';
    import { loggedIn } from '$lib/stores/auth';
    import { emptySearchView, type SearchViewState } from '$lib/utils/searchState';
    import { useDrafts, migrateEphemeralDrafts } from '$lib/queries/drafts';
    import { draftsMap } from '$lib/stores/drafts';

    import { apiErrorText } from '$lib/errors';
    // Props
    export let selectedChatId: number | null = null;
    export let searchView: SearchViewState = emptySearchView();
    export let activeMessageId: number | null = null;

    // Event dispatcher
    const dispatch = createEventDispatcher<{ select: { chat: ChatPreview }; startDm: { user: UserPublic } }>();

    // Queries and stores
    const chatsQuery = useChats();
    useDrafts();

    // State
    let pendingChatId: number | null = null;
    let lastHandledRequestId = 0;
    let prefetchedChats = new Set<number>();
    const PREFETCH_CHAT_COUNT = 5;

    // Computed values
    $: chatList = Array.from(
        new Map(
            ($chatsQuery.data || []).map(chat => [chat.id, chat])
        ).values()
    ).sort((a, b) => {
        const aTime = new Date(a.last_message?.created_at || 0).getTime();
        const bTime = new Date(b.last_message?.created_at || 0).getTime();
        return bTime - aTime;
    });
    $: isLoading = Boolean($chatsQuery.isLoading);
    $: error = $chatsQuery.error ? apiErrorText($chatsQuery.error) : null;
    $: hasCachedChats = chatList.length > 0;

    $: migrateEphemeralDrafts(chatList, Object.values($draftsMap).filter((d): d is MessageDraft => d != null));

    // Reactive statements
    $: if (pendingChatId !== null && chatList.length) {
        trySelectChatById(pendingChatId);
    }

    $: if (chatList.length > 0 && get(loggedIn)) {
        const chatsToPrefetch = chatList
            .filter(chat => chat.id > 0 && !prefetchedChats.has(Number(chat.id)))
            .slice(0, PREFETCH_CHAT_COUNT);

        if (chatsToPrefetch.length > 0) {
            void (async () => {
                for (const chat of chatsToPrefetch) {
                    const chatId = Number(chat.id);
                    if (prefetchedChats.has(chatId)) continue;

                    const existing = queryClient.getQueryData(messageKeys.list(chatId));
                    if (existing) {
                        prefetchedChats.add(chatId);
                        continue;
                    }

                    try {
                        await queryClient.prefetchQuery({
                            queryKey: messageKeys.list(chatId),
                            queryFn: () => fetchMessages(chatId, { limit: 50 }),
                            staleTime: 60_000,
                        });
                        prefetchedChats.add(chatId);

                        if (chat.other_user?.id) {
                            const userId = Number(chat.other_user.id);
                            const existingProfile = queryClient.getQueryData(profileKeys.detail(userId));
                            if (!existingProfile) {
                                try {
                                    await queryClient.prefetchQuery({
                                        queryKey: profileKeys.detail(userId),
                                        queryFn: async () => {
                                            const res = await (await import('$lib/api')).makeRequest(`users/${userId}`, null, true, 'GET');
                                            if (!res.data) throw new Error('No profile data');
                                            return res.data;
                                        },
                                        staleTime: 5 * 60_000,
                                    });
                                } catch (e) {
                                    console.debug(`Failed to prefetch profile ${userId}:`, e);
                                }
                            }
                        }

                        if (chat.last_user?.id) {
                            const lastUserId = Number(chat.last_user.id);
                            const existingProfile = queryClient.getQueryData(profileKeys.detail(lastUserId));
                            if (!existingProfile) {
                                try {
                                    await queryClient.prefetchQuery({
                                        queryKey: profileKeys.detail(lastUserId),
                                        queryFn: async () => {
                                            const res = await (await import('$lib/api')).makeRequest(`users/${lastUserId}`, null, true, 'GET');
                                            if (!res.data) throw new Error('No profile data');
                                            return res.data;
                                        },
                                        staleTime: 5 * 60_000,
                                    });
                                } catch (e) {
                                    console.debug(`Failed to prefetch profile ${lastUserId}:`, e);
                                }
                            }
                        }
                    } catch (e) {
                        console.debug(`Failed to prefetch chat ${chatId}:`, e);
                    }
                }
            })();
        }
    }

    // Lifecycle hooks
    onMount(() => {
        const unsubscribeNavigation = chatNavigationTarget.subscribe((request) => {
            if (!request) {
                return;
            }

            if (request.requestId === lastHandledRequestId) {
                return;
            }

            lastHandledRequestId = request.requestId;
            const { chatId, messageId } = request;
            if (typeof chatId !== 'number') {
                return;
            }

            pendingChatId = chatId;
            trySelectChatById(chatId, messageId);
        });
        return () => {
            unsubscribeNavigation();
        };
    });

    // Event handlers
    function handleSelect(event: CustomEvent<{ chat: ChatPreview }>) {
        rememberSelectedChat(event.detail.chat);
        dispatch('select', event.detail);
    }

    function handleSearchSelect(event: CustomEvent<{ chat: ChatPreview; messageId?: number }>) {
        const { chat, messageId } = event.detail;
        if (messageId != null && selectedChatId != null && Number(chat.id) === Number(selectedChatId)) {
            requestMessageJump(Number(chat.id), messageId);
            return;
        }
        rememberSelectedChat(chat);
        dispatch('select', { chat });
        if (messageId != null) {
            requestMessageJump(Number(chat.id), messageId);
        }
    }

    const PANE_SHIFT = 40;
    function slidePane(_node: Element, x: number): TransitionConfig {
        return {
            duration: prefersReducedMotion() ? 0 : 200,
            easing: cubicOut,
            css: (t) => `opacity: ${t}; transform: translateX(${(1 - t) * x}px);`,
        };
    }
    function prefersReducedMotion(): boolean {
        return (
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        );
    }

    function handleSearchUserSelect(event: CustomEvent<{ user: UserPublic }>) {
        const { user } = event.detail;
        const existing = chatList.find(
            (c) => c.chat_type === ChatType.DM && c.other_user?.id === user.id
        );
        if (existing) {
            rememberSelectedChat(existing);
            dispatch('select', { chat: existing });
        } else {
            dispatch('startDm', { user });
        }
    }

    // Utility functions
    function trySelectChatById(chatId: number, messageId?: number) {
        const match = chatList.find((chat) => Number(chat.id) === chatId);
        if (match) {
            selectedChatId = Number(match.id);
            rememberSelectedChat(match);
            dispatch('select', { chat: match });
            pendingChatId = null;
            clearChatOpenRequest();
            if (messageId != null) {
                requestMessageJump(Number(match.id), messageId);
            }
        }
    }
</script>

<div class="list">
    {#if searchView.active}
        <div class="list-pane search-active" in:slidePane={PANE_SHIFT} out:slidePane={PANE_SHIFT}>
            <SearchResultsList
                view={searchView}
                {selectedChatId}
                {activeMessageId}
                messagesOnly={searchView.chatOnly}
                on:select={handleSearchSelect}
                on:userSelect={handleSearchUserSelect}
            />
        </div>
    {:else}
        <div class="list-pane" in:slidePane={-PANE_SHIFT} out:slidePane={-PANE_SHIFT}>
        {#if isLoading && !hasCachedChats}
            <div class="loading">{$_('chat_list.loading_chats')}</div>
        {:else if hasCachedChats}
            {#each chatList as chat (chat.id)}
                <ChatElement 
                    chat={chat}
                    selected={selectedChatId === Number(chat.id)}
                    on:select={handleSelect}
                />
            {/each}
        {:else if error}
            <div class="error">{error}</div>
        {:else}
            <div class="empty">{$_('chat_list.no_chats')}</div>
        {/if}
        </div>
    {/if}
</div>

<style>
    .list {
        position: relative;
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
        overflow: hidden;
        color: var(--color-text);
    }

    .list-pane {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-width: thin;
        scrollbar-color: var(--scrollbar-thumb) transparent;
    }

    .list-pane::-webkit-scrollbar {
        width: 6px;
    }

    .list-pane::-webkit-scrollbar-track {
        background: transparent;
    }

    .list-pane::-webkit-scrollbar-thumb {
        background: var(--scrollbar-thumb);
        border-radius: 3px;
        transition: background 0.2s ease;
    }

    .list-pane::-webkit-scrollbar-thumb:hover {
        background: var(--scrollbar-thumb-hover);
    }

    .list-pane::-webkit-scrollbar-thumb:active {
        background: var(--scrollbar-thumb-active);
    }

    .list-pane:hover {
        scrollbar-color: var(--scrollbar-thumb-hover) transparent;
    }

    .list-pane.search-active {
        overflow: hidden;
    }
    
    .list::-webkit-scrollbar {
        width: 6px;
    }
    
    .list::-webkit-scrollbar-track {
        background: transparent;
    }
    
    .list::-webkit-scrollbar-thumb {
        background: var(--scrollbar-thumb);
        border-radius: 3px;
        transition: background 0.2s ease;
    }
    
    .list::-webkit-scrollbar-thumb:hover {
        background: var(--scrollbar-thumb-hover);
    }
    
    .list::-webkit-scrollbar-thumb:active {
        background: var(--scrollbar-thumb-active);
    }
    
    .list {
        scrollbar-width: thin;
        scrollbar-color: var(--scrollbar-thumb) transparent;
    }

    .list :global(.chat-element:last-child) {
        border-bottom: none;
    }
    
    .list:hover {
        scrollbar-color: var(--scrollbar-thumb-hover) transparent;
    }
    
    .loading, .error, .empty {
        padding: 20px;
        text-align: center;
        opacity: 0.6;
    }

    @media (max-width: 576px) {
        .list-pane {
            padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
        }
    }
    
    .error {
        color: var(--color-danger);
    }
</style>
