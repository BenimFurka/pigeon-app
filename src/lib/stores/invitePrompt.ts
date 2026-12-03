import { writable } from 'svelte/store';

export type JoinByInviteRequest = {
    code: string;
    requestId: number;
};

const joinByInviteStore = writable<JoinByInviteRequest | null>(null);

let requestCounter = 0;

export function requestJoinByInvite(code: string) {
    requestCounter += 1;
    joinByInviteStore.set({ code, requestId: requestCounter });
}

export function clearJoinByInviteRequest() {
    joinByInviteStore.set(null);
}

export const joinByInviteTarget = {
    subscribe: joinByInviteStore.subscribe,
};