import { writable } from 'svelte/store';

export const MODIFIER_IDS = ['oled', 'dim', 'contrast'] as const;
export type ModifierId = (typeof MODIFIER_IDS)[number];

export type Modifiers = Record<ModifierId, boolean>;

export const MODIFIERS_STORAGE_KEY = 'pigeon_theme_modifiers';
export const MODIFIERS_STORAGE_KEYS = [MODIFIERS_STORAGE_KEY] as const;

const DEFAULTS: Modifiers = { oled: false, dim: false, contrast: false };

function load(): Modifiers {
	if (typeof window === 'undefined') return { ...DEFAULTS };

	let raw: string | null = null;
	try {
		raw = window.localStorage.getItem(MODIFIERS_STORAGE_KEY);
	} catch {
		return { ...DEFAULTS };
	}
	if (!raw) return { ...DEFAULTS };

	const enabled = new Set(raw.split(','));
	return {
		oled: enabled.has('oled'),
		dim: enabled.has('dim'),
		contrast: enabled.has('contrast')
	};
}

function attrName(id: ModifierId): string {
	return `mod${id[0].toUpperCase()}${id.slice(1)}`;
}

function applyModifiers(state: Modifiers) {
	if (typeof document === 'undefined') return;

	const root = document.documentElement;
	for (const id of MODIFIER_IDS) {
		root.dataset[attrName(id)] = state[id] ? 'on' : 'off';
	}
}

function persist(state: Modifiers) {
	if (typeof window === 'undefined') return;
	const enabled = MODIFIER_IDS.filter((id) => state[id]);
	window.localStorage.setItem(MODIFIERS_STORAGE_KEY, enabled.join(','));
}

function createModifiersStore() {
	const initial = load();
	const { subscribe, set } = writable<Modifiers>(initial);
	let current = initial;

	if (typeof window !== 'undefined') {
		applyModifiers(current);
	}

	function commit(next: Modifiers) {
		current = next;
		set(current);
		persist(current);
		applyModifiers(current);
	}

	return {
		subscribe,
		set(id: ModifierId, on: boolean) {
			if (current[id] === on) return;
			commit({ ...current, [id]: on });
		},
		toggle(id: ModifierId) {
			commit({ ...current, [id]: !current[id] });
		},
		reset() {
			commit({ ...DEFAULTS });
		}
	};
}

export const modifiers = createModifiersStore();
