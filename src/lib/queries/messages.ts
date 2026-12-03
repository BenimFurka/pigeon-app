import { createQuery } from '@tanstack/svelte-query';
import { get } from 'svelte/store';
import { makeRequest, ApiRequestError } from '$lib/api';
import { chatKeys } from './chats';
import { reactions } from '$lib/stores/reactions';
import { loggedIn } from '$lib/stores/auth';
import { storePollFromMessage } from '$lib/queries/polls';
import { getLocalMessages, isLocalMessage } from '$lib/pending-messages';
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

export function mergeLocalMessages(chatId: number, serverMessages: Message[]): Message[] {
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
