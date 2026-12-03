import { browser } from '$app/environment';
import { goto } from '$app/navigation';

export async function softNavigate(url: string) {
    if (!browser) return;
    try {
        await goto(url);
    } catch (error) {
        console.error('[softNavigate] Navigation failed', error);
    }
}

export function getCurrentChatId(): number | null {
    if (!browser) return null;

    const pathMatch = window.location.pathname.match(/^\/(web\/)?chats\/(\d+)$/);
    return pathMatch ? parseInt(pathMatch[2], 10) : null;
}

export function isInChat(): boolean {
    return getCurrentChatId() !== null;
}
