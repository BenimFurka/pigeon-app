import { writable } from 'svelte/store';

export type ChatOpenRequest = {
    chatId: number;
    messageId?: number;
    requestId: number;
};

const chatOpenStore = writable<ChatOpenRequest | null>(null);

let requestCounter = 0;

export function requestChatOpen(chatId: number) {
    requestCounter += 1;
    chatOpenStore.set({ chatId, requestId: requestCounter });
}

export function requestChatOpenWithMessage(chatId: number, messageId: number) {
    requestCounter += 1;
    chatOpenStore.set({ chatId, messageId, requestId: requestCounter });
}

export function clearChatOpenRequest() {
    chatOpenStore.set(null);
}

export const chatNavigationTarget = {
    subscribe: chatOpenStore.subscribe,
};
