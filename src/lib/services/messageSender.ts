import { session } from '$lib/session';
import { wsService } from '$lib/ws-service';
import { uploadAttachment, isNetworkError } from '$lib/api';
import { apiErrorText } from '$lib/errors';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import type { MessageMedia, OutboundMedia, PendingAttachment } from '$lib/types/models';
import { disposePendingAttachments, fillLocalMediaDimensions, getMediaFileUrl, getMediaThumbnailUrl, toOutboundMediaList } from '$lib/utils/media';
import { prefetchMedia } from '$lib/media-cache';
import {
    adoptOwner,
    enqueue,
    ensureLoaded,
    getEntry,
    getNextQueuedEntry,
    markFailed,
    markQueued,
    markSending,
    markSent,
    onConfirmed,
    removeEntry,
    updateEntry,
} from '$lib/outbound-queue';
import { findLocalMessageByClientId } from '$lib/pending-messages';

const inFlight = new Set<string>();

let initialized = false;
let wsReady = false;
let flushing = false;
let flushScheduled = false;

function describeSendError(err: unknown): string {
    const message = err instanceof Error ? err.message : String(err ?? '');
    if (/websocket|not connected|not initialized|connection/i.test(message)) {
        return get(t)('message_input.send_failed_not_connected');
    }
    return apiErrorText(err, 'message_input.send_failed_unknown');
}

function isTransientSendError(err: unknown): boolean {
    if (isNetworkError(err)) return true;
    const message = err instanceof Error ? err.message : String(err ?? '');
    return /websocket|not connected|not initialized|network|offline|connection|timed? ?out|ECONN/i.test(
        message
    );
}

function scheduleFlush(): void {
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(() => {
        flushScheduled = false;
        void flushQueue();
    });
}

export function initializeOutboundQueue(): void {
    if (initialized) return;
    initialized = true;

    ensureLoaded();

    wsService.onStatus((status) => {
        if (status !== 'connected') {
            wsReady = false;
        } else if (wsService.isAuthenticated()) {
            wsReady = true;
            scheduleFlush();
        }
    });

    wsService.onMessage('authenticated', () => {
        wsReady = true;
        scheduleFlush();
    });

    if (typeof window !== 'undefined') {
        window.addEventListener('online', scheduleFlush);
        window.addEventListener('focus', scheduleFlush);
    }

    onConfirmed((entry) => {
        disposePendingAttachments(entry.pending);
    });

    if (wsService.getStatus() === 'connected' && wsService.isAuthenticated()) {
        wsReady = true;
        const userId = session.getCurrentUserId();
        if (userId != null) adoptOwner(userId);
    }
    scheduleFlush();
}

async function flushQueue(): Promise<void> {
    if (flushing || !wsReady) return;
    flushing = true;
    const canSend = () => wsReady;
    try {
        while (canSend()) {
            const entry = getNextQueuedEntry();
            if (!entry) break;
            const result = await attemptSend(entry.clientId);
            if (result === 'transient' || result === 'skip') break;
        }
    } finally {
        flushing = false;
    }
}

async function attemptSend(
    clientId: string
): Promise<'ok' | 'transient' | 'permanent' | 'skip'> {
    const entry = getEntry(clientId);
    if (!entry || entry.status !== 'queued') return 'skip';
    if (inFlight.has(clientId)) return 'skip';

    inFlight.add(clientId);
    markSending(clientId);
    session.setOptimisticStatus(entry.chatId, clientId, wsReady ? 'sending' : 'queued');

    try {
        let serverMedia = entry.serverMedia ? [...entry.serverMedia] : [];

        if (entry.pending.length > 0 && !entry.pendingUploaded) {
            const uploaded: MessageMedia[] = [];
            for (const pending of entry.pending) {
                const res = await uploadAttachment(entry.chatId, pending.file);
                uploaded.push(res.data as unknown as MessageMedia);
            }
            serverMedia = [...serverMedia, ...uploaded];
            updateEntry(clientId, { serverMedia, pendingUploaded: true });

            if (uploaded.length > 0) {
                void prefetchMedia(
                    uploaded
                        .flatMap((m) => [getMediaFileUrl(m), getMediaThumbnailUrl(m)])
                        .filter((url): url is string => Boolean(url))
                );
            }
        }

        if (entry.extraMedia?.length) {
            serverMedia = [...serverMedia, ...entry.extraMedia];
        }

        const messageData: {
            chat_id: number;
            content: string;
            reply_to?: number;
            media?: OutboundMedia[];
            client_id: string;
        } = {
            chat_id: entry.chatId,
            content: entry.content,
            client_id: clientId,
        };
        if (entry.replyTo != null) messageData.reply_to = entry.replyTo;
        if (serverMedia.length) messageData.media = toOutboundMediaList(serverMedia);

        await wsService.send({ type: 'send_message', data: messageData });
        markSent(clientId);
        return 'ok';
    } catch (err) {
        console.error('[messageSender] Failed to send message:', err);
        if (isTransientSendError(err)) {
            markQueued(clientId);
            session.setOptimisticStatus(entry.chatId, clientId, 'queued');
            return 'transient';
        }

        const errorText = describeSendError(err);
        markFailed(clientId, errorText);
        session.setOptimisticStatus(entry.chatId, clientId, 'failed', errorText);
        return 'permanent';
    } finally {
        inFlight.delete(clientId);
    }
}

export function isSendInFlight(clientId: string): boolean {
    return inFlight.has(clientId);
}

export async function sendMessageWithAttachments(params: {
    chatId: number;
    content: string;
    replyTo?: number;
    pending: PendingAttachment[];
    extraMedia?: MessageMedia[];
}): Promise<string> {
    const { chatId, content, replyTo, pending, extraMedia } = params;

    const localMedia: MessageMedia[] = [
        ...pending.map((p) => p.localMedia),
        ...(extraMedia ?? []),
    ];

    await Promise.all(localMedia.map((media) => fillLocalMediaDimensions(media)));

    const clientId = session.addOptimisticMessage(chatId, content, {
        reply_to: replyTo,
        media: localMedia.length ? localMedia : undefined,
        status: wsReady ? 'sending' : 'queued',
    });

    enqueue({
        clientId,
        chatId,
        content,
        replyTo,
        pending,
        extraMedia,
        createdAt: Date.now(),
        status: 'queued',
    });
    scheduleFlush();

    return clientId;
}

export async function retryFailedMessage(clientId: string): Promise<void> {
    let entry = getEntry(clientId);

    if (!entry) {
        const local = findLocalMessageByClientId(clientId);
        if (!local) {
            console.warn('[messageSender] No retry payload for', clientId);
            return;
        }
        entry = enqueue({
            clientId,
            chatId: local.chat_id,
            content: local.content,
            replyTo: local.reply_to_message_id ?? undefined,
            pending: [],
            createdAt: new Date(local.created_at).getTime() || Date.now(),
            status: 'queued',
        });
    }

    markQueued(clientId);
    session.setOptimisticStatus(entry.chatId, clientId, wsReady ? 'sending' : 'queued');
    scheduleFlush();
}

export async function sendQueuedMessage(clientId: string): Promise<void> {
    await retryFailedMessage(clientId);
}

export function discardFailedMessage(clientId: string): void {
    const entry = removeEntry(clientId);
    if (entry) disposePendingAttachments(entry.pending);

    const local = findLocalMessageByClientId(clientId);
    const chatId = local?.chat_id ?? entry?.chatId;
    if (chatId != null) {
        session.removeOptimisticMessage(chatId, clientId);
    }
}
