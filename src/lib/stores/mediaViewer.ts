import { writable } from 'svelte/store';
import type { WheelAction } from '$lib/utils/mediaViewer';

export const MEDIA_VIEWER_STORAGE_KEY = 'pigeon_media_viewer';

export interface MediaViewerSettings {
    wheel: WheelAction;
    doubleClickZoom: boolean;
}

const WHEEL_ACTIONS: readonly WheelAction[] = ['zoom', 'navigate'];

export const DEFAULT_MEDIA_VIEWER_SETTINGS: MediaViewerSettings = {
    wheel: 'zoom',
    doubleClickZoom: true
};

function isWheelAction(value: unknown): value is WheelAction {
    return typeof value === 'string' && (WHEEL_ACTIONS as readonly string[]).includes(value);
}

function load(): MediaViewerSettings {
    if (typeof window === 'undefined') return { ...DEFAULT_MEDIA_VIEWER_SETTINGS };
    try {
        const raw = window.localStorage.getItem(MEDIA_VIEWER_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_MEDIA_VIEWER_SETTINGS };

        const parsed = JSON.parse(raw);
        return {
            wheel: isWheelAction(parsed?.wheel) ? parsed.wheel : DEFAULT_MEDIA_VIEWER_SETTINGS.wheel,
            doubleClickZoom:
                typeof parsed?.doubleClickZoom === 'boolean'
                    ? parsed.doubleClickZoom
                    : DEFAULT_MEDIA_VIEWER_SETTINGS.doubleClickZoom
        };
    } catch {
        return { ...DEFAULT_MEDIA_VIEWER_SETTINGS };
    }
}

function createMediaViewerStore() {
    const initial = load();
    const { subscribe, set } = writable<MediaViewerSettings>(initial);
    let current = initial;

    function commit(next: MediaViewerSettings) {
        current = next;
        set(next);
        if (typeof window === 'undefined') return;
        try {
            window.localStorage.setItem(MEDIA_VIEWER_STORAGE_KEY, JSON.stringify(next));
        } catch { }
    }

    return {
        subscribe,
        setWheel(action: WheelAction) {
            if (!isWheelAction(action)) return;
            commit({ ...current, wheel: action });
        },
        setDoubleClickZoom(enabled: boolean) {
            commit({ ...current, doubleClickZoom: enabled });
        },
        reset() {
            commit({ ...DEFAULT_MEDIA_VIEWER_SETTINGS });
        }
    };
}

export const mediaViewer = createMediaViewerStore();