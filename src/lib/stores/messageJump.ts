import { writable } from 'svelte/store';

export type MessageJumpRequest = {
    chatId: number;
    messageId: number;
    requestId: number;
};

const messageJumpStore = writable<MessageJumpRequest | null>(null);

let requestCounter = 0;

export function requestMessageJump(chatId: number, messageId: number) {
    requestCounter += 1;
    messageJumpStore.set({ chatId, messageId, requestId: requestCounter });
}

export function clearMessageJumpRequest() {
    messageJumpStore.set(null);
}

export const messageJumpTarget = {
    subscribe: messageJumpStore.subscribe,
};
