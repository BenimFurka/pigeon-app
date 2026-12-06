<script lang="ts">
    import { onMount, tick } from 'svelte';
    import { writable, derived } from 'svelte/store';
    import { session } from '$lib/session';
    import Bar from "$lib/components/layout/Bar.svelte";
    import MessageList from "$lib/components/layout/MessageList.svelte";
    import ChatSearchListOverlay from "$lib/components/layout/ChatSearchListOverlay.svelte";
    import SearchJumpBar from "$lib/components/layout/SearchJumpBar.svelte";
    import SearchInput from "$lib/components/shared/SearchInput.svelte";
    import MessageInput from "$lib/components/layout/MessageInput.svelte";
    import FullMessageEditor from "$lib/components/layout/FullMessageEditor.svelte";
    import GlobalAudioPlayer from "$lib/components/layout/GlobalAudioPlayer.svelte";
    import { ChatType, type ChatPreview, type Chat, type MessageMedia, type PollMedia, type PendingAttachment } from '$lib/types/models';
    import ChatHeader from '$lib/components/layout/ChatHeader.svelte';
    import ChatAccessPrompt from '$lib/components/layout/ChatAccessPrompt.svelte';
    import { useChat, usePinnedMessage } from '$lib/queries/chats';
    import { type CreateQueryResult } from '@tanstack/svelte-query';
    import { useCurrentProfile } from '$lib/queries/profile';
    import ProfileModal from '$lib/components/forms/modals/ProfileModal.svelte';
    import { useCreateChat } from '$lib/queries/chats';
    import { createEventDispatcher } from 'svelte';
    import { wsService } from '$lib/ws-service';
    import { sendMessageWithAttachments } from '$lib/services/messageSender';
    import { setReadUpTo } from '$lib/stores/readReceipts';
    import { resolveReadersWatermark } from '$lib/utils/readReceipts';
    import { queryClient } from '$lib/query';
    import { chatKeys } from '$lib/queries/chats';
    import { Pin, X } from 'lucide-svelte';
    import { _, format } from 'svelte-i18n';
    import { renderMarkdownInline } from '$lib/utils/markdown';
    import { toOutboundMediaList } from '$lib/utils/media';
    import ChatInfoModal from '$lib/components/forms/modals/ChatInfoModal.svelte';
    import ChatUnavailableModal from '$lib/components/forms/modals/ChatUnavailableModal.svelte';
    import InviteLinkModal from '$lib/components/forms/modals/InviteLinkModal.svelte';
    import EditChatModal from '$lib/components/forms/modals/EditChatModal.svelte';
    import ManageMembersModal from '$lib/components/forms/modals/ManageMembersModal.svelte';
    import { requestMessageJump } from '$lib/stores/messageJump';
    import { fullEditRequest } from '$lib/stores/fullEdit';
    import { profileTarget, clearProfileRequest } from '$lib/stores/profilePrompt';
    import { resolveProfileByUsername } from '$lib/queries/profile';
    import { isModalOpen } from '$lib/stores/modalStack';
    import { Permission, hasPermission, canSendAny } from '$lib/utils/permissions';
    import {
        createDebouncedSearchTerm,
        SEARCH_MIN_LENGTH,
        searchChatOnly,
        requestSearchFocus,
    } from '$lib/stores/searchQuery';
    import { useSearch } from '$lib/queries/search';
    import { fetchMessagesAround, messageKeys } from '$lib/queries/messages';
    import { deleteDraft } from '$lib/queries/drafts';
    import { draftKeyFor } from '$lib/stores/drafts';
    import type { Message } from '$lib/types/models';

    // Props
    export let selectedChat: ChatPreview | null = null;
    export let onBack: () => void = () => {};
    export let isMobile: boolean = false;
    export let isVisible: boolean = true;

    // Event dispatcher
    const dispatch = createEventDispatcher<{ 
        select: { chat: ChatPreview },
        swipeStart: { deltaX: number },
        swipeMove: { deltaX: number },
        swipeEnd: void
    }>();

    // Queries and stores
    const currentUserQuery = useCurrentProfile();
    const createChat = useCreateChat();

    // State
    let chatQuery: CreateQueryResult<Chat, Error> | null = null;
    let chat: Chat | null = null;
    let replyToMessage: import("$lib/types/models").Message | null = null;
    let rightLayoutElement: HTMLDivElement | undefined;
    let messageInputComponent: any = null;
    
    let touchStartX = 0;
    let touchStartY = 0;
    let touchCurrentX = 0;
    let isSwiping = false;
    const SWIPE_EDGE_PX = 28;
    const SWIPE_ENGAGE_PX = 16;
    const CLOSE_THRESHOLD = 100;
    let edgeSwipeArmed = false;
    let swipeMoveDispatched = false;

    let isFullEditorOpen = false;
    let fullEditorDraft = '';
    let fullEditorPending: PendingAttachment[] = [];
    let editingMessage: import("$lib/types/models").Message | null = null;

    type MobileSearchMode = 'closed' | 'jump' | 'list';
    let mobileSearchMode: MobileSearchMode = 'closed';
    const mobileSearchTerm = writable('');
    const mobileSearchDebounced = createDebouncedSearchTerm(mobileSearchTerm);
    const mobileChatIdStore = writable<number | null>(null);
    $: mobileChatIdStore.set(selectedChat?.id != null && selectedChat.id > 0 ? Number(selectedChat.id) : null);
    const mobileSearchOptions = derived(mobileChatIdStore, (chatId) => ({
        scope: 'messages',
        chatId,
        limit: 500,
        enabled: chatId != null,
    }));
    const mobileSearchQuery = useSearch(mobileSearchDebounced, mobileSearchOptions);

    $: mobileMessages = $mobileSearchQuery.data?.messages ?? [];
    $: mobileMessagesTotal = $mobileSearchQuery.data?.totals?.messages ?? mobileMessages.length;
    $: mobileSearchLoading = $mobileSearchQuery.isFetching && mobileMessages.length === 0;
    $: mobileTermActive = $mobileSearchDebounced.trim().length >= SEARCH_MIN_LENGTH;
    $: mobileSearchChatTitle = selectedChat?.name
        || selectedChat?.other_user?.name
        || selectedChat?.other_user?.username
        || '';

    let mobileJumpIndex = -1;
    let lastMobileResults: unknown = null;
    $: if ($mobileSearchQuery.data !== lastMobileResults) {
        lastMobileResults = $mobileSearchQuery.data;
        mobileJumpIndex = mobileMessages.length ? 0 : -1;
        const cid = selectedChat?.id;
        if (cid != null && cid > 0 && mobileJumpIndex >= 0) {
            requestMessageJump(Number(cid), mobileMessages[mobileJumpIndex].message.id);
        }
    }
    $: if (mobileJumpIndex >= mobileMessages.length) {
        mobileJumpIndex = mobileMessages.length ? 0 : -1;
    }

    let mobileSearchInput: SearchInput;
    $: if (isMobile && mobileSearchMode !== 'closed' && selectedChat) {
        tick().then(() => mobileSearchInput.focus());
    }

    let chatUnavailableOpen = false;
    let chatUnavailableFor: number | null = null;

    function handleOpenFullEditor(event: CustomEvent<{ content: string; pending: PendingAttachment[] } | null>) {
        fullEditorDraft = event.detail?.content ?? '';
        fullEditorPending = event.detail?.pending ?? [];
        editingMessage = null;
        isFullEditorOpen = true;
    }

    function handleFullEditRequest(request: { message: import("$lib/types/models").Message; draft?: string; requestId: number } | null) {
        if (!request) return;
        editingMessage = request.message;
        fullEditorDraft = request.draft ?? request.message.content;
        fullEditorPending = [];
        isFullEditorOpen = true;
        fullEditRequest.set(null);
    }

    function handleSaveEdit(event: CustomEvent<{ messageId: number; content: string }>) {
        wsService.send({
            type: 'edit_message',
            data: { message_id: event.detail.messageId, content: event.detail.content }
        });
        editingMessage = null;
        fullEditorDraft = '';
        fullEditorPending = [];
        isFullEditorOpen = false;
    }

    function handleTouchStart(e: TouchEvent) {
        if (!isMobile || !isVisible) return;
        if ($isModalOpen) return;
        if ((e.target as Element)?.closest?.('.modal-backdrop, [role="dialog"], [role="alertdialog"]')) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        isSwiping = false;
        edgeSwipeArmed = touchStartX <= SWIPE_EDGE_PX;
        swipeMoveDispatched = false;
    }

    function handleTouchMove(e: TouchEvent) {
        if (!isMobile || !isVisible || !edgeSwipeArmed) return;
        if ($isModalOpen) {
            if (swipeMoveDispatched) dispatch('swipeEnd');
            resetSwipeGesture();
            return;
        }
        const touch = e.touches[0];
        touchCurrentX = touch.clientX;
        const deltaX = touchCurrentX - touchStartX;
        const deltaY = Math.abs(touch.clientY - touchStartY);

        if (!isSwiping) {
            if (deltaX <= SWIPE_ENGAGE_PX || deltaX <= deltaY) return;
            isSwiping = true;
        }
        if (e.cancelable) e.preventDefault();
        swipeMoveDispatched = true;
        dispatch('swipeMove', { deltaX });
    }

    function handleTouchEnd() {
        if ($isModalOpen) {
            if (swipeMoveDispatched) dispatch('swipeEnd');
            resetSwipeGesture();
            return;
        }
        const deltaX = touchCurrentX - touchStartX;

        if (isSwiping) {
            if (swipeMoveDispatched) dispatch('swipeEnd');
            if (deltaX > CLOSE_THRESHOLD) handleBackClick();
        }

        resetSwipeGesture();
    }

    function handleTouchCancel() {
        if (swipeMoveDispatched) dispatch('swipeEnd');
        resetSwipeGesture();
    }

    function resetSwipeGesture() {
        isSwiping = false;
        edgeSwipeArmed = false;
        swipeMoveDispatched = false;
        touchStartX = 0;
        touchStartY = 0;
        touchCurrentX = 0;
    }

    $: if ($isModalOpen && (isSwiping || swipeMoveDispatched)) {
        if (swipeMoveDispatched) dispatch('swipeEnd');
        resetSwipeGesture();
    }

    type RightPanel = 'chatInfo' | 'editChat' | 'manageMembers' | 'inviteLink' | 'avatarProfile';
    let activePanel: RightPanel | null = null;
    let panelOrigin: RightPanel | null = null;
    let avatarProfileUser: import("$lib/types/models").UserPublic | null = null;

    // Computed values
    $: currentUser = $currentUserQuery.data || null;
    $: isCreator = Boolean(chat?.owner_id === currentUser?.id);
    $: myMembership = currentUser && chat?.members ? chat.members.find(m => m.user_id === currentUser.id) : undefined;
    $: isChatLoading = Boolean(chatQuery ? ($chatQuery as any).isLoading : false);
    $: layoutVisibleClass = isMobile ? (isVisible ? 'mobile-visible' : 'mobile-hidden') : '';
    $: isEphemeralDm = Boolean(selectedChat && selectedChat.chat_type === ChatType.DM && selectedChat.id < 0);
    $: chatContext = {
        selectedChat,
        chat,
        currentUser,
        isCreator,
        myMembership,
        isChatLoading,
        isMobile,
        isEphemeralDm,
        replyToMessage,
        onUserClick: handleUserClick,
        onReply: handleReply,
        onClearReply: handleClearReply,
        updateChatUnreadCount
    };

    $: pinnedMessageQuery = (selectedChat?.id && selectedChat.id > 0)
        ? usePinnedMessage(selectedChat.id, { enabled: !!selectedChat })
        : null;
    $: pinnedMessage = $pinnedMessageQuery?.data ?? chat?.pinned_message ?? null;
    $: canUnpin = selectedChat?.chat_type === ChatType.DM
        ? Boolean(myMembership)
        : Boolean(myMembership && hasPermission(myMembership.permissions, Permission.PIN_MESSAGES));
    $: renderedPinnedContent = pinnedMessage?.content ? renderMarkdownInline(pinnedMessage.content, { mathPlaceholder: $_('common.formula') }) : '';

    function handleUnpinClick() {
        if (selectedChat?.id && selectedChat.id > 0 && pinnedMessage) {
            wsService.unpinMessage(Number(selectedChat.id), pinnedMessage.id);
        }
    }

    function handlePinnedClick() {
        if (selectedChat?.id && selectedChat.id > 0 && pinnedMessage) {
            requestMessageJump(Number(selectedChat.id), pinnedMessage.id);
        }
    }

    // Reactive statements
    $: {
        if (selectedChat?.id && selectedChat.id > 0) {
            const query = useChat(selectedChat.id, { enabled: !!selectedChat });
            chatQuery = query;
            // @ts-expect-error - TypeScript cannot correctly infer type of $chatQuery
            chat = $chatQuery?.data ?? null;
            if (chat && currentUser) {
                const watermark = resolveReadersWatermark(chat.chat_type, currentUser.id, chat.members);
                if (watermark != null) {
                    setReadUpTo(selectedChat.id, watermark);
                }
            }
        } else {
            chatQuery = null;
            chat = null;
        }
    }

    $: chatAccessError = ($chatQuery as any)?.error as (Error & { status?: number }) | undefined;
    $: if (
        selectedChat?.id != null &&
        selectedChat.id > 0 &&
        chatAccessError &&
        (chatAccessError.status === 403 || chatAccessError.status === 404) &&
        chatUnavailableFor !== selectedChat.id
    ) {
        chatUnavailableFor = selectedChat.id;
        chatUnavailableOpen = true;
    }

    function handleChatUnavailableClose() {
        chatUnavailableOpen = false;
        onBack();
    }

    $: if (selectedChat?.id != null && selectedChat.id > 0) {
        updateChatUnreadCount(selectedChat.id, 0);
    }

    let lastSelectedChatId: number | null = null;
    $: if (selectedChat?.id != null && selectedChat.id !== lastSelectedChatId) {
        lastSelectedChatId = selectedChat.id;
        mobileSearchMode = 'closed';
        mobileSearchTerm.set('');
        if (replyToMessage) {
            replyToMessage = null;
        }
    }
    $: if (selectedChat?.id == null) {
        mobileSearchMode = 'closed';
        activePanel = null;
        panelOrigin = null;
        avatarProfileUser = null;
    }
    
    // Event handlers
    function handleUserClick(event: CustomEvent) {
        avatarProfileUser = event.detail.user;
        panelOrigin = activePanel;
        activePanel = 'avatarProfile';
    }

    function closePanel() {
        activePanel = panelOrigin;
        panelOrigin = null;
        if (activePanel !== 'avatarProfile') avatarProfileUser = null;
    }

    function handleOpenChatInfo() { panelOrigin = null; activePanel = 'chatInfo'; }

    function handleMessageFromDMChatInfo() { closePanel(); }
    function handleEditChat() { panelOrigin = 'chatInfo'; activePanel = 'editChat'; }
    function handleManageMembers() { panelOrigin = 'chatInfo'; activePanel = 'manageMembers'; }
    function handleInviteLink() { panelOrigin = 'chatInfo'; activePanel = 'inviteLink'; }

    function handleChatUpdated(updatedChat: any) {
        if (selectedChat) selectedChat = { ...selectedChat, ...updatedChat };
        activePanel = 'chatInfo';
        panelOrigin = null;
    }
    
    function handleMessageToUser() {
        if (!avatarProfileUser?.id) return;
        const targetUser = avatarProfileUser;
        activePanel = null;
        panelOrigin = null;
        avatarProfileUser = null;
        replyToMessage = null;
        
        const ephemeralChat: ChatPreview = {
            id: -Number(targetUser.id),
            chat_type: ChatType.DM,
            name: null,
            description: null,
            avatar_url: null,
            is_public: false,
            member_count: 2,
            last_message: null,
            last_user: null,
            other_user: targetUser,
        };
        dispatch('select', { chat: ephemeralChat });
    }
    
    function handleReply(event: CustomEvent) { replyToMessage = event.detail.message || null; }
    function handleClearReply() { replyToMessage = null; }

    async function handleRestoreReply(event: CustomEvent<{ messageId: number }>) {
        const chatId = selectedChat?.id;
        const messageId = event.detail.messageId;
        if (!chatId || chatId <= 0 || !messageId) return;

        const numericChatId = Number(chatId);
        const cached = queryClient.getQueryData<Message[]>(messageKeys.list(numericChatId));
        let found = cached?.find((m) => m.id === messageId) ?? null;

        if (!found) {
            try {
                const ctx = await fetchMessagesAround(numericChatId, messageId, 1, 0);
                found = ctx.messages.find((m) => m.id === ctx.targetId)
                    ?? ctx.messages.find((m) => m.id === messageId)
                    ?? null;
            } catch (err) {
                console.debug('[RightLayout] Failed to load draft reply message:', err);
            }
        }

        if (found && selectedChat?.id === chatId) {
            replyToMessage = found;
        }
    }

    function handleSearchRequest() {
        if (isMobile) {
            mobileSearchMode = 'jump';
            mobileSearchTerm.set('');
        } else {
            searchChatOnly.set(true);
            requestSearchFocus();
        }
    }

    function closeMobileSearch() {
        mobileSearchMode = 'closed';
        mobileSearchTerm.set('');
    }

    function jumpMobileTo(index: number) {
        const item = mobileMessages.at(index);
        const chatId = selectedChat?.id;
        if (!item || chatId == null || chatId <= 0) return;
        mobileJumpIndex = index;
        requestMessageJump(Number(chatId), item.message.id);
    }

    function handleMobilePrev() {
        if (mobileJumpIndex > 0) jumpMobileTo(mobileJumpIndex - 1);
    }

    function handleMobileNext() {
        if (mobileJumpIndex < mobileMessages.length - 1) jumpMobileTo(mobileJumpIndex + 1);
    }

    function handleMobileListSelect(messageId: number) {
        const chatId = selectedChat?.id;
        if (chatId == null || chatId <= 0) return;
        requestMessageJump(Number(chatId), messageId);
        closeMobileSearch();
    }

    function handleKeyDown(event: KeyboardEvent) {
        if (event.key !== 'Escape') return;
        if ($isModalOpen) return;
        if (isFullEditorOpen) {
            isFullEditorOpen = false;
            return;
        }
        if (isMobile && mobileSearchMode !== 'closed') {
            closeMobileSearch();
            return;
        }
        if (selectedChat) {
            onBack();
            replyToMessage = null;
        }
    }
    
    function handleBackClick() {
        if (isMobile && mobileSearchMode !== 'closed') {
            closeMobileSearch();
            return;
        }
        onBack();
        replyToMessage = null;
    }

    function handleCreatePoll(event: CustomEvent<{ poll: any }>) {
        const poll = event.detail.poll;
        const pollMedia: PollMedia = {
            type: 'Poll',
            id: poll.id,
            question: poll.question,
            options: poll.options.map((opt: any) => ({
                text: opt.text,
                votes_count: opt.votes_count,
                is_correct: opt.is_correct
            })),
            allows_multiple: poll.allows_multiple,
            anonymous: poll.anonymous,
            is_quiz: poll.is_quiz,
            allow_revote: poll.allow_revote,
            explanation: poll.explanation,
            correct_option_indexes: poll.correct_option_indexes,
            close_period: poll.close_period,
            has_voted: false,
            user_voted_options: []
        };

        if (messageInputComponent && messageInputComponent.handleSubmit) {
            messageInputComponent.handleSubmit(undefined, [pollMedia]);
        } else if (selectedChat && selectedChat.id > 0) {
            wsService.send({
                type: 'send_message',
                data: { chat_id: selectedChat.id, content: '', media: toOutboundMediaList([pollMedia]) }
            });
        }
    }

    function updateChatUnreadCount(chatId: number, unreadCount: number = 0, lastReadMessageId?: number) {
        queryClient.setQueryData<import('$lib/types/models').ChatPreview[] | undefined>(chatKeys.previews(), (prev) => {
            if (!prev) return prev;
            const idx = prev.findIndex((c) => Number(c.id) === Number(chatId));
            if (idx === -1) return prev;
            const chat = prev[idx];
            const next = [...prev];
            next[idx] = { 
                ...chat, 
                unread_count: unreadCount,
                ...(lastReadMessageId && { last_read_message_id: lastReadMessageId })
            };
            return next;
        });
    }

    async function sendEphemeralMessage(
        content: string,
        pending?: PendingAttachment[],
        media?: MessageMedia[]
    ) {
        if (!isEphemeralDm) return;
        const trimmed = content.trim();
        const otherId = selectedChat?.other_user?.id;
        if ((!trimmed && !pending?.length && !media?.length) || !otherId) return;
        try {
            const result = await $createChat.mutateAsync({
                chat_type: ChatType.DM,
                is_public: false,
                member_ids: [otherId],
            } as any);
            if (result.id) {
                void deleteDraft(-Number(otherId));
                dispatch('select', { chat: result });
                if (pending && pending.length > 0) {
                    await sendMessageWithAttachments({
                        chatId: result.id,
                        content: trimmed,
                        pending,
                        extraMedia: media?.length ? media : undefined,
                    });
                } else {
                    await wsService.send({
                        type: 'send_message',
                        data: {
                            chat_id: result.id,
                            content: trimmed,
                            ...(media?.length ? { media: toOutboundMediaList(media) } : {})
                        }
                    } as any);
                }
            }
        } catch (e) {
            console.error('Failed to create DM and send message', e);
        }
    }

    let lastProfileRequestId = 0;
    const unsubscribeProfile = profileTarget.subscribe((request) => {
        if (!request || request.requestId === lastProfileRequestId) return;
        lastProfileRequestId = request.requestId;
        clearProfileRequest();
        void resolveProfileByUsername(request.username).then((user) => {
            if (!user) return;
            avatarProfileUser = user;
            panelOrigin = null;
            activePanel = 'avatarProfile';
        });
    });

    onMount(() => {
        const unsubscribeFullEdit = fullEditRequest.subscribe(handleFullEditRequest);
        if (rightLayoutElement) {
            rightLayoutElement.addEventListener('keydown', handleKeyDown);
            rightLayoutElement.addEventListener('touchstart', handleTouchStart, { passive: true });
            rightLayoutElement.addEventListener('touchmove', handleTouchMove, { passive: false });
            rightLayoutElement.addEventListener('touchend', handleTouchEnd);
            rightLayoutElement.addEventListener('touchcancel', handleTouchCancel);
        }
        return () => {
            unsubscribeProfile();
            unsubscribeFullEdit();
            if (rightLayoutElement) {
                rightLayoutElement.removeEventListener('keydown', handleKeyDown);
                rightLayoutElement.removeEventListener('touchstart', handleTouchStart);
                rightLayoutElement.removeEventListener('touchmove', handleTouchMove);
                rightLayoutElement.removeEventListener('touchend', handleTouchEnd);
                rightLayoutElement.removeEventListener('touchcancel', handleTouchCancel);
            }
        };
    });
</script>

<div 
    id="right-layout" 
    class={`right-layout ${layoutVisibleClass}`} 
    class:swiping={isSwiping}
    bind:this={rightLayoutElement} 
    tabindex="-1"
    style={isSwiping ? `transform: translateX(${Math.max(0, touchCurrentX - touchStartX)}px); transition: none;` : ''}
>
    <Bar noCenter={true}>
        <div class="bar-layer header-layer" class:active={!(isMobile && mobileSearchMode !== 'closed' && selectedChat)}>
            <ChatHeader
                {chatContext}
                on:back={handleBackClick}
                on:openChatInfo={handleOpenChatInfo}
                on:createPoll={handleCreatePoll}
                on:search={handleSearchRequest}
            />
        </div>
        {#if isMobile}
        <div class="bar-layer search-layer" class:active={mobileSearchMode !== 'closed' && Boolean(selectedChat)}>
            <div class="mobile-search-field">
                <SearchInput
                    bind:this={mobileSearchInput}
                    placeholder={$format('chat_search.placeholder', { values: { chat: mobileSearchChatTitle } })}
                    loading={mobileSearchLoading}
                    bind:value={$mobileSearchTerm}
                    showClear={false}
                />
            </div>
            <button
                type="button"
                class="search-close"
                on:click={closeMobileSearch}
                aria-label={$_('chat_search.close_search')}
            >
                <X size={18} />
            </button>
        </div>
        {/if}
    </Bar>

    {#if pinnedMessage && !(isMobile && mobileSearchMode !== 'closed')}
    <div class="pinned-message-sticky">
        <div
            class="pinned-message-banner"
            role="button"
            tabindex="0"
            on:click={handlePinnedClick}
            on:keydown={(e) => e.key === 'Enter' && handlePinnedClick()}
            title={$_('pinned_message.jump')}
        >
            <Pin size={16} class="pin-icon" />
            <div class="pinned-message-content">
                <span class="pinned-message-title">{$_('pinned_message.title')}</span>
                {#if pinnedMessage.content}
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                    <span class="pinned-message-text markdown-inline">{@html renderedPinnedContent}</span>
                {:else}
                    <span class="pinned-message-text">{$_('pinned_message.media')}</span>
                {/if}
            </div>
            {#if canUnpin}
            <button
                class="pinned-message-unpin"
                on:click|stopPropagation={handleUnpinClick}
                title={$_('pinned_message.unpin')}
                aria-label={$_('pinned_message.unpin')}
            >
                <X size={14} />
            </button>
            {/if}
        </div>
    </div>
    {/if}

    {#if !(isMobile && mobileSearchMode !== 'closed')}
    <div class="audio-player-sticky">
        <GlobalAudioPlayer />
    </div>
    {/if}

    <div class="chat-body">
        <MessageList
            {chatContext}
            menuContext="main"
            on:reply={handleReply}
        />
        {#if isMobile && mobileSearchMode === 'list' && selectedChat?.id != null && selectedChat.id > 0}
            {#key selectedChat.id}
                <ChatSearchListOverlay
                    results={mobileMessages}
                    isLoading={mobileSearchLoading}
                    termActive={mobileTermActive}
                    on:select={(event) => handleMobileListSelect(event.detail.messageId)}
                    on:close={closeMobileSearch}
                />
            {/key}
        {/if}
    </div>

    {#if selectedChat && !(isMobile && (mobileSearchMode === 'list' || (mobileSearchMode === 'jump' && mobileTermActive)))}
        {#if isEphemeralDm}
            <MessageInput
                {chatContext}
                chatId={null}
                on:ephemeralSend={({ detail }) => void sendEphemeralMessage(detail.content, detail.pending, detail.media)}
                on:restoreReply={handleRestoreReply}
                bind:this={messageInputComponent}
                on:openFullEditor={handleOpenFullEditor}
            />
        {:else if (selectedChat.chat_type === ChatType.DM) || (myMembership && canSendAny(myMembership.permissions)) || (selectedChat.chat_type === ChatType.CHANNEL && isCreator)}
            <MessageInput
                {chatContext}
                chatId={Number(selectedChat.id)}
                {myMembership}
                on:restoreReply={handleRestoreReply}
                bind:this={messageInputComponent}
                on:openFullEditor={handleOpenFullEditor}
            />
        {:else}
            <ChatAccessPrompt {chatContext} />
        {/if}
    {/if}

    {#if isMobile && mobileSearchMode === 'jump' && mobileTermActive && selectedChat}
        <SearchJumpBar
            index={mobileJumpIndex}
            total={mobileMessagesTotal}
            itemCount={mobileMessages.length}
            preview={mobileJumpIndex >= 0 ? mobileMessages[mobileJumpIndex]?.message.content ?? '' : ''}
            on:prev={handleMobilePrev}
            on:next={handleMobileNext}
        >
            <button
                type="button"
                class="jump-bar-action"
                on:click={() => (mobileSearchMode = 'list')}
            >
                {$_('chat_search.list_view')}
            </button>
        </SearchJumpBar>
    {/if}

    {#if activePanel === 'avatarProfile' && avatarProfileUser}
        <ProfileModal
            user={avatarProfileUser}
            open={true}
            on:close={closePanel}
            on:message={handleMessageToUser}
        />
    {/if}

    {#if selectedChat && (chat || selectedChat.chat_type === ChatType.DM)}
        {#if activePanel === 'chatInfo'}
            {#if selectedChat.chat_type === ChatType.DM}
                {#if selectedChat.other_user}
                    <ProfileModal
                        user={selectedChat.other_user}
                        open={true}
                        on:close={closePanel}
                        on:message={handleMessageFromDMChatInfo}
                    />
                {/if}
            {:else if chat}
                <ChatInfoModal
                    {chat}
                    chatPreview={selectedChat}
                    open={true}
                    on:close={closePanel}
                    on:edit={handleEditChat}
                    on:manageMembers={handleManageMembers}
                    on:invite={handleInviteLink}
                    on:userClick={handleUserClick}
                />
            {/if}
        {/if}

        {#if activePanel === 'editChat'}
            <EditChatModal
                chat={selectedChat}
                open={true}
                isCreator={isCreator}
                myMembership={myMembership}
                on:close={closePanel}
                on:save={({ detail }) => handleChatUpdated(detail.chat)}
                on:back={closePanel}
            />
        {/if}

        {#if activePanel === 'manageMembers' && chat}
            <ManageMembersModal
                {chat}
                open={true}
                on:close={closePanel}
                on:back={closePanel}
                on:userClick={handleUserClick}
            />
        {/if}

        {#if activePanel === 'inviteLink' && chat}
            <InviteLinkModal
                chatId={chat.id}
                chatName={selectedChat.name ?? ''}
                open={true}
                on:close={closePanel}
                on:back={closePanel}
            />
        {/if}
    {/if}

    <ChatUnavailableModal
        open={chatUnavailableOpen}
        on:close={handleChatUnavailableClose}
    />

    <FullMessageEditor
        isOpen={isFullEditorOpen}
        chatId={selectedChat?.id && selectedChat.id > 0 ? Number(selectedChat.id) : null}
        {chatContext}
        initialDraft={fullEditorDraft}
        initialPending={fullEditorPending}
        {editingMessage}
        on:saveEdit={handleSaveEdit}
        on:close={(event) => {
            const { draft = '', pending = [], mobileSelection = null } = event.detail ?? {};
            const wasEditing = editingMessage != null;
            fullEditorDraft = '';
            fullEditorPending = [];
            editingMessage = null;
            isFullEditorOpen = false;
            if (!wasEditing) {
                messageInputComponent?.openComposerWith?.(draft, pending, mobileSelection);
            }
        }}
        on:send={async (event) => {
            const { content, media, pending } = event.detail;
            const draftKey = draftKeyFor(selectedChat);

            if (selectedChat && selectedChat.id > 0) {
                if (pending && pending.length > 0) {
                    try {
                        await sendMessageWithAttachments({
                            chatId: selectedChat.id,
                            content,
                            replyTo: replyToMessage?.id ?? undefined,
                            pending,
                            extraMedia: media?.length ? media : undefined,
                        });
                    } catch (err) {
                        console.error('[RightLayout] Failed to send message with attachments:', err);
                    }
                } else {
                    session.addOptimisticMessage(selectedChat.id, content, {
                        reply_to: replyToMessage?.id ?? undefined,
                        media: media?.length ? media : undefined,
                    });

                    const messageData = {
                        chat_id: selectedChat.id,
                        content,
                        reply_to: replyToMessage?.id,
                        ...(media?.length ? { media: toOutboundMediaList(media) } : {}),
                    };

                    wsService.send({ type: 'send_message', data: messageData });
                }
                if (draftKey != null) void deleteDraft(draftKey);
                fullEditorDraft = '';
            } else if (isEphemeralDm) {
                await sendEphemeralMessage(content, pending, media);
                fullEditorDraft = '';
            }
        }}
    />
</div>

<style>
    .right-layout {
        display: flex;
        flex-direction: column;
        flex: 1;
        height: 100%;
        overflow: visible; 
        min-width: 0;
        outline: none;
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        background: var(--color-bg);
    }
    
    .right-layout:focus { outline: none; }
    .right-layout.mobile-hidden { transform: translateX(100%); pointer-events: none; }
    .right-layout.mobile-visible { transform: translateX(0); }

    .pinned-message-sticky {
        position: sticky;
        top: 45px;
        z-index: 100;
        flex-shrink: 0;
        background: var(--color-bg-elevated);
    }

    .pinned-message-banner {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 12px;
        background: var(--color-bg-elevated);
        cursor: pointer;
    }

    .pin-icon {
        flex-shrink: 0;
        color: var(--color-accent);
        transform: rotate(45deg);
    }

    .pinned-message-content {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .pinned-message-title {
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: var(--color-accent);
    }

    .pinned-message-text {
        font-size: 13px;
        color: var(--color-text-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.35;
        display: flex;
        align-items: center;
        gap: 4px;
    }

    .pinned-message-unpin {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 4px;
        border: none;
        background: transparent;
        color: var(--color-text-muted);
        cursor: pointer;
        border-radius: 4px;
    }

    .pinned-message-unpin:hover {
        background: var(--overlay-hover);
        color: var(--color-text);
    }

    .audio-player-sticky {
        position: sticky;
        top: 45px;
        z-index: 100;
        flex-shrink: 0;
    }

    .chat-body {
        position: relative;
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
    }

    .chat-body :global(.chat-search-panel) {
        position: absolute;
        inset: 0;
        z-index: 120;
    }

    .bar-layer {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 6px 6px var(--radius-md);
        min-width: 0;
        opacity: 0;
        transform: translateX(16px);
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.18s ease;
    }

    .header-layer {
        transform: translateX(-16px);
    }

    .bar-layer.active {
        opacity: 1;
        transform: translateX(0);
        pointer-events: auto;
    }

    .bar-layer :global(.chat-header) {
        flex: 1 1 auto;
        min-width: 0;
    }

    @media (prefers-reduced-motion: reduce) {
        .bar-layer {
            transition: none;
        }
    }

    .search-close {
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
        flex-shrink: 0;
        padding: 0;
    }

    .search-close:hover {
        background: var(--overlay-hover);
    }

    .mobile-search-field {
        flex: 1 1 auto;
        min-width: 0;
    }

    :global(.jump-bar-action) {
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-accent);
        font-size: 0.85rem;
        font-weight: 600;
        padding: 6px 10px;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
    }

    :global(.jump-bar-action:hover) {
        background: var(--overlay-hover);
    }
</style>