import { session } from '$lib/session';
import { wsService } from '$lib/ws-service';
import { uploadAttachment } from '$lib/api';
import { apiErrorText } from '$lib/errors';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import type { MessageMedia, OutboundMedia, PendingAttachment } from '$lib/types/models';
import { disposePendingAttachments, toOutboundMediaList } from '$lib/utils/media';

interface RetryPayload {
    chatId: number;
    content: string;
    replyTo?: number;
    clientId: string;
    pending: PendingAttachment[];
    extraMedia?: MessageMedia[];
}

const failedPayloads = new Map<string, RetryPayload>();
const inFlight = new Set<string>();

function describeSendError(err: unknown): string {
    const message = err instanceof Error ? err.message : String(err ?? '');
    if (/websocket|not connected/i.test(message)) {
        return get(t)('message_input.send_failed_not_connected');
    }
    return apiErrorText(err, 'message_input.send_failed_unknown');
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

    const clientId = session.addOptimisticMessage(chatId, content, {
        reply_to: replyTo,
        media: localMedia.length ? localMedia : undefined,
    });

    const payload: RetryPayload = { chatId, content, replyTo, clientId, pending, extraMedia };

    await performSend(payload);

    return clientId;
}

export async function retryFailedMessage(clientId: string): Promise<void> {
    const payload = failedPayloads.get(clientId);
    if (!payload) {
        console.warn('[messageSender] No retry payload for', clientId);
        return;
    }
    session.setOptimisticStatus(payload.chatId, clientId, 'sending');
    await performSend(payload);
}

export function discardFailedMessage(clientId: string): void {
    const payload = failedPayloads.get(clientId);
    if (!payload) return;
    failedPayloads.delete(clientId);
    disposePendingAttachments(payload.pending);
    session.removeOptimisticMessage(payload.chatId, clientId);
}

async function performSend(payload: RetryPayload): Promise<void> {
    const { chatId, content, replyTo, clientId, pending, extraMedia } = payload;

    if (inFlight.has(clientId)) return;
    inFlight.add(clientId);

    try {
        if (wsService.getStatus() !== 'connected') {
            throw new Error('WebSocket is not connected');
        }

        let serverMedia: MessageMedia[] = [];
        if (pending.length > 0) {
            const results = await Promise.all(
                pending.map((p) => uploadAttachment(chatId, p.file))
            );
            serverMedia = results.map(
                (res) => res.data as unknown as MessageMedia
            );
        }
        if (extraMedia && extraMedia.length > 0) {
            serverMedia = [...serverMedia, ...extraMedia];
        }

        const messageData: {
            chat_id: number;
            content: string;
            reply_to?: number;
            media?: OutboundMedia[];
        } = {
            chat_id: chatId,
            content,
            reply_to: replyTo,
        };
        if (serverMedia.length) messageData.media = toOutboundMediaList(serverMedia);

        await wsService.send({ type: 'send_message', data: messageData });
        
        failedPayloads.delete(clientId);
        disposePendingAttachments(pending);
    } catch (err) {
        console.error('[messageSender] Failed to send message:', err);
        failedPayloads.set(clientId, payload);
        session.setOptimisticStatus(chatId, clientId, 'failed', describeSendError(err));
        throw err;
    } finally {
        inFlight.delete(clientId);
    }
}
