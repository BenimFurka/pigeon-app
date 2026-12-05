import { createQuery } from '@tanstack/svelte-query';
import { get } from 'svelte/store';
import { makeRequest } from '$lib/api';
import { loggedIn } from '$lib/stores/auth';
import { queryClient } from '$lib/query';
import { setDraftsMap } from '$lib/stores/drafts';
import { ChatType, type ChatPreview, type MessageDraft } from '$lib/types/models';

export const draftKeys = {
    all: ['drafts'] as const,
    list: () => [...draftKeys.all, 'list'] as const,
};

export type DraftPayload = {
    content: string;
    reply_to_message_id?: number | null;
};

export function useDrafts(options?: { enabled?: boolean }) {
    return createQuery({
        queryKey: draftKeys.list(),
        queryFn: async (): Promise<MessageDraft[]> => {
            const res = await makeRequest<MessageDraft[]>('/users/me/drafts', null, true, 'GET');
            if (!res.data) throw new Error('No drafts in response');
            setDraftsMap(res.data);
            return res.data;
        },
        staleTime: 30_000,
        gcTime: 1000 * 60 * 60,
        enabled: (options?.enabled !== false) && get(loggedIn),
    });
}

export function getDraftsCache(): MessageDraft[] {
    return queryClient.getQueryData<MessageDraft[]>(draftKeys.list()) ?? [];
}

function setDraftsCache(drafts: MessageDraft[]): void {
    queryClient.setQueryData(draftKeys.list(), drafts);
    setDraftsMap(drafts);
}

export function applyDraftUpdated(draft: MessageDraft): void {
    const drafts = getDraftsCache().filter((d) => d.chat_id !== draft.chat_id);
    drafts.unshift(draft);
    setDraftsCache(drafts);
}

export function applyDraftDeleted(chatId: number): void {
    setDraftsCache(getDraftsCache().filter((d) => d.chat_id !== chatId));
}

export async function saveDraft(chatId: number, payload: DraftPayload): Promise<void> {
    try {
        const res = await makeRequest<MessageDraft | null>(
            `/drafts/${chatId}`,
            { data: { content: payload.content, reply_to_message_id: payload.reply_to_message_id ?? null } },
            true,
            'PUT'
        );
        const trimmed = payload.content.trim();
        if (!trimmed) {
            applyDraftDeleted(chatId);
        } else if (res.data) {
            applyDraftUpdated(res.data);
        } else {
            applyDraftDeleted(chatId);
        }
    } catch (err) {
        console.debug('[drafts] save failed:', err);
    }
}

export async function deleteDraft(chatId: number): Promise<void> {
    try {
        await makeRequest<null>(`/drafts/${chatId}`, null, true, 'DELETE');
        applyDraftDeleted(chatId);
    } catch (err) {
        console.debug('[drafts] delete failed:', err);
    }
}

const migratedEphemeralKeys = new Set<number>();

export function migrateEphemeralDrafts(chats: ChatPreview[], drafts: MessageDraft[]): void {
    if (drafts.length === 0) return;
    for (const draft of drafts) {
        if (draft.chat_id >= 0 || migratedEphemeralKeys.has(draft.chat_id)) continue;
        const peerId = -draft.chat_id;
        const chat = chats.find(
            (c) => c.id > 0 && c.chat_type === ChatType.DM && c.other_user?.id === peerId
        );
        if (!chat) continue;
        migratedEphemeralKeys.add(draft.chat_id);
        void saveDraft(chat.id, {
            content: draft.content,
            reply_to_message_id: draft.reply_to_message_id,
        });
        void deleteDraft(draft.chat_id);
    }
}
