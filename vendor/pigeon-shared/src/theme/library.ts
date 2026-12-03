import { writable, derived, get } from 'svelte/store';
import { parseThemeFile, THEME_FILE_VERSION, type ThemeFile } from './schema';

const STORAGE_KEY = 'pigeon_theme_library';

export const MAX_THEMES = 50;

export type SavedTheme = {
	id: string;
	name: string;
	savedAt: number;
	theme: ThemeFile;
};

type Library = SavedTheme[];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseLibrary(raw: string | null): Library {
	if (!raw) return [];

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		console.warn('[themes] библиотека повреждена');
		return [];
	}
	if (!Array.isArray(parsed)) return [];

	const result: Library = [];
	for (const entry of parsed) {
		if (!isRecord(entry) || !isRecord(entry.theme)) continue;
		const checked = parseThemeFile(JSON.stringify(entry.theme));
		if (!checked.ok) continue;
		result.push({
			id: typeof entry.id === 'string' ? entry.id : `${checked.theme.name ?? 'theme'}-${result.length}`,
			name:
				typeof entry.name === 'string' && entry.name.trim()
					? entry.name.trim().slice(0, 64)
					: checked.theme.name ?? '',
			savedAt: typeof entry.savedAt === 'number' ? entry.savedAt : 0,
			theme: checked.theme
		});
		if (result.length >= MAX_THEMES) break;
	}
	return result;
}

function load(): Library {
	if (typeof window === 'undefined') return [];
	return parseLibrary(window.localStorage.getItem(STORAGE_KEY));
}

function persist(entries: Library) {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
	} catch (error) {
		console.warn('[themes] не удалось сохранить библиотеку', error);
	}
}

function makeId(name: string): string {
	const base = name.trim().toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').slice(0, 32) || 'theme';
	return `${base}-${Date.now().toString(36)}`;
}

function createLibraryStore() {
	const initial = load();
	const { subscribe, set } = writable<Library>(initial);
	let current = initial;

	function commit(next: Library) {
		current = next;
		set(current);
		persist(current);
	}

	return {
		subscribe,
		add(theme: ThemeFile, name?: string): boolean {
			const label = (name ?? theme.name ?? '').trim().slice(0, 64);
			if (!label) return false;
			if (current.length >= MAX_THEMES) return false;
			commit([{ id: makeId(label), name: label, savedAt: Date.now(), theme }, ...current]);
			return true;
		},
		remove(id: string) {
			commit(current.filter((entry) => entry.id !== id));
		},
		clear() {
			commit([]);
		},
		size(): number {
			if (typeof window === 'undefined') return 0;
			return window.localStorage.getItem(STORAGE_KEY)?.length ?? 0;
		},
		count(): number {
			return current.length;
		}
	};
}

export const themeLibrary = createLibraryStore();

export const themeLibraryInfo = derived(themeLibrary, (entries) => ({
	count: entries.length,
	full: entries.length >= MAX_THEMES
}));

export function librarySnapshot(): Library {
	return get(themeLibrary);
}

export { THEME_FILE_VERSION };