import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { get } from 'svelte/store';
import { blockUser as apiBlockUser, getUserRelationship, unblockUser as apiUnblockUser } from '$lib/api';
import { loggedIn } from '$lib/stores/auth';
import type { RelationshipInfo } from '$lib/types/models';

export const relationshipKeys = {
    all: ['relationship'] as const,
    detail: (userId: number) => [...relationshipKeys.all, userId] as const,
};

export function useRelationship(userId: number | null | undefined, enabled = true) {
    return createQuery({
        queryKey: relationshipKeys.detail(userId ?? 0),
        queryFn: async (): Promise<RelationshipInfo | null> => {
            if (!userId) return null;
            const res = await getUserRelationship(userId);
            return res.data ?? null;
        },
        enabled: enabled && !!userId && get(loggedIn),
        staleTime: 30 * 1000,
    });
}

export function useBlockActions(userId: number) {
    const queryClient = useQueryClient();
    const invalidate = () =>
        queryClient.invalidateQueries({ queryKey: relationshipKeys.detail(userId) });

    const block = createMutation({
        mutationFn: () => apiBlockUser(userId),
        onSuccess: invalidate,
    });
    const unblock = createMutation({
        mutationFn: () => apiUnblockUser(userId),
        onSuccess: invalidate,
    });

    return { block, unblock };
}
