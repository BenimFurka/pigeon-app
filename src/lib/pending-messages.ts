import type { Message } from '$lib/types/models';

export type LocalMessageStatus = 'queued' | 'sending' | 'failed';

export type LocalMessage = Omit<Message, 'status'> & {
    status?: LocalMessageStatus;
    clientId?: string;
};

const localByChat = new Map<number, LocalMessage[]>();
const localIdByClientId = new Map<string, number>();
let localIdCounter = 0;

function list(chatId: number): LocalMessage[] {
    return localByChat.get(chatId) ?? [];
}

export function isLocalMessage(message: { id?: number; status?: string } | null | undefined): boolean {
    if (!message) return false;
    return message.status === 'queued' || message.status === 'sending' || message.status === 'failed';
}

export function findLocalMessageByClientId(clientId: string): LocalMessage | undefined {
    for (const messages of localByChat.values()) {
        const found = messages.find((message) => message.clientId === clientId);
        if (found) return found;
    }
    return undefined;
}

export function localMessageIdFor(clientId: string): number {
    const existing = localIdByClientId.get(clientId);
    if (existing != null) return existing;
    const id = -(++localIdCounter);
    localIdByClientId.set(clientId, id);
    return id;
}

export function ensureLocalMessage(chatId: number, message: LocalMessage): void {
    if (!message.clientId) return;
    if (list(chatId).some((item) => item.clientId === message.clientId)) return;
    addLocalMessage(chatId, message);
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
): LocalMessage | null {
    const current = list(chatId);
    const index = current.findIndex((local) => matches(local, serverMessage));
    if (index === -1) return null;
    const confirmed = current[index];
    localByChat.set(chatId, current.filter((_, i) => i !== index));
    return confirmed;
}

export function takeLocalMessageByClientId(chatId: number, clientId: string): LocalMessage | null {
    const current = list(chatId);
    const index = current.findIndex((message) => message.clientId === clientId);
    if (index === -1) return null;
    const confirmed = current[index];
    localByChat.set(chatId, current.filter((_, i) => i !== index));
    return confirmed;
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
    localIdByClientId.clear();
}