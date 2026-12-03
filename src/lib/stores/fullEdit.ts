import { writable } from 'svelte/store';
import type { Message } from '$lib/types/models';

export const fullEditRequest = writable<{ message: Message; draft?: string; requestId: number } | null>(null);

let requestCounter = 0;

export function requestFullEdit(message: Message, draft?: string) {
    requestCounter += 1;
    fullEditRequest.set({ message, draft, requestId: requestCounter });
}
