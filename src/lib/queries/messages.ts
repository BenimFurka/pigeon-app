import { createQuery } from '@tanstack/svelte-query';
import { get } from 'svelte/store';
import { makeRequest, ApiRequestError } from '$lib/api';
import { chatKeys } from './chats';
import { reactions } from '$lib/stores/reactions';
import { loggedIn } from '$lib/stores/auth';
import { storePollFromMessage } from '$lib/queries/polls';
import {
  ensureLocalMessage,
  getLocalMessages,
  isLocalMessage,
  localMessageIdFor,
  removeLocalMessage,
  type LocalMessage,
} from '$lib/pending-messages';
import { confirmEntry, getEntriesForChat } from '$lib/outbound-queue';
import { profileKeys, type Profile } from './profile';
import type { Message } from '$lib/types/models';
import { queryClient } from '$lib/query';

export type GetMessagesParams = {
  limit?: number;
  before_id?: number;
  after_id?: number;
};

export const messageKeys = {
  all: ['messages'] as const,
  list: (chatId: number) => [...messageKeys.all, chatId] as const,
};

function buildQueryString(params?: GetMessagesParams): string {
  if (!params) return '';

  const search = new URLSearchParams();
  if (typeof params.limit === 'number') search.set('limit', String(params.limit));
  if (typeof params.before_id === 'number') search.set('before_id', String(params.before_id));
  if (typeof params.after_id === 'number') search.set('after_id', String(params.after_id));

  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

function getCurrentUserId(): number | null {
  const profileData = queryClient.getQueryData<Profile>(profileKeys.current());
  return profileData?.id || null;
}

export type MessageContextResult = {
  messages: Message[];
  targetId: number;
};

export async function fetchMessagesAround(
  chatId: number,
  messageId: number,
  before = 50,
  after = 0
): Promise<MessageContextResult> {
  const search = new URLSearchParams();
  search.set('before', String(before));
  search.set('after', String(after));

  const res = await makeRequest<{ messages: Message[]; target_message_id: number }>(
    `/chats/${chatId}/messages/${messageId}/context?${search.toString()}`,
    null,
    true,
    'GET'
  );
  if (!res.data) throw new Error('No message context in response');
  return {
    messages: res.data.messages,
    targetId: res.data.target_message_id,
  };
}

export async function fetchMessages(chatId: number, params?: GetMessagesParams): Promise<Message[]> {
  const res = await makeRequest<Message[]>(
    `/chats/${chatId}/messages${buildQueryString(params)}`,
    null,
    true,
    'GET'
  );
  if (!res.data) throw new Error('No messages in response');
  
  const reactionsStore = get(reactions);
  const newReactionsState = { ...reactionsStore };
  const currentUserId = getCurrentUserId();
  
  res.data.forEach(message => {
    if (message.reactions && message.reactions.length > 0) {
      newReactionsState[message.id] = message.reactions;
    } else {
      delete newReactionsState[message.id];
    }
    
    if (message.media && message.media.length > 0) {
      const pollMedia = message.media.find(m => m.type === 'Poll');
      if (pollMedia) {
        storePollFromMessage(message, currentUserId);
      }
    }
  });
  
  reactions.set(newReactionsState);

  return isPaginated(params) ? res.data : mergeLocalMessages(chatId, res.data);
}

function isPaginated(params?: GetMessagesParams): boolean {
  return typeof params?.before_id === 'number' || typeof params?.after_id === 'number';
}

function syncQueuedLocals(chatId: number, userId: number): void {
  for (const entry of getEntriesForChat(chatId)) {
    const status: LocalMessage['status'] =
      entry.status === 'failed' ? 'failed' : entry.status === 'queued' ? 'queued' : 'sending';
    const local: LocalMessage = {
      id: localMessageIdFor(entry.clientId),
      chat_id: chatId,
      sender_id: userId,
      reply_to_message_id: entry.replyTo ?? null,
      content: entry.content,
      is_edited: false,
      created_at: new Date(entry.createdAt).toISOString(),
      edited_at: null,
      media: null,
      reactions: null,
      status,
      status_error: entry.error ?? undefined,
      clientId: entry.clientId,
    };
    ensureLocalMessage(chatId, local);
  }
}

function matchesLocalMessage(local: LocalMessage, server: Message): boolean {
  if (!local.clientId) return false;
  if (local.status === 'queued') return false;
  if (local.sender_id !== server.sender_id) return false;
  if (local.content !== server.content) return false;
  if ((local.reply_to_message_id ?? null) !== (server.reply_to_message_id ?? null)) return false;

  const localTime = new Date(local.created_at).getTime();
  const serverTime = new Date(server.created_at).getTime();
  if (Number.isFinite(localTime) && Number.isFinite(serverTime) && serverTime < localTime - 5 * 60_000) {
    return false;
  }
  return true;
}

function reconcileLocalMessages(chatId: number, serverMessages: Message[]): Set<string> {
  const confirmed = new Set<string>();
  const remaining = [...getLocalMessages(chatId)];
  if (remaining.length === 0) return confirmed;

  const sorted = [...serverMessages].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  for (const server of sorted) {
    const index = remaining.findIndex((local) => matchesLocalMessage(local, server));
    if (index === -1) continue;
    const [matched] = remaining.splice(index, 1);
    if (matched.clientId) {
      confirmed.add(matched.clientId);
      removeLocalMessage(chatId, matched.clientId);
      confirmEntry(matched.clientId);
    }
  }
  return confirmed;
}

export function mergeLocalMessages(chatId: number, serverMessages: Message[]): Message[] {
  const userId = getCurrentUserId();
  if (userId != null) syncQueuedLocals(chatId, userId);
  const confirmedClientIds = reconcileLocalMessages(chatId, serverMessages);

  const local = getLocalMessages(chatId);
  const cached = queryClient.getQueryData<Message[]>(messageKeys.list(chatId)) ?? [];
  if (local.length === 0 && cached.length === 0) return serverMessages;

  const serverById = new Map(serverMessages.map((m) => [m.id, m]));
  const newestServerId = serverMessages.reduce((max, m) => (m.id > max ? m.id : max), 0);

  const keep = new Map<number, Message>();
  for (const message of local) {
    if (message.id > 0 && serverById.has(message.id)) continue;
    keep.set(message.id, message as Message);
  }
  for (const message of cached) {
    if (keep.has(message.id)) continue;
    if ((message as any).clientId && confirmedClientIds.has((message as any).clientId)) continue;
    if (isLocalMessage(message)) {
      keep.set(message.id, message);
      continue;
    }
    if (message.id > newestServerId) {
      keep.set(message.id, message);
      continue;
    }
    const serverCopy = serverById.get(message.id);
    if (
      serverCopy &&
      message.edited_at &&
      serverCopy.edited_at &&
      message.edited_at > serverCopy.edited_at
    ) {
      keep.set(message.id, message);
    }
  }

  if (keep.size === 0) return serverMessages;

  const merged = [...serverMessages, ...keep.values()].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  return merged;
}

export async function saveMessageToSaved(chatId: number, messageId: number): Promise<Message | null> {
  const res = await makeRequest<Message>(
    `/chats/${chatId}/messages/${messageId}/save`,
    null,
    true,
    'POST'
  );
  const saved = res.data ?? null;
  if (saved) {
    queryClient.invalidateQueries({ queryKey: messageKeys.list(saved.chat_id) });
    queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
  }
  return saved;
}

export function useMessages(
  chatId: number,
  options?: { enabled?: boolean; params?: GetMessagesParams }
) {
  return createQuery({
    queryKey: messageKeys.list(chatId),
    queryFn: async (): Promise<Message[]> => {
      return fetchMessages(chatId, options?.params);
    },
    retry: (failureCount, error) =>
      !(error instanceof ApiRequestError && (error.status === 403 || error.status === 404)) &&
      failureCount < 3,
    staleTime: 60_000,
    gcTime: 1000 * 60 * 60 * 24 * 7,
    enabled: (options?.enabled !== false) && get(loggedIn),
  });
}
