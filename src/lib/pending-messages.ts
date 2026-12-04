import type { Message } from '$lib/types/models';

export type LocalMessageStatus = 'sending' | 'failed';

export type LocalMessage = Message & {
    status?: LocalMessageStatus;
    clientId?: string;
};

const localByChat = new Map<number, LocalMessage[]>();

function list(chatId: number): LocalMessage[] {
    return localByChat.get(chatId) ?? [];
}

export function isLocalMessage(message: { id?: number; status?: string } | null | undefined): boolean {
    if (!message) return false;
    return message.status === 'sending' || message.status === 'failed';
}

export function addLocalMessage(chatId: number, message: LocalMessage): void {
    const current = list(chatId).filter((m) => m.clientId !== message.clientId);
    localByChat.set(chatId, [...current, message]);
}

export function setLocalMessageStatus(
    chatId: number,
    clientId: string,
    status: LocalMessageStatus,
    statusError?: string | null
): void {
    const current = list(chatId);
    const index = current.findIndex((m) => m.clientId === clientId);
    if (index === -1) return;
    const next = [...current];
    next[index] = { ...next[index], status, status_error: statusError ?? undefined };
    localByChat.set(chatId, next);
}

export function removeLocalMessage(chatId: number, clientId: string): void {
    const current = list(chatId);
    if (!current.some((m) => m.clientId === clientId)) return;
    localByChat.set(chatId, current.filter((m) => m.clientId !== clientId));
}

export function confirmLocalMessage(
    chatId: number,
    serverMessage: Message,
    matches: (local: LocalMessage, server: Message) => boolean
): boolean {
    const current = list(chatId);
    const index = current.findIndex((local) => matches(local, serverMessage));
    if (index === -1) return false;
    localByChat.set(chatId, current.filter((_, i) => i !== index));
    return true;
}

export function removeLocalMessagesById(chatId: number, messageIds: number[]): void {
    const ids = new Set(messageIds);
    if (ids.size === 0) return;
    const current = list(chatId);
    const next = current.filter((m) => !ids.has(m.id));
    if (next.length !== current.length) localByChat.set(chatId, next);
}

export function getLocalMessages(chatId: number): LocalMessage[] {
    return list(chatId);
}

export function clearLocalMessages(): void {
    localByChat.clear();
}