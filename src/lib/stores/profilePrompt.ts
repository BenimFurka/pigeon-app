import { writable } from 'svelte/store';

export type ProfileRequest = {
    username: string;
    requestId: number;
};

const profileStore = writable<ProfileRequest | null>(null);

let requestCounter = 0;

export function requestProfileByUsername(username: string) {
    const trimmed = username.trim().replace(/^@/, '');
    if (!trimmed) return;
    requestCounter += 1;
    profileStore.set({ username: trimmed, requestId: requestCounter });
}

export function clearProfileRequest() {
    profileStore.set(null);
}

export const profileTarget = {
    subscribe: profileStore.subscribe,
};
