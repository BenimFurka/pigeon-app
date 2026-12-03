import { writable } from 'svelte/store';

const OWN_STORAGE_KEY = 'pigeon_own_bubble';
const OTHER_STORAGE_KEY = 'pigeon_other_bubble';

export const BUBBLE_STORAGE_KEYS = [OWN_STORAGE_KEY, OTHER_STORAGE_KEY] as const;

export type OwnBubbleStyle = 'accent' | 'neutral';
export type OtherBubbleStyle = 'neutral' | 'accent';

export type BubbleSettings = {
	own: OwnBubbleStyle;
	other: OtherBubbleStyle;
};

const DEFAULTS: BubbleSettings = { own: 'accent', other: 'neutral' };

function readStyle<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
	if (typeof window === 'undefined') return fallback;
	const raw = window.localStorage.getItem(key);
	return (allowed as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback;
}

function loadSettings(): BubbleSettings {
	return {
		own: readStyle(OWN_STORAGE_KEY, ['accent', 'neutral'], DEFAULTS.own),
		other: readStyle(OTHER_STORAGE_KEY, ['neutral', 'accent'], DEFAULTS.other)
	};
}

function applySettings(settings: BubbleSettings) {
	if (typeof document === 'undefined') return;

	const root = document.documentElement;
	root.dataset.ownBubble = settings.own;
	root.dataset.otherBubble = settings.other;
}

function createBubbleStore() {
	const initial = loadSettings();
	const { subscribe, set } = writable<BubbleSettings>(initial);
	let current = initial;

	if (typeof window !== 'undefined') {
		applySettings(initial);
	}

	function commit(next: BubbleSettings) {
		current = next;
		set(current);
		if (typeof window !== 'undefined') {
			window.localStorage.setItem(OWN_STORAGE_KEY, current.own);
			window.localStorage.setItem(OTHER_STORAGE_KEY, current.other);
			applySettings(current);
		}
	}

	return {
		subscribe,
		setAll(next: BubbleSettings) {
			commit({ ...next });
		},
		setOwn(own: OwnBubbleStyle) {
			commit({ ...current, own });
		},
		setOther(other: OtherBubbleStyle) {
			commit({ ...current, other });
		},
		reset() {
			commit({ ...DEFAULTS });
		}
	};
}

export const bubbles = createBubbleStore();
