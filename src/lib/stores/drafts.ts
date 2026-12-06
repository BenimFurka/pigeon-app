import { derived, get, writable } from 'svelte/store';
import type { ChatPreview, MessageDraft, PendingAttachment } from '$lib/types/models';

export const draftsMap = writable<Record<number, MessageDraft | undefined>>({});

export function setDraftsMap(drafts: MessageDraft[]): void {
    const map: Record<number, MessageDraft | undefined> = {};
    for (const draft of drafts) {
        map[draft.chat_id] = draft;
    }
    draftsMap.set(map);
}

export function getDraftForChat(chatId: number): MessageDraft | undefined {
    return get(draftsMap)[chatId];
}

export function draftKeyFor(chat: ChatPreview | null | undefined): number | null {
    if (!chat) return null;
    if (chat.id > 0) return chat.id;
    const peerId = chat.other_user?.id;
    return peerId ? -peerId : null;
}

export function draftForChat(chatId: number) {
    return derived(draftsMap, ($map) => $map[chatId]);
}

export interface ComposerDraft {
    content: string;
    pending: PendingAttachment[];
}

const composerDrafts = new Map<number, ComposerDraft>();

export function getComposerDraft(chatKey: number): ComposerDraft | undefined {
    return composerDrafts.get(chatKey);
}

export function setComposerDraft(chatKey: number, draft: ComposerDraft): void {
    if (!draft.content.trim() && draft.pending.length === 0) {
        composerDrafts.delete(chatKey);
    } else {
        composerDrafts.set(chatKey, draft);
    }
}

export function clearComposerDraft(chatKey: number): void {
    composerDrafts.delete(chatKey);
}
