<script lang="ts">
    import { onMount, tick } from 'svelte';
    import Message from '$lib/components/shared/Message.svelte';
    import { fetchMessages, fetchMessagesAround, mergeLocalMessages, messageKeys, useMessages } from '$lib/queries/messages';
    import { messageJumpTarget, clearMessageJumpRequest } from '$lib/stores/messageJump';
    import { chatNavigationTarget, clearChatOpenRequest } from '$lib/stores/chatNavigation';
    import { useChat } from '$lib/queries/chats';
    import { useCurrentProfile } from '$lib/queries/profile';
    import type { Message as MessageType, ChatMember } from '$lib/types/models';
    import { queryClient } from '$lib/query';
    import { formatDateHeader } from '$lib/datetime';
    import { ChevronDown } from 'lucide-svelte';
    import { ChatType } from '$lib/types/models';
    import { wsService } from '$lib/ws-service';
    import { isMostlyVisible } from '$lib/utils/visibility';
    import { clampScrollTop, resolveHeightShift } from '$lib/utils/chatbarScroll';
    import { pageActive } from '$lib/stores/pageActivity';
    import { _, format } from 'svelte-i18n';

    import { apiErrorText } from '$lib/errors';    
    // Profile query
    const profileQuery = useCurrentProfile();
    
    // Props
    export let chatContext: {
        selectedChat: any;
        chat: any;
        myMembership: ChatMember | undefined;
        replyToMessage: MessageType | null;
        onReply: (event: CustomEvent<{ message: MessageType }>) => void;
        updateChatUnreadCount: (chatId: number, unreadCount?: number, lastReadMessageId?: number) => void;
    };
    export let menuContext: string = 'main';
    

    // Constants
    const PAGE_SIZE = 50;
    const SCROLL_TOP_THRESHOLD_PX = 120;
    const MARK_READ_THROTTLE_MS = 400;
    const SCROLL_ASSIGN_EPSILON_PX = 1;
    const NATIVE_SCROLL_ANCHORING =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('overflow-anchor', 'auto');

    // State
    let messageList: MessageType[] = [];
    let messagesContainer: HTMLDivElement | undefined;
    let replyToMap: Map<number, MessageType> = new Map();
    const loadedChats = new Set<number>();
    let lastMarkReadMessageId = 0;
    let lastNewestMessageId = 0;
    let markReadTimer: ReturnType<typeof setTimeout> | null = null;
    let markReadPending = false;
    const viewedMessageIds = new Map<number, Set<number>>();
    let isLoadingOlder = false;
    let hasMoreOlder = true;
    let isLoadingNewer = false;
    let hasMoreNewer = false;
    let didInitialScroll = false;
    let lastChatId: number | null = null;
    let lastMessageCount = 0;
    let isUserAtBottom = true;
    let isJumping = false;
    let pendingScrollMessageId: number | null = null;
    let flashMessageId: number | null = null;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;
    let floatingDate: string | null = null;
    let lastScrollTopForDate = 0;
    let observedHeight: number | null = null;
    const SCROLL_BOTTOM_THRESHOLD_PX = 120;

    // Computed values
    $: chatId = chatContext.selectedChat ? (chatContext.selectedChat.id > 0 ? Number(chatContext.selectedChat.id) : null) : null;
    $: lastReadMessageId = chatContext.selectedChat?.last_read_message_id ?? null;
    $: myMembership = chatContext.myMembership;
    $: chatType = chatContext.chat?.chat_type || chatContext.selectedChat?.chat_type || null;
    $: effectiveChatType = chatType || $chatQuery?.data?.chat_type || null;

    // Queries
    $: messagesQuery = chatId ? useMessages(chatId, { enabled: !!chatId, params: { limit: PAGE_SIZE } }) : null;
    $: chatQuery = chatId && !chatType ? useChat(chatId, { enabled: !!chatId && !chatType }) : null;

    let queryChatId: number | null = null;
    $: if (chatId) {
        queryChatId = chatId;
    }

    $: if (effectiveChatType === ChatType.CHANNEL && didInitialScroll) {
        void tick().then(() => sendVisibleViews());
    }
    $: groupedMessages = (() => {
        const groups: { dayKey: string; dateHeader: string; messages: MessageType[] }[] = [];
        let prevDayKey = '';
        for (let i = 0; i < messageList.length; i++) {
            const message = messageList[i];
            const dayKey = message.created_at.slice(0, 10); // YYYY-MM-DD
            if (dayKey !== prevDayKey) {
                groups.push({
                    dayKey,
                    dateHeader: formatDateHeader(message.created_at, $format),
                    messages: [message]
                });
                prevDayKey = dayKey;
            } else {
                groups[groups.length - 1].messages.push(message);
            }
        }
        return groups;
    })();
    $: firstUnreadMessageId = lastReadMessageId != null
        ? (messageList.find((m) => m.id > 0 && m.id > lastReadMessageId! && m.sender_id !== $profileQuery.data?.id)?.id ?? null)
        : null;
    $: messagesError = messagesQuery && $messagesQuery?.error ? apiErrorText($messagesQuery.error) : null;
    $: messagesLoading = Boolean(messagesQuery && $messagesQuery?.isLoading);

    // Reactive statements
    $: if (chatId && messagesQuery && queryChatId === chatId) {
        const data = $messagesQuery?.data || [];

        const switchedChat = chatId !== lastChatId;
        if (switchedChat) {
            lastChatId = chatId;
            didInitialScroll = false;
            hasMoreOlder = true;
            hasMoreNewer = false;
            isLoadingNewer = false;
            pendingScrollMessageId = null;
            replyToMap = new Map();
            lastMessageCount = 0;
            lastMarkReadMessageId = 0;
            lastNewestMessageId = 0;
            floatingDate = null;
            lastScrollTopForDate = 0;
            const switchedFromChatId = chatId;
            void tick().then(() => {
                if (messagesContainer && chatId === switchedFromChatId) {
                    messagesContainer.scrollTop = messagesContainer.scrollHeight;
                }
            });
        }

        if (data !== messageList) {
            const hasChanged =
                data.length !== messageList.length ||
                data.some((msg: MessageType, i: number) => {
                    const prev = messageList.at(i);
                    if (!prev) return true;
                    if (msg.id !== prev.id) return true;
                    if (msg.content !== prev.content) return true;
                    if (msg.edited_at !== prev.edited_at) return true;
                    if ((msg.views_count ?? 0) !== (prev.views_count ?? 0)) return true;
                    if ((msg as any).status !== (prev as any).status) return true;
                    if ((msg.reactions?.length ?? 0) !== (prev.reactions?.length ?? 0)) return true;
                    const mLen = msg.media?.length ?? 0;
                    const pLen = prev.media?.length ?? 0;
                    if (mLen !== pLen) return true;
                    if (mLen > 0 && msg.media![0].type !== prev.media![0].type) return true;
                    return false;
                });

            if (hasChanged) {
                const prevScrollTop = messagesContainer?.scrollTop ?? 0;
                const prevScrollHeight = messagesContainer?.scrollHeight ?? 0;

                messageList = data;

                if (data.length > 0) {
                    import('$lib/queries/polls').then(({ storePollFromMessage }) => {
                        const currentUserId = $profileQuery.data?.id || null;
                        data.forEach(message => {
                            if (message.media && message.media.length > 0) {
                                const pollMedia = message.media.find(m => m.type === 'Poll');
                                if (pollMedia) {
                                    storePollFromMessage(message, currentUserId);
                                }
                            }
                        });
                    });
                }

                if (!switchedChat && messagesContainer && prevScrollHeight > 0 && !NATIVE_SCROLL_ANCHORING) {
                    const container = messagesContainer;
                    requestAnimationFrame(() => {
                        const newScrollHeight = container.scrollHeight;
                        const delta = newScrollHeight - prevScrollHeight;
                        if (delta !== 0) {
                            container.scrollTop = prevScrollTop + delta;
                        }
                    });
                }
            }
        }

        if (messageList.length > lastMessageCount && lastMessageCount > 0 && isUserAtBottom && !isJumping) {
            setTimeout(() => scrollToBottom('new messages'), 0);
        }
        if (messageList.length > lastMessageCount && lastMessageCount > 0) {
            scheduleMarkRead(0);
        }

        lastMessageCount = messageList.length;

        const newestId = messageList.length ? messageList[messageList.length - 1].id : 0;
        if (newestId > lastNewestMessageId) {
            if (lastNewestMessageId > 0) scheduleMarkRead(0);
            lastNewestMessageId = newestId;
        }

        messageList.forEach(msg => {
            if (msg.reply_to_message_id && !replyToMap.has(msg.reply_to_message_id)) {
                const replyTo = messageList.find(m => m.id === msg.reply_to_message_id);
                if (replyTo) {
                    replyToMap.set(msg.reply_to_message_id, replyTo);
                }
            }
        });

        if (!didInitialScroll && messageList.length > 0 && messageList.length < PAGE_SIZE && !($messagesQuery?.isLoading)) {
            hasMoreOlder = false;
        }

        if (!didInitialScroll && messageList.length > 0 && !($messagesQuery?.isLoading)) {
            didInitialScroll = true;
            const firstUnreadId = getFirstUnreadMessageId();
            setTimeout(() => scrollToInitialPosition(firstUnreadId), 0);
            setTimeout(() => scheduleMarkRead(0), 300);
        }

        if (chatId && !loadedChats.has(chatId) && !($messagesQuery?.isLoading)) {
            loadedChats.add(chatId);
            void (async () => {
                try {
                    await $messagesQuery?.refetch();
                } catch {  }
            })();
        }
    }

    $: if ($pageActive && didInitialScroll && chatId) {
        scheduleMarkRead(50);
    }


    // Utility functions
    function isMobileDevice(): boolean {
        return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    }

    function scrollToBottom(reason: string = 'manual') {
        if (!messagesContainer) return;
        const target = clampScrollTop(
            messagesContainer.scrollHeight,
            messagesContainer.scrollHeight,
            messagesContainer.clientHeight
        );
        if (Math.abs(target - messagesContainer.scrollTop) < SCROLL_ASSIGN_EPSILON_PX) return;
        messagesContainer.scrollTop = target;
    }

    function getFirstUnreadMessageId(): number | null {
        if (lastReadMessageId == null) return null;
        const first = messageList.find((m) => m.id > 0 && m.id > lastReadMessageId!);
        return first?.id ?? null;
    }

    function scrollToInitialPosition(firstUnreadId: number | null) {
        if (!messagesContainer) return;
        const container = messagesContainer;
        if (firstUnreadId != null) {
            setTimeout(() => {
                const el = container.querySelector(`[data-message-id="${firstUnreadId}"]`);
                if (el) {
                    const containerRect = container.getBoundingClientRect();
                    const elementRect = (el as HTMLElement).getBoundingClientRect();
                    const relativeTop = elementRect.top - containerRect.top + container.scrollTop;
                    container.scrollTop = relativeTop - 50;
                } else {
                    scrollToBottom('initial: unread not rendered');
                }
            }, 50);
        } else {
            scrollToBottom('initial');
        }
    }

    function isAtBottom(): boolean {
        if (!messagesContainer) return true;
        const threshold = 50;
        return messagesContainer.scrollHeight - messagesContainer.scrollTop - messagesContainer.clientHeight <= threshold;
    }

    $: if ($messageJumpTarget && chatId && $messageJumpTarget.chatId === chatId) {
        const targetId = $messageJumpTarget.messageId;
        clearMessageJumpRequest();
        void scrollToMessageById(targetId);
    }

    let lastNavRequestId = 0;
    $: if ($chatNavigationTarget && chatId && $chatNavigationTarget.chatId === chatId) {
        const nav = $chatNavigationTarget;
        if (nav.requestId !== lastNavRequestId) {
            lastNavRequestId = nav.requestId;
            if (nav.messageId != null) {
                pendingScrollMessageId = nav.messageId;
            }
            clearChatOpenRequest();
        }
    }

    $: if (pendingScrollMessageId != null && messageList.length > 0 && chatId && didInitialScroll) {
        const targetId = pendingScrollMessageId;
        pendingScrollMessageId = null;
        void scrollToMessageById(targetId);
    }

    function mergeMessages(prev: MessageType[], incoming: MessageType[]): MessageType[] {
        const byId = new Map<number, MessageType>();
        for (const m of prev) byId.set(m.id, m);
        for (const m of incoming) byId.set(m.id, m);
        return Array.from(byId.values()).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
    }

    function getEmptyStateText() {
        switch (effectiveChatType) {
            case ChatType.DM:
                return {
                    title: $_('message_list.no_messages'),
                    hint: $_('message_list.start_conversation')
                };
            case ChatType.GROUP:
                return {
                    title: $_('message_list.no_group_messages'),
                    hint: $_('message_list.start_group_dialog')
                };
            case ChatType.CHANNEL:
                return {
                    title: $_('message_list.no_posts'),
                    hint: $_('message_list.subscribe_for_updates')
                };
            case ChatType.SAVED:
                return {
                    title: $_('message_list.saved_empty_title'),
                    hint: $_('message_list.saved_empty_hint')
                };
            default:
                return {
                    title: $_('message_list.no_messages'),
                    hint: $_('message_list.start_conversation')
                };
        }
    }

    function serverMessageIds(chatId: number): MessageType[] {
        const cached = queryClient.getQueryData<MessageType[]>(messageKeys.list(chatId));
        return cached && cached.length ? cached : messageList;
    }

    function oldestServerMessageId(chatId: number): number | null {
        const messages = serverMessageIds(chatId);
        for (let i = 0; i < messages.length; i++) {
            if (messages[i].id > 0) return messages[i].id;
        }
        return null;
    }

    function newestServerMessageId(chatId: number): number | null {
        const messages = serverMessageIds(chatId);
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].id > 0) return messages[i].id;
        }
        return null;
    }

    async function loadOlderMessages() {
        if (!chatId) return;
        if (!messagesContainer) return;
        if (isLoadingOlder) return;
        if (!hasMoreOlder) return;
        if (messageList.length === 0) return;

        const oldestId = oldestServerMessageId(chatId);
        if (oldestId == null) return;

        const targetChatId = chatId;
        isLoadingOlder = true;
        const prevScrollHeight = messagesContainer.scrollHeight;
        const prevScrollTop = messagesContainer.scrollTop;

        try {
            const older = await fetchMessages(targetChatId, { limit: PAGE_SIZE, before_id: oldestId });

            queryClient.setQueryData<MessageType[]>(messageKeys.list(targetChatId), (prev) => {
                const base = prev || [];
                return mergeMessages(base, older);
            });

            // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- container may be gone after await
            if (chatId === targetChatId && messagesContainer) {
                if (older.length < PAGE_SIZE) {
                    hasMoreOlder = false;
                }
                await Promise.resolve();
                const nextScrollHeight = messagesContainer.scrollHeight;
                const delta = nextScrollHeight - prevScrollHeight;
                const targetScrollTop = clampScrollTop(
                    prevScrollTop + delta,
                    messagesContainer.scrollHeight,
                    messagesContainer.clientHeight
                );
                const willAssign =
                    Math.abs(targetScrollTop - messagesContainer.scrollTop) >= SCROLL_ASSIGN_EPSILON_PX;
                if (willAssign) messagesContainer.scrollTop = targetScrollTop;
            }
        } finally {
            isLoadingOlder = false;
        }
    }

    async function loadNewerMessages() {
        if (!chatId) return;
        if (!messagesContainer) return;
        if (isLoadingNewer) return;
        if (!hasMoreNewer) return;
        if (messageList.length === 0) return;

        const newestId = newestServerMessageId(chatId);
        if (newestId == null) return;

        const targetChatId = chatId;
        isLoadingNewer = true;
        const prevScrollHeight = messagesContainer.scrollHeight;
        const prevScrollTop = messagesContainer.scrollTop;

        try {
            const newer = await fetchMessages(targetChatId, { limit: PAGE_SIZE, after_id: newestId });

            queryClient.setQueryData<MessageType[]>(messageKeys.list(targetChatId), (prev) => {
                const base = prev || [];
                return mergeMessages(base, newer);
            });

            // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- container may be gone after await
            if (chatId === targetChatId && messagesContainer) {
                if (newer.length < PAGE_SIZE) {
                    hasMoreNewer = false;
                }
                await Promise.resolve();
                const nextScrollHeight = messagesContainer.scrollHeight;
                const delta = nextScrollHeight - prevScrollHeight;
                const targetScrollTop = clampScrollTop(
                    prevScrollTop + delta,
                    messagesContainer.scrollHeight,
                    messagesContainer.clientHeight
                );
                const willAssign =
                    Math.abs(targetScrollTop - messagesContainer.scrollTop) >= SCROLL_ASSIGN_EPSILON_PX;
                if (willAssign) messagesContainer.scrollTop = targetScrollTop;
            }
        } finally {
            isLoadingNewer = false;
        }
    }

    function scheduleMarkRead(delay: number = MARK_READ_THROTTLE_MS) {
        if (markReadTimer) {
            markReadPending = true;
            return;
        }
        markReadTimer = setTimeout(() => {
            markReadTimer = null;
            markVisibleAsRead();
            if (markReadPending) {
                markReadPending = false;
                scheduleMarkRead(delay);
            }
        }, delay);
    }

    function markVisibleAsRead() {
        if (!$pageActive) return;
        const container = messagesContainer;
        if (!container || !chatId) return;

        const bounds = container.getBoundingClientRect();
        let bestId = 0;
        container.querySelectorAll('[data-message-id]').forEach((el) => {
            const node = el as HTMLElement;
            const id = parseInt(node.dataset.messageId || '0', 10);
            if (!id || id < 0) return;
            if (!isMostlyVisible(node.getBoundingClientRect(), bounds)) return;
            bestId = Math.max(bestId, id);
        });

        if (bestId > 0) sendMarkAsRead(bestId);
        sendVisibleViews();
    }

    function sendMarkAsRead(messageId: number) {
        if (!chatId || messageId <= lastMarkReadMessageId) return;
        lastMarkReadMessageId = messageId;
        wsService.send({ type: 'mark_as_read', data: { chat_id: chatId, message_id: messageId } });
        chatContext.updateChatUnreadCount(chatId, 0, messageId);
    }

    function sendVisibleViews() {
        const container = messagesContainer;
        if (!container || !chatId || effectiveChatType !== ChatType.CHANNEL) return;

        let sent = viewedMessageIds.get(chatId);
        if (!sent) {
            sent = new Set<number>();
            viewedMessageIds.set(chatId, sent);
        }

        const bounds = container.getBoundingClientRect();
        container.querySelectorAll('[data-message-id]').forEach((el) => {
            const node = el as HTMLElement;
            const id = parseInt(node.dataset.messageId || '0', 10);
            if (!id || id < 0 || sent.has(id)) return;
            if (!isMostlyVisible(node.getBoundingClientRect(), bounds)) return;
            sent.add(id);
            void wsService.viewMessage(chatId, id);
        });
    }

    function handleScroll(event: Event) {
        event.stopPropagation();
        if (!messagesContainer || !chatId) return;
        
        isUserAtBottom = isAtBottom();
        updateFloatingDate();

        if (messagesContainer.scrollTop <= SCROLL_TOP_THRESHOLD_PX) {
            void loadOlderMessages();
        }

        if (hasMoreNewer && messagesContainer.scrollTop + messagesContainer.clientHeight >= messagesContainer.scrollHeight - SCROLL_BOTTOM_THRESHOLD_PX) {
            void loadNewerMessages();
        }

        scheduleMarkRead();
    }
    
    function updateFloatingDate() {
        const container = messagesContainer;
        if (!container) return;
        const scrollTop = container.scrollTop;
        const scrollingUp = scrollTop < lastScrollTopForDate;
        lastScrollTopForDate = scrollTop;

        if (!scrollingUp || messageList.length === 0 || scrollTop <= SCROLL_TOP_THRESHOLD_PX) {
            floatingDate = null;
            return;
        }

        const containerTop = container.getBoundingClientRect().top;
        let topMessageId: number | null = null;
        const nodes = container.querySelectorAll('[data-message-id]');
        for (const el of nodes) {
            const rect = el.getBoundingClientRect();
            if (rect.bottom > containerTop) {
                topMessageId = parseInt((el as HTMLElement).dataset.messageId || '0', 10) || null;
                break;
            }
        }
        if (topMessageId == null) {
            floatingDate = null;
            return;
        }
        const message = messageList.find((m) => m.id === topMessageId);
        floatingDate = message ? formatDateHeader(message.created_at, $format) : null;
    }

    function handleReply(event: CustomEvent) {
        const message = messageList.find(m => m.id === event.detail.messageId);
        if (message) {
            chatContext.onReply(new CustomEvent('reply', { detail: { message } }));
        }
    }
    
    function handleScrollTo(event: CustomEvent) {
        const messageId = event.detail.messageId;
        void scrollToMessageById(messageId);
    }

    async function scrollToMessageById(messageId: number, opts?: { behavior?: ScrollBehavior }) {
        if (!chatId || !messagesContainer) return;
        const currentChatId = chatId;

        const behavior = opts?.behavior ?? 'smooth';

        const existing = messagesContainer.querySelector(`[data-message-id="${messageId}"]`);
        if (existing) {
            scrollElementIntoView(existing as HTMLElement, behavior);
            flashMessage(messageId);
            return;
        }

        isJumping = true;
        try {
            await jumpToUnloadedMessage(currentChatId, messageId, behavior);
        } finally {
            isJumping = false;
        }
    }

    async function jumpToUnloadedMessage(currentChatId: number, messageId: number, behavior: ScrollBehavior) {
        let context;
        try {
            context = await fetchMessagesAround(currentChatId, messageId, PAGE_SIZE, PAGE_SIZE);
        } catch (e) {
            console.error('Failed to load message context', e);
            return;
        }

        queryClient.setQueryData<MessageType[]>(messageKeys.list(currentChatId), mergeLocalMessages(currentChatId, context.messages));

        if (chatId !== currentChatId) return;

        const olderMsgs = context.messages.filter(m => m.id < messageId);
        const newerMsgs = context.messages.filter(m => m.id > messageId);
        hasMoreOlder = olderMsgs.length >= PAGE_SIZE;
        hasMoreNewer = newerMsgs.length >= PAGE_SIZE;

        await tick();
        await new Promise(resolve => setTimeout(resolve, 0));

        if (chatId !== currentChatId) return;
        const container = messagesContainer;
        if (!container) return;
        const targetEl = container.querySelector(`[data-message-id="${messageId}"]`);
        if (targetEl) {
            scrollElementIntoView(targetEl as HTMLElement, behavior);
            flashMessage(messageId);
        }
    }

    function scrollElementIntoView(element: HTMLElement, behavior: ScrollBehavior) {
        if (!messagesContainer) return;
        const containerRect = messagesContainer.getBoundingClientRect();
        const elementRect = element.getBoundingClientRect();
        const relativeTop = elementRect.top - containerRect.top + messagesContainer.scrollTop;
        const containerHeight = messagesContainer.clientHeight;
        const elementHeight = element.clientHeight;
        const targetScrollTop = relativeTop - (containerHeight / 2) + (elementHeight / 2);
        messagesContainer.scrollTo({
            top: targetScrollTop,
            behavior
        });
    }

    function flashMessage(messageId: number) {
        if (flashTimer) clearTimeout(flashTimer);
        flashMessageId = messageId;
        flashTimer = setTimeout(() => {
            flashMessageId = null;
            flashTimer = null;
        }, 1800);
    }

    function handleMessageListClick(event: MouseEvent) {
        if (isMobileDevice()) {
            const messageInput = document.querySelector<HTMLTextAreaElement>('.message-input');
            if (messageInput && document.activeElement === messageInput) {
                event.preventDefault();
                messageInput.focus();
            }
        }
    }

    function handleContainerResize() {
        if (!messagesContainer) return;

        const height = messagesContainer.clientHeight;
        const prevHeight = observedHeight;
        observedHeight = height;
        if (prevHeight == null) return;

        const nextScrollTop = resolveHeightShift({
            prevHeight,
            nextHeight: height,
            scrollTop: messagesContainer.scrollTop,
            scrollHeight: messagesContainer.scrollHeight,
            clientHeight: height,
            anchoredToBottom: isUserAtBottom,
            ready: didInitialScroll,
            jumping: isJumping,
        });
        if (nextScrollTop == null) return;

        messagesContainer.scrollTop = nextScrollTop;
        isUserAtBottom = isAtBottom();
    }

    onMount(() => {
        if (!messagesContainer || typeof ResizeObserver === 'undefined') {
            return;
        }
        observedHeight = null;
        const observer = new ResizeObserver(handleContainerResize);
        observer.observe(messagesContainer);
        return () => {
            observedHeight = null;
            observer.disconnect();
        };
    });
</script>

<div class="message-list-wrapper">
    {#if isLoadingOlder}
        <div class="loading-older" aria-hidden="true">
            <span>{$_('message_list.loading')}</span>
        </div>
    {/if}
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
    <div class="message-list" bind:this={messagesContainer} on:scroll={handleScroll} on:wheel|stopPropagation on:click={handleMessageListClick}>
    {#if chatId === null}
        {@const emptyText = getEmptyStateText()}
        <div class="empty-state">
            <p>{emptyText.title}</p>
            <p class="hint">{emptyText.hint}</p>
        </div>
    {:else if messageList.length > 0}
        {#each groupedMessages as group (group.dayKey)}
            <div class="date-header">
                <span class="date-text">{group.dateHeader}</span>
            </div>
            
            {#each group.messages as message, index (message.clientId || message.id)}
                {#if firstUnreadMessageId != null && message.id === firstUnreadMessageId}
                    <div class="date-header">
                        <span class="date-text">{$_('message_list.new_messages')}</span>
                    </div>
                {/if}
                {@const prevMessage = index > 0 ? group.messages[index - 1] : null}
                {@const nextMessage = index < group.messages.length - 1 ? group.messages[index + 1] : null}
                
                {@const groupPosition = 
                    (!prevMessage || prevMessage.sender_id !== message.sender_id || new Date(message.created_at).getTime() - new Date(prevMessage.created_at).getTime() >= 480000) &&
                    (!nextMessage || nextMessage.sender_id !== message.sender_id || new Date(nextMessage.created_at).getTime() - new Date(message.created_at).getTime() >= 480000)
                        ? 'single'
                    : (!prevMessage || prevMessage.sender_id !== message.sender_id || new Date(message.created_at).getTime() - new Date(prevMessage.created_at).getTime() >= 480000)
                        ? 'start'
                    : (!nextMessage || nextMessage.sender_id !== message.sender_id || new Date(nextMessage.created_at).getTime() - new Date(message.created_at).getTime() >= 480000)
                        ? 'end'
                        : 'middle'}
                
                {@const replyTo = message.reply_to_message_id ? (replyToMap.get(message.reply_to_message_id) || message.reply_to_message || null) : null}

                <div class:flash={flashMessageId === message.id}>
                    <Message
                        message={message}
                        currentUserId={$profileQuery.data?.id}
                        myMembership={myMembership}
                        groupPosition={groupPosition}
                        showSender={groupPosition === 'start' || groupPosition === 'single'}
                        replyToMessage={replyTo || null}
                        pinnedMessageId={chatContext.chat?.pinned_message?.id ?? null}
                        chatId={chatId}
                        chatType={effectiveChatType}
                        menuContext={menuContext}
                        on:reply={handleReply}
                        on:scrollTo={handleScrollTo}
                    />
                </div>
            {/each}
        {/each}
    {:else if messagesLoading}
        <div class="empty-state">
            <p>{$_('message_list.loading_messages')}</p>
        </div>
    {:else if messagesError}
        <div class="empty-state">
            <p>{$_('message_list.load_error')}</p>
            <p class="hint">{$_('message_list.load_error_hint')}</p>
        </div>
    {:else}
        {@const emptyText = getEmptyStateText()}
        <div class="empty-state">
            <p>{emptyText.title}</p>
            <p class="hint">{emptyText.hint}</p>
        </div>
    {/if}
</div>

    {#if floatingDate}
        <div class="floating-date" aria-hidden="true">
            <span class="date-text">{floatingDate}</span>
        </div>
    {/if}

    {#if !isUserAtBottom && messageList.length > 0}
        <button class="scroll-to-bottom-btn" on:click={() => scrollToBottom('button')} title={$_('message_list.scroll_down')}>
            <ChevronDown size={20} />
        </button>
    {/if}
</div>

<style>
    .message-list-wrapper {
        flex: 1;
        min-height: 0;
        height: 100%;
        position: relative;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .message-list {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        position: relative;
        overscroll-behavior: contain;
        touch-action: pan-y;
    }
    
    .message-list::-webkit-scrollbar {
        width: 6px;
    }
    
    .message-list::-webkit-scrollbar-track {
        background: transparent;
    }
    
    .message-list::-webkit-scrollbar-thumb {
        background: var(--scrollbar-thumb);
        border-radius: 3px;
        transition: background 0.2s ease;
    }
    
    .message-list::-webkit-scrollbar-thumb:hover {
        background: var(--scrollbar-thumb-hover);
    }
    
    .message-list::-webkit-scrollbar-thumb:active {
        background: var(--scrollbar-thumb-active);
    }
    
    .message-list {
        scrollbar-width: thin;
        scrollbar-color: var(--scrollbar-thumb) transparent;
    }
    
    .message-list:hover {
        scrollbar-color: var(--scrollbar-thumb-hover) transparent;
    }
    
    .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100%;
        opacity: 0.5;
        gap: 8px;
    }
    .loading-older {
        position: absolute;
        top: 8px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 6;
        pointer-events: none;
    }

    .loading-older span {
        padding: 4px 12px;
        border-radius: 12px;
        background: var(--color-bg-elevated);
        color: var(--color-text);
        font-size: 0.85em;
        opacity: 0.8;
        box-shadow: 0 1px 3px var(--shadow-color);
    }
    
    .empty-state .hint {
        font-size: 0.85em;
        opacity: 0.6;
    }
    
    
    .date-header {
        display: flex;
        justify-content: center;
        align-items: center;
        margin: 16px 0 8px 0;
        padding: 0 12px;
    }
    
    .date-text {
        background: var(--color-bg-elevated);
        color: var(--color-text);
        padding: 4px 12px;
        border-radius: 12px;
        font-size: 0.85em;
        font-weight: 500;
        opacity: 0.8;
        box-shadow: 0 1px 3px var(--shadow-color);
    }

    .floating-date {
        position: absolute;
        top: 8px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 5;
        pointer-events: none;
        animation: floatingDateIn 0.15s ease-out;
    }

    .floating-date .date-text {
        backdrop-filter: blur(8px);
    }

    @keyframes floatingDateIn {
        from {
            opacity: 0;
            transform: translateX(-50%) translateY(-6px);
        }
        to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
    }

    .scroll-to-bottom-btn {
        position: absolute;
        bottom: 12px;
        right: 16px;
        width: 48px;
        height: 48px;
        border-radius: 50%;

        background-image: 
            linear-gradient(var(--surface-glass), var(--surface-glass)),
            linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        color: var(--color-text);
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 12px var(--shadow-color);
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        z-index: 10;
        transform: translateX(0);
        opacity: 1;
        animation: slideInRight 0.6s cubic-bezier(0.4, 0, 0.2, 1);
    }
    
    @keyframes slideInRight {
        from {
            transform: translateX(100px);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    .scroll-to-bottom-btn:hover {
        filter: var(--hover-filter);
        transform: translateX(-4px) scale(1.05);
        box-shadow: 0 6px 16px var(--shadow-color);
    }
    
    .scroll-to-bottom-btn:active {
        transform: translateX(-2px) scale(1.02);
    }

    .flash :global(.message) {
        animation: messageFlash 1.8s ease-out;
        border-radius: 12px;
    }

    @keyframes messageFlash {
        0% { box-shadow: 0 0 0 0 var(--color-accent); background-color: color-mix(in srgb, var(--color-accent) 35%, transparent); }
        60% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 40%, transparent); background-color: color-mix(in srgb, var(--color-accent) 25%, transparent); }
        100% { box-shadow: 0 0 0 0 transparent; background-color: transparent; }
    }
</style>
