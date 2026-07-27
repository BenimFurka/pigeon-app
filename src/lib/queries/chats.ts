import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { makeRequest, uploadChatAvatar } from '$lib/api';
import type { Chat, ChatPreview, ChatMember } from '$lib/types/models';
import { presence } from '$lib/stores/presence';
import { get } from 'svelte/store';
import { loggedIn } from '$lib/stores/auth';

export const chatKeys = {
  all: ['chats'] as const,
  lists: () => [...chatKeys.all, 'list'] as const,
  previews: () => [...chatKeys.lists(), 'previews'] as const,
  detail: (id: number) => [...chatKeys.all, 'detail', id] as const,
  members: (id: number) => [...chatKeys.detail(id), 'members'] as const,
};

export function useChats(options?: { enabled?: boolean }) {
  return createQuery({
    queryKey: chatKeys.previews(),
    queryFn: async (): Promise<ChatPreview[]> => {
      const res = await makeRequest<ChatPreview[]>('/chats', null, true, 'GET');
      if (!res.data) throw new Error('No chats in response');
      
      for (const data of res.data) {
        if (data.other_user?.last_seen_at) {
          const currentPresence = get(presence)[data.other_user.id];
        
          if (currentPresence?.online) {
            presence.setOnline(data.other_user.id, data.other_user.last_seen_at);
          } else {
            presence.setOffline(data.other_user.id, data.other_user.last_seen_at);
          }
        }
        
      }
      return res.data;
    },
    staleTime: 60_000,
    gcTime: 1000 * 60 * 60 * 24 * 7,
    enabled: (options?.enabled !== false) && get(loggedIn),
  });
}

export function useJoinPublicChat() {
  const queryClient = useQueryClient();

  return createMutation({
    mutationFn: async (chatId: number): Promise<Chat> => {
      const res = await makeRequest<Chat>(`/chats/${chatId}/join`, null, true, 'POST');
      if (!res.data) throw new Error('Не удалось присоединиться к чату');
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
      queryClient.setQueryData(chatKeys.detail(data.id), data);
    },
  });
}

export function useChat(chatId: number, options?: { enabled?: boolean }) {
  return createQuery({
    queryKey: chatKeys.detail(chatId),
    queryFn: async (): Promise<Chat> => {
      const res = await makeRequest<Chat>(`/chats/${chatId}`, null, true, 'GET');
      if (!res.data) throw new Error('Chat not found');
      return res.data;
    },
    staleTime: 60_000,
    gcTime: 1000 * 60 * 60 * 24 * 7,
    enabled: (options?.enabled !== false) && get(loggedIn),
  });
}

export function useCreateChat() {
  const queryClient = useQueryClient();

  return createMutation({
    mutationFn: async (payload: {
      chat_type: string;
      name?: string;
      description?: string;
      is_public: boolean;
      member_ids: number[];
    }): Promise<ChatPreview> => {
      const res = await makeRequest<ChatPreview>('/chats', { data: payload }, true, 'POST');
      if (!res.data) throw new Error('Failed to create chat');
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
      queryClient.setQueryData(chatKeys.detail(data.id), data);
    },
  });
}

export function useUploadChatAvatar() {
  const queryClient = useQueryClient();

  return createMutation({
    mutationFn: async ({ chatId, file }: { chatId: number; file: File }) => {
      const res = await uploadChatAvatar(chatId, file);
      if (!res.data) {
        throw new Error('Failed to upload chat avatar');
      }
      return res.data;
    },
    onSuccess: (updatedChat: any, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
      queryClient.setQueryData(chatKeys.detail(chatId), updatedChat);
    },
  });
}

export function useChatMembers(chatId: number, options?: { enabled?: boolean }) {
  return createQuery({
    queryKey: chatKeys.members(chatId),
    queryFn: async (): Promise<ChatMember[]> => {
      const res = await makeRequest<ChatMember[]>(`/chats/${chatId}/members`, null, true, 'GET');
      if (!res.data) throw new Error('No members in response');
      return res.data;
    },
    staleTime: 60_000,
    gcTime: 1000 * 60 * 60 * 24 * 7,
    enabled: (options?.enabled !== false) && get(loggedIn),
  });
}

export function useAddMember() {
  const queryClient = useQueryClient();

  return createMutation({
    mutationFn: async ({ chatId, userId }: { chatId: number; userId: number }) => {
      const res = await makeRequest<ChatMember>(`/chats/${chatId}/members`, { data: { user_id: userId } }, true, 'POST');
      if (!res.data) throw new Error('Failed to add member');
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: chatKeys.members(chatId) });
      queryClient.invalidateQueries({ queryKey: chatKeys.detail(chatId) });
      queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
    },
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();

  return createMutation({
    mutationFn: async ({ chatId, userId }: { chatId: number; userId: number }) => {
      const res = await makeRequest(`/chats/${chatId}/members/${userId}`, null, true, 'DELETE');
      if ((res as any).error) throw new Error((res as any).error?.message || 'Failed to remove member');
      return true;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: chatKeys.members(chatId) });
      queryClient.invalidateQueries({ queryKey: chatKeys.detail(chatId) });
      queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
    },
  });
}

export function useUpdateMemberPermissions() {
  const queryClient = useQueryClient();

  return createMutation({
    mutationFn: async ({ chatId, userId, permissions }: { chatId: number; userId: number; permissions: Partial<Pick<ChatMember, 'role' | 'can_send_messages' | 'can_manage_messages' | 'can_manage_members' | 'can_manage_chat'>> }) => {
      const res = await makeRequest<ChatMember>(`/chats/${chatId}/members/${userId}`, { data: permissions }, true, 'PUT');
      if (!res.data) throw new Error('Failed to update member permissions');
      return res.data;
    },
    onSuccess: (_, { chatId }) => {
      queryClient.invalidateQueries({ queryKey: chatKeys.members(chatId) });
      queryClient.invalidateQueries({ queryKey: chatKeys.detail(chatId) });
    },
  });
}