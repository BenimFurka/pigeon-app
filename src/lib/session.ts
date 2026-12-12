import { get } from 'svelte/store';
import { loggedIn, refreshTokens, shouldRefreshTokens, authNetworkDegraded } from '$lib/stores/auth';
import { typing } from '$lib/stores/typing';
import { presence } from '$lib/stores/presence';
import { reactions } from '$lib/stores/reactions';
import { setReadUpTo } from '$lib/stores/readReceipts';
import { activeChatId } from '$lib/stores/activeChat';
import { pageActive } from '$lib/stores/pageActivity';
import { wsService, type ConnectionStatus } from '$lib/ws-service';
import type { ServerMessage } from '$lib/types/websocket';
import type { Message as ChatMessage, ChatPreview, Chat, PollMedia } from '$lib/types/models';
import { queryClient } from '$lib/query';
import { messageKeys } from '$lib/queries/messages';
import { chatKeys } from '$lib/queries/chats';
import { profileKeys, type Profile } from '$lib/queries/profile';
import { makeRequest, isNetworkError } from '$lib/api';
import { notificationService } from '$lib/notificationService';
import { clearPersistedQueryCache } from '$lib/query-persist';
import { clearMediaCache } from '$lib/media-cache';
import { restoreActiveSession, clearSessionSnapshot, getActiveServerId } from '$lib/stores/servers';
import {
    addLocalMessage,
    confirmLocalMessage,
    findLocalMessageByClientId,
    localMessageIdFor,
    removeLocalMessage,
    removeLocalMessagesById,
    setLocalMessageStatus,
    takeLocalMessageByClientId,
    clearLocalMessages,
} from '$lib/pending-messages';
import { adoptOwner, clearForActiveServer, confirmEntry, markFailed } from '$lib/outbound-queue';

const TOKEN_REFRESH_INTERVAL = 30 * 60 * 1000;

export class Session {
    private static instance: Session | undefined;
    private tokenRefreshInterval: NodeJS.Timeout | null = null;
    private isInitialized = false;
    private loggedInUnsubscribe: (() => void) | null = null;
    private messageUnsubscribers: (() => void)[] = [];
    private statusUnsubscriber: (() => void) | null = null;
    private pendingViews = new Map<number, number>();

    private constructor() {}

    getCurrentUserId(): number | null {
        const profileData = queryClient.getQueryData<Profile>(profileKeys.current());
        return profileData?.id || null;
    }

    static getInstance(): Session {
        if (!Session.instance) {
            Session.instance = new Session();
        }
        return Session.instance;
    }

    async initialize(): Promise<void> {
        if (this.isInitialized) return;
        this.isInitialized = true;

        this.setupAuthListener();
        this.setupStatusListener();
        this.purgeStaleOptimisticMessages();
        await this.checkAuthState();
    }

    purgeStaleOptimisticMessages(): void {
        const cache = queryClient.getQueryCache().findAll({ queryKey: messageKeys.all });
        for (const query of cache) {
            const key = query.queryKey as ReturnType<typeof messageKeys.list>;
            const messages = queryClient.getQueryData<ChatMessage[]>(key);
            if (!messages || !messages.some((m) => m.id < 0)) continue;
            queryClient.setQueryData(
                key,
                messages.filter((m) => m.id > 0)
            );
        }
    }

    private setupStatusListener(): void {
        this.statusUnsubscriber = wsService.onStatus((status: ConnectionStatus) => {
            console.log(`[Session] WebSocket status: ${status}`);
            if (status === 'connected') {
                this.registerMessageHandlers();
            }
        });
    }

    private registerMessageHandlers(): void {
        this.clearMessageHandlers();

        const handlers: { [K in ServerMessage['type']]?: (msg: Extract<ServerMessage, { type: K }>) => void } = {
            new_message: (msg) => this.handleNewMessage(msg.data),
            message_edited: (msg) => this.handleMessageEdited(msg.data),
            message_deleted: (msg) => this.handleMessageDeleted(msg.data),
            message_pinned: (msg) => this.handleMessagePinned(msg.data),
            message_unpinned: (msg) => this.handleMessageUnpinned(msg.data),
            reaction_added: (msg) => this.handleReactionAdded(msg.data),
            reaction_removed: (msg) => this.handleReactionRemoved(msg.data),
            authenticated: (msg) => this.handleAuthenticated(msg.data),
            user_typing: (msg) => this.handleUserTyping(msg.data),
            message_read: (msg) => this.handleMessageRead(msg.data),
            message_viewed: (msg) => this.handleMessageViewed(msg.data),
            all_messages_read: (msg) => this.handleAllMessagesRead(msg.data),
            user_online: (msg) => presence.setOnline(msg.data.user_id),
            user_offline: (msg) => presence.setOffline(msg.data.user_id, null),
            online_list: (msg) => presence.setManyOnline(msg.data.users),
            poll_created: (msg) => this.handlePollCreated(msg.data),
            poll_voted: (msg) => this.handlePollVoted(msg.data),
            poll_closed: (msg) => this.handlePollClosed(msg.data),
            poll_updated: (msg) => this.handlePollUpdated(msg.data),
            draft_updated: (msg) => {
                import('$lib/queries/drafts').then(({ applyDraftUpdated }) => {
                    applyDraftUpdated(msg.data.draft);
                });
            },
            draft_deleted: (msg) => {
                import('$lib/queries/drafts').then(({ applyDraftDeleted }) => {
                    applyDraftDeleted(msg.data.chat_id);
                });
            },
            error: (msg) => this.handleError(msg.data),
        };

        for (const [type, handler] of Object.entries(handlers)) {
            const unsub = wsService.onMessage(type as ServerMessage['type'], handler as any);
            this.messageUnsubscribers.push(unsub);
        }
    }

    private clearMessageHandlers(): void {
        this.messageUnsubscribers.forEach((unsub) => unsub());
        this.messageUnsubscribers = [];
    }

    async checkAuthState(): Promise<void> {
        restoreActiveSession();
        if (!this.hasValidTokens()) {
            loggedIn.set(false);
            return;
        }

        loggedIn.set(true);

        try {
            const needsRefresh = !localStorage.getItem('access_token') || shouldRefreshTokens();
            if (needsRefresh && localStorage.getItem('refresh_token')) {
                const result = await refreshTokens();
                if (result === 'invalid' || result === 'missing') {
                    this.clearSession();
                    return;
                }
            }

            await this.initializeAuthenticatedSession();
        } catch (error) {
            console.error('Error initializing authenticated session:', error);
            if (isNetworkError(error)) {
                authNetworkDegraded.set(true);
                this.setupTokenRefresh();
                return;
            }
            if (!this.hasValidTokens()) {
                this.clearSession();
            } else {
                authNetworkDegraded.set(true);
                this.setupTokenRefresh();
            }
        }
    }

    private async initializeAuthenticatedSession(): Promise<void> {
        if (!this.hasValidTokens()) {
            throw new Error('No valid tokens available');
        }

        const token = this.getAccessToken();
        if (token) {
            try {
                await wsService.connect(token);
            } catch (error) {
                console.warn('WebSocket connect failed (session kept):', error);
                authNetworkDegraded.set(true);
            }
        }

        this.setupTokenRefresh();
        loggedIn.set(true);
    }

    private handleNewMessage(data: { message: ChatMessage; client_id?: string }): void {
        const chatId = data.message.chat_id;
        const serverMsg = data.message as ChatMessage & { status?: string };
        const myId = this.getCurrentUserId();

        if (serverMsg.media && serverMsg.media.length > 0) {
            const pollMedia = serverMsg.media.find(m => m.type === 'Poll');
            if (pollMedia) {
                import('$lib/queries/polls').then(({ storePollFromMessage }) => {
                    storePollFromMessage(serverMsg, myId);
                });
            }
        }

        const isMine = serverMsg.sender_id === myId;
        let confirmed: ReturnType<typeof confirmLocalMessage> = null;
        if (isMine) {
            const isCandidateStatus = (local: any) => local.status !== 'queued';
            const strictMatch = (local: any, server: ChatMessage) =>
                isCandidateStatus(local) &&
                local.sender_id === server.sender_id &&
                (local.content || '') === (server.content || '') &&
                (local.reply_to_message_id ?? null) === (server.reply_to_message_id ?? null) &&
                this.mediaMatches(local.media, server.media);
            const looseMatch = (local: any, server: ChatMessage) =>
                isCandidateStatus(local) &&
                local.sender_id === server.sender_id &&
                (local.content || '') === (server.content || '') &&
                (local.reply_to_message_id ?? null) === (server.reply_to_message_id ?? null);

            confirmed = data.client_id
                ? takeLocalMessageByClientId(chatId, data.client_id)
                : (confirmLocalMessage(chatId, serverMsg, strictMatch) ??
                    confirmLocalMessage(chatId, serverMsg, looseMatch));
        }

        const cached = queryClient.getQueryData<ChatMessage[]>(messageKeys.list(chatId)) ?? [];
        const confirmedClientId = confirmed?.clientId;
        const candidate = confirmedClientId
            ? cached.find((m) => (m as any).clientId === confirmedClientId)
            : this.findOptimisticCandidate(cached, serverMsg, myId);
        const candidateClientId =
            confirmedClientId ?? ((candidate as any)?.clientId as string | undefined);

        const pendingViews = this.pendingViews.get(serverMsg.id);
        const messageWithViews = pendingViews != null
            ? { ...serverMsg, views_count: Math.max(serverMsg.views_count ?? 0, pendingViews) }
            : serverMsg;
        this.pendingViews.delete(serverMsg.id);

        this.updateMessageList(chatId, (prev) => {
            const previousSameId = prev.find((m) => m.id === messageWithViews.id);
            const withoutSameId = prev.filter((m) => m.id !== messageWithViews.id);
            const optimistic = candidateClientId
                ? withoutSameId.find((m) => (m as any).clientId === candidateClientId)
                : null;
            if (optimistic) {
                const rest = withoutSameId.filter((m) => m !== optimistic);
                const merged: ChatMessage = {
                    ...messageWithViews,
                    status: 'sent' as const,
                    views_count: Math.max(messageWithViews.views_count ?? 0, optimistic.views_count ?? 0),
                    ...(optimistic.clientId ? { clientId: optimistic.clientId } : {}),
                };
                return [...rest, merged].sort(
                    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                );
            }
            const settled: ChatMessage = {
                ...messageWithViews,
                views_count: Math.max(messageWithViews.views_count ?? 0, previousSameId?.views_count ?? 0),
                ...(previousSameId?.clientId && !messageWithViews.clientId
                    ? { clientId: previousSameId.clientId }
                    : {})
            };
            return [...withoutSameId, settled].sort(
                (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
        });

        if (candidateClientId) {
            confirmEntry(candidateClientId);
        }

        this.updateChatListWithMessage(chatId, messageWithViews);
        if (myId != null && serverMsg.sender_id !== myId) {
            this.showNotificationIfNeeded(chatId, serverMsg);
        }
    }

    private findOptimisticCandidate(
        messages: ChatMessage[],
        server: ChatMessage,
        myId: number | null
    ): ChatMessage | null {
        if (myId == null) return null;
        const candidates = messages.filter(
            (m) =>
                m.sender_id === myId &&
                ['sending', 'failed'].includes((m as any).status) &&
                (m.content || '') === (server.content || '') &&
                (m.reply_to_message_id ?? null) === (server.reply_to_message_id ?? null)
        );
        if (candidates.length === 0) return null;
        return candidates.find((m) => this.mediaMatches((m as any).media, server.media)) ?? candidates[0];
    }

    private mediaMatches(optimisticMedia: any[] | null | undefined, serverMedia: any[] | null | undefined): boolean {
        const optEmpty = !optimisticMedia || optimisticMedia.length === 0;
        const srvEmpty = !serverMedia || serverMedia.length === 0;

        if (optEmpty && srvEmpty) return true;
        if (optEmpty || srvEmpty) return false;
        if (optimisticMedia.length !== serverMedia.length) return false;
        
        for (let i = 0; i < optimisticMedia.length; i++) {
            const opt = optimisticMedia[i];
            const srv = serverMedia[i];
            if (opt.type !== srv.type) return false;
            if (opt.type === 'Gif') {
                const optPreview = typeof opt.preview_url === 'string' ? opt.preview_url : '';
                const srvPreview = typeof srv.preview_url === 'string' ? srv.preview_url : '';
                if (optPreview && srvPreview && optPreview === srvPreview) continue;
                if (optPreview.startsWith('blob:')) continue;
                if (optPreview !== srvPreview) return false;
            }
            if (opt.type === 'Poll') {
                if ((opt).question !== (srv).question) return false;
                const optOpts = (opt).options ?? [];
                const srvOpts = (srv).options ?? [];
                if (optOpts.length !== srvOpts.length) return false;
                for (let j = 0; j < optOpts.length; j++) {
                    if (optOpts[j]?.text !== srvOpts[j]?.text) return false;
                }
                continue;
            }
            const optSize = typeof opt.file_size === 'number' ? opt.file_size : null;
            const srvSize = typeof srv.file_size === 'number' ? srv.file_size : null;
            if (optSize != null && srvSize != null && optSize !== srvSize) return false;
        }
        return true;
    }

    private handleMessageEdited(data: { message: ChatMessage }): void {
        const chatId = data.message.chat_id;
        const myId = this.getCurrentUserId();

        if (data.message.media && data.message.media.length > 0) {
            const pollMedia = data.message.media.find(m => m.type === 'Poll');
            if (pollMedia) {
                import('$lib/queries/polls').then(({ storePollFromMessage }) => {
                    storePollFromMessage(data.message, myId);
                });
            }
        }

        this.updateMessageList(chatId, (prev) =>
            prev.map((m) => (m.id === data.message.id ? { ...m, ...data.message } : m))
        );

        const key = messageKeys.list(chatId);
        const messages = queryClient.getQueryData<ChatMessage[]>(key) || [];
        const lastMessage = messages.at(-1);
        if (lastMessage && lastMessage.id === data.message.id) {
            this.updateChatListWithMessage(chatId, data.message);
        }
    }

    private handleMessageDeleted(data: { message_id: number; chat_id: number }): void {
        removeLocalMessagesById(data.chat_id, [data.message_id]);
        this.updateMessageList(data.chat_id, (prev) => prev.filter((m) => m.id !== data.message_id));

        queryClient.setQueryData<Chat | undefined>(chatKeys.detail(data.chat_id), (prev) =>
            prev?.pinned_message?.id === data.message_id ? { ...prev, pinned_message: null } : prev
        );
        queryClient.setQueryData<ChatMessage | null>(
            [...chatKeys.detail(data.chat_id), 'pinned-message'],
            (prev) => (prev?.id === data.message_id ? null : prev)
        );
        queryClient.setQueryData<ChatPreview[] | undefined>(chatKeys.previews(), (prev) =>
            prev?.map((c) =>
                Number(c.id) === Number(data.chat_id) && c.pinned_message?.id === data.message_id
                    ? { ...c, pinned_message: null }
                    : c
            )
        );

        void queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
    }

    private handleMessagePinned(data: { chat_id: number; message_id: number; pinned_by: number; message: ChatMessage }): void {
        queryClient.setQueryData<Chat | undefined>(chatKeys.detail(data.chat_id), (prev) => {
            if (!prev) return prev;
            return { ...prev, pinned_message: data.message };
        });
        queryClient.setQueryData([...chatKeys.detail(data.chat_id), 'pinned-message'], data.message);

        queryClient.setQueryData<ChatPreview[] | undefined>(chatKeys.previews(), (prev) => {
            if (!prev) return prev;
            return prev.map((c) =>
                Number(c.id) === Number(data.chat_id)
                    ? { ...c, pinned_message: data.message }
                    : c
            );
        });
    }

    private handleMessageUnpinned(data: { chat_id: number; message_id: number; unpinned_by: number }): void {
        queryClient.setQueryData<Chat | undefined>(chatKeys.detail(data.chat_id), (prev) => {
            if (!prev) return prev;
            return { ...prev, pinned_message: null };
        });
        queryClient.setQueryData([...chatKeys.detail(data.chat_id), 'pinned-message'], null);

        queryClient.setQueryData<ChatPreview[] | undefined>(chatKeys.previews(), (prev) => {
            if (!prev) return prev;
            return prev.map((c) =>
                Number(c.id) === Number(data.chat_id)
                    ? { ...c, pinned_message: null }
                    : c
            );
        });
    }

    private handleReactionAdded(data: { message_id: number; reaction: any }): void {
        if (data.message_id && data.reaction) {
            reactions.handleReactionAdded(data.message_id, data.reaction);
        }
        this.updateMessageReaction(data.message_id, data, 'add');
    }

    private handleReactionRemoved(data: { message_id: number; user_id: number; emoji: string; reaction?: { id: number } }): void {
        if (data.message_id) {
            if (data.reaction?.id) {
                reactions.handleReactionRemoved(data.message_id, data.reaction.id);
            } else if (data.user_id && data.emoji) {
                reactions.handleReactionRemovedByData(data.message_id, data.user_id, data.emoji);
            }
        }
        this.updateMessageReaction(data.message_id, data, 'remove');
    }

    private handleAuthenticated(data: { user_id: number }): void {
        adoptOwner(data.user_id);
        presence.setOnline(data.user_id);
        wsService.send({ type: 'get_online_list', data: {} });
    }

    private handleError(data: { message: string; code?: string; client_id?: string }): void {
        console.error('[Session] WebSocket error:', data.message);

        if (data.client_id) {
            const local = findLocalMessageByClientId(data.client_id);
            if (local) {
                this.setOptimisticStatus(local.chat_id, data.client_id, 'failed', data.message);
            }
            markFailed(data.client_id, data.message);
        }

        if (data.code === 'auth.invalid_token' ||
            data.message.includes('Authentication failed') ||
            data.message.includes('Invalid token') ||
            data.message.includes('ExpiredSignature')) {
            console.warn('[Session] Authentication failed, attempting token refresh');
            this.handleAuthError();
            return;
        }
    }

    private async handleAuthError(): Promise<void> {
        try {
            const result = await refreshTokens();
            if (result === 'ok') {
                const token = this.getAccessToken();
                if (token) {
                    wsService.disconnect();
                    await wsService.connect(token);
                    return;
                }
            }
        } catch (error) {
            console.error('[Session] Token refresh failed:', error);
        }

        this.clearSession();
    }

    private handleUserTyping(data: { chat_id: number; user_id: number; is_typing: boolean }): void {
        typing.setTyping(data.chat_id, data.user_id, data.is_typing);
    }

    private handleMessageRead(data: { chat_id: number; message_id: number; reader_id: number }): void {
        const me = this.getCurrentUserId();
        if (me != null && data.reader_id !== me) {
            setReadUpTo(data.chat_id, data.message_id);
        }
    }

    private handleAllMessagesRead(data: { chat_id: number; user_id: number }): void {
        const me = this.getCurrentUserId();
        if (me != null && data.user_id !== me) {
            const messages = queryClient.getQueryData<ChatMessage[]>(messageKeys.list(data.chat_id));
            const lastId = messages?.reduce((max, m) => (m.id > max ? m.id : max), 0) ?? 0;
            if (lastId > 0) {
                setReadUpTo(data.chat_id, lastId);
            }
        }
    }

    private handleMessageViewed(data: {
        chat_id: number;
        message_id: number;
        user_id: number;
        views_count: number;
    }): void {
        this.updateMessageViews(data.chat_id, data.message_id, data.views_count);
    }

    private updateMessageViews(chatId: number, messageId: number, viewsCount: number): void {
        const key = messageKeys.list(chatId);
        const messages = queryClient.getQueryData<ChatMessage[]>(key);

        const prevPending = this.pendingViews.get(messageId) ?? 0;
        if (viewsCount > prevPending) this.pendingViews.set(messageId, viewsCount);

        if (messages?.some((m) => m.id === messageId)) {
            this.pendingViews.delete(messageId);
            queryClient.setQueryData<ChatMessage[]>(
                key,
                messages.map((m) => (m.id === messageId ? { ...m, views_count: Math.max(m.views_count ?? 0, viewsCount) } : m))
            );
        }

        queryClient.setQueryData<ChatPreview[] | undefined>(chatKeys.previews(), (prev) => {
            if (!prev?.some((c) => c.last_message?.id === messageId)) return prev;
            return prev.map((c) =>
                c.last_message?.id === messageId
                    ? { ...c, last_message: { ...c.last_message, views_count: viewsCount } }
                    : c
            );
        });
    }

    private handlePollCreated(data: { poll: { message_id: number | null }; options: any[] }): void {
        import('$lib/stores/polls').then(({ polls }) => {
            if (data.poll.message_id) {
                polls.handlePollCreated(data.poll.message_id, {
                    poll: data.poll as any,
                    options: data.options
                });
            }
        });
    }

    private handlePollVoted(data: { message_id: number; voter_id: number | null; option_ids: number[] }): void {
        if (data.voter_id == null) return;
        import('$lib/stores/polls').then(({ polls }) => {
            polls.handlePollVoted(data.message_id, data.voter_id, data.option_ids);
        });
    }

    private handlePollClosed(data: { chat_id?: number; message_id: number }): void {
        import('$lib/stores/polls').then(({ polls }) => {
            polls.handlePollClosed(data.message_id);
        });

        const key = messageKeys.list(data.chat_id as number);
        const messages = queryClient.getQueryData<ChatMessage[]>(key);
        if (!messages) return;

        queryClient.setQueryData(key, messages.map((msg) => {
            if (msg.id !== data.message_id || !msg.media) return msg;
            return {
                ...msg,
                media: msg.media.map((m: any) =>
                    m.type === 'Poll' ? { ...m, is_closed: true } : m
                )
            };
        }));
    }

    private handlePollUpdated(data: { chat_id: number; poll: any; options: any[]; has_voted: boolean; voter_id: number | null; user_voted_options: number[] }): void {
        import('$lib/stores/polls').then(({ polls }) => {
            polls.handlePollUpdated(data.poll, data.options, data.has_voted, data.voter_id, data.user_voted_options);
        });

        const isOwnVote = data.voter_id != null && data.voter_id === this.getCurrentUserId();
        this.updatePollInMessages(data.chat_id, data.poll.message_id, {
            has_voted: isOwnVote ? data.has_voted : undefined,
            user_voted_options: isOwnVote ? data.user_voted_options : undefined,
            options: data.options,
            is_closed: data.poll.is_closed
        });
    }

    private updatePollInMessages(chatId: number, messageId: number, pollUpdates: { has_voted?: boolean; user_voted_options?: number[]; options?: any[]; is_closed?: boolean }): void {
        const key = messageKeys.list(chatId);
        const messages = queryClient.getQueryData<ChatMessage[]>(key);

        if (!messages) return;

        const updatedMessages = messages.map((msg) => {
            if (msg.id !== messageId || !msg.media) return msg;
            if (!msg.media.some((m) => m.type === 'Poll')) return msg;

            return {
                ...msg,
                media: msg.media.map((m) => {
                    if (m.type !== 'Poll') return m;

                    const updated: PollMedia = { ...m };
                    if (pollUpdates.has_voted !== undefined) updated.has_voted = pollUpdates.has_voted;
                    if (pollUpdates.user_voted_options) updated.user_voted_options = pollUpdates.user_voted_options;
                    if (pollUpdates.options) updated.options = pollUpdates.options;
                    if (pollUpdates.is_closed !== undefined) updated.is_closed = pollUpdates.is_closed;

                    return updated;
                })
            };
        });

        queryClient.setQueryData(key, updatedMessages);
    }

    private async showNotificationIfNeeded(chatId: number, message: ChatMessage): Promise<void> {
        try {
            const chats = queryClient.getQueryData<ChatPreview[]>(chatKeys.previews()) || [];
            const chat = chats.find(c => Number(c.id) === Number(chatId));
            
            if (!chat) {
                return;
            }

            const activeChat = get(activeChatId);
            if (Number(activeChat) === Number(chatId)) {
                return;
            }

            let sender = chat.last_user;
            if (!sender && message.sender_id) {
                const cachedProfile = queryClient.getQueryData<any>(profileKeys.detail(message.sender_id));
                if (cachedProfile) {
                    sender = cachedProfile;
                }
            }

            await notificationService.showNotification(chat, sender, message);
        } catch (error) {
            console.warn('Failed to show notification:', error);
        }
    }

    private updateMessageList(
        chatId: number,
        updater: (prev: ChatMessage[]) => ChatMessage[]
    ): void {
        const key = messageKeys.list(chatId);
        const prev = queryClient.getQueryData<ChatMessage[]>(key) || [];
        const wasEmpty = prev.length === 0;
        const next = updater(prev).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        queryClient.setQueryData(key, next);
        if (wasEmpty) {
            void queryClient.invalidateQueries({ queryKey: key });
        }
    }

    private updateMessageReaction(
        messageId: number,
        reactionData: any,
        action: 'add' | 'remove'
    ): void {
        const cache = queryClient.getQueryCache().findAll({ queryKey: messageKeys.all });

        for (const query of cache) {
            const key = query.queryKey as ReturnType<typeof messageKeys.list>;
            const messages = queryClient.getQueryData<ChatMessage[]>(key) || [];

            if (messages.some((m) => m.id === messageId)) {
                const updatedMessages = messages.map((m) => {
                    if (m.id !== messageId) return m;

                    if (action === 'add') {
                        const reaction = reactionData.reaction || reactionData;
                        return { ...m, reactions: [...(m.reactions || []), reaction] };
                    } else {
                        return {
                            ...m,
                            reactions: (m.reactions || []).filter(
                                (r: any) =>
                                    r &&
                                    !(
                                        r.user_id === reactionData.user_id &&
                                        r.emoji === reactionData.emoji
                                    )
                            )
                        };
                    }
                });

                queryClient.setQueryData(key, updatedMessages);
                break;
            }
        }
    }

    private updateChatListWithMessage(chatId: number, lastMessage: ChatMessage): void {
        queryClient.setQueryData<ChatPreview[] | undefined>(chatKeys.previews(), (prev) => {
            if (!prev) return prev;

            const chats = [...prev];
            const index = chats.findIndex((c) => Number(c.id) === Number(chatId));
            if (index === -1) return prev;

            let resolvedLastUser = chats[index].last_user || null;
            const senderId = (lastMessage as any)?.sender_id as number | undefined;
            if (senderId) {
                const cachedProfile = queryClient.getQueryData<any>(profileKeys.detail(senderId));
                if (cachedProfile) {
                    resolvedLastUser = cachedProfile;
                } else {
                    void queryClient
                        .fetchQuery({
                            queryKey: profileKeys.detail(senderId),
                            queryFn: async () => {
                                const res = await makeRequest<any>(`users/${senderId}`, null, true, 'GET');
                                if (!res.data) throw new Error('No profile data in response');
                                return res.data;
                            }
                        })
                        .then((profile) => {
                            queryClient.setQueryData<ChatPreview[] | undefined>(
                                chatKeys.previews(),
                                (current) => {
                                    if (!current) return current;
                                    const copy = [...current];
                                    const idx = copy.findIndex((c) => Number(c.id) === Number(chatId));
                                    if (idx === -1) return current;
                                    const merged: ChatPreview = { ...copy[idx], last_user: profile };
                                    copy[idx] = merged;
                                    return copy;
                                }
                            );
                        })
                        .catch(() => {});
                }
            }

            const me = this.getCurrentUserId();
            const lastSenderId = (lastMessage as any)?.sender_id as number | undefined;
            const isFromOther = me != null && lastSenderId !== me;
            const isOwnMessage = me != null && lastSenderId === me;
            const isActiveChat = Number(chatId) === Number(get(activeChatId)) && get(pageActive);
            const prevUnread = typeof chats[index].unread_count === 'number' ? chats[index].unread_count : 0;
            const newUnread = isFromOther && !isActiveChat ? prevUnread + 1 : isActiveChat ? 0 : prevUnread;

            const updatedChat = {
                ...chats[index],
                last_message: lastMessage,
                last_user: resolvedLastUser,
                updated_at: (lastMessage as any)?.edited_at ?? lastMessage.created_at,
                unread_count: newUnread,
                ...(isOwnMessage && isActiveChat
                    ? { last_read_message_id: (lastMessage as any)?.id ?? chats[index].last_read_message_id }
                    : {})
            };

            chats[index] = updatedChat;

            return chats.sort((a, b) => {
                const getDate = (chat: ChatPreview) =>
                    new Date((chat.last_message as any)?.edited_at ?? chat.last_message?.created_at ?? 0).getTime();
                return getDate(b) - getDate(a);
            });
        });
    }

    private setupTokenRefresh(): void {
        this.clearTokenRefresh();
        this.tokenRefreshInterval = setInterval(async () => {
            if (!this.hasValidTokens()) return;
            try {
                const result = await refreshTokens();
                if (result === 'invalid' || result === 'missing') {
                    this.clearSession();
                    return;
                }
                if (result === 'ok') {
                    const token = this.getAccessToken();
                    if (token && wsService.getStatus() !== 'connected' && wsService.getStatus() !== 'connecting') {
                        void wsService.connect(token).catch(() => {});
                    }
                }
            } catch (error) {
                console.error('Failed to refresh tokens:', error);
                if (!isNetworkError(error)) {
                    console.warn('Token refresh error kept session for offline use');
                }
            }
        }, TOKEN_REFRESH_INTERVAL);
    }

    private setupAuthListener(): void {
        let previousValue = get(loggedIn);
        this.loggedInUnsubscribe = loggedIn.subscribe((isLoggedIn) => {
            if (previousValue && !isLoggedIn) {
                this.clearSession();
            }
            if (!previousValue && isLoggedIn) {
                this.initializeAuthenticatedSession().catch(console.error);
            }
            previousValue = isLoggedIn;
        });
    }

    private hasValidTokens(): boolean {
        return !!(localStorage.getItem('access_token') || localStorage.getItem('refresh_token'));
    }

    private clearTokenRefresh(): void {
        if (this.tokenRefreshInterval) {
            clearInterval(this.tokenRefreshInterval);
            this.tokenRefreshInterval = null;
        }
    }

    prepareForServerSwitch(): void {
        this.clearTokenRefresh();
        this.clearMessageHandlers();

        presence.clear();
        typing.clear();
        clearLocalMessages();
        clearForActiveServer();
    }

    clearSession(): void {
        wsService.disconnect();
        this.clearTokenRefresh();
        this.clearMessageHandlers();

        presence.clear();
        typing.clear();
        clearLocalMessages();
        clearForActiveServer();

        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        clearSessionSnapshot(getActiveServerId());

        queryClient.clear();
        void clearPersistedQueryCache();
        void clearMediaCache();
        authNetworkDegraded.set(false);
        loggedIn.set(false);
    }

    isAuthenticated(): boolean {
        return this.hasValidTokens() && get(loggedIn);
    }

    getAccessToken(): string | null {
        return localStorage.getItem('access_token');
    }

    addOptimisticMessage(
        chatId: number,
        content: string,
        options?: {
            reply_to?: number;
            attachment_ids?: number[];
            media?: any[];
            status?: 'queued' | 'sending';
        }
    ): string {
        const myId = this.getCurrentUserId();
        const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        if (myId == null) return tempId;
        const optimistic: ChatMessage = {
            id: localMessageIdFor(tempId),
            chat_id: chatId,
            sender_id: myId,
            reply_to_message_id: options?.reply_to ?? null,
            content,
            is_edited: false,
            created_at: new Date().toISOString(),
            edited_at: null,
            attachments: options?.attachment_ids?.length ? [] : null,
            reactions: null,
            status: options?.status ?? 'sending',
            clientId: tempId
        } as any;
        
        if (options?.media && options.media.length > 0) {
            (optimistic as any).media = options.media;
        }
        addLocalMessage(chatId, optimistic as any);
        this.updateMessageList(chatId, (prev) =>
            [...prev, optimistic].sort(
                (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            )
        );
        return tempId;
    }

    setOptimisticStatus(
        chatId: number,
        clientId: string,
        status: 'queued' | 'sending' | 'failed',
        statusError?: string | null
    ): void {
        setLocalMessageStatus(chatId, clientId, status, statusError);
        this.updateMessageList(chatId, (prev) =>
            prev.map((m) => {
                if ((m as any).clientId !== clientId) return m;
                const updated = { ...m, status, status_error: statusError ?? undefined };
                return updated as unknown as ChatMessage;
            })
        );
    }

    removeOptimisticMessage(chatId: number, clientId: string): void {
        removeLocalMessage(chatId, clientId);
        this.updateMessageList(chatId, (prev) =>
            prev.filter((m) => (m as any).clientId !== clientId)
        );
    }
}

export const session = Session.getInstance();

export function getAccessToken(): string | null {
    return session.getAccessToken();
}