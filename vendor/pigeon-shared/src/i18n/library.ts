import { derived, writable } from 'svelte/store';
import { parseLanguagePack, type LanguagePack } from './schema';

const STORAGE_KEY = 'pigeon_language_library';

export const MAX_LANGUAGES = 20;

export type SavedLanguage = {
	code: string;
	savedAt: number;
	pack: LanguagePack;
};

type Library = SavedLanguage[];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseLibrary(raw: string | null): Library {
	if (!raw) return [];

	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		console.warn('[languages] библиотека повреждена');
		return [];
	}
	if (!Array.isArray(parsed)) return [];

	const result: Library = [];
	const seen = new Set<string>();
	for (const entry of parsed) {
		if (!isRecord(entry) || !isRecord(entry.pack)) continue;
		const { meta, messages } = entry.pack;
		if (!isRecord(meta) || !isRecord(messages)) continue;
		const checked = parseLanguagePack(JSON.stringify({ ...messages, _meta: meta }));
		if (!checked.ok) continue;
		const code = checked.pack.meta.code;
		if (seen.has(code)) continue;
		seen.add(code);
		result.push({
			code,
			savedAt: typeof entry.savedAt === 'number' ? entry.savedAt : 0,
			pack: checked.pack
		});
		if (result.length >= MAX_LANGUAGES) break;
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
		console.warn('[languages] не удалось сохранить библиотеку', error);
	}
}

function createLanguageLibrary() {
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
		has(code: string): boolean {
			return current.some((entry) => entry.code === code);
		},
		get(code: string): SavedLanguage | undefined {
			return current.find((entry) => entry.code === code);
		},
		save(pack: LanguagePack): SavedLanguage | 'full' {
			const saved: SavedLanguage = { code: pack.meta.code, savedAt: Date.now(), pack };
			const index = current.findIndex((entry) => entry.code === pack.meta.code);
			if (index >= 0) {
				const next = [...current];
				next[index] = saved;
				commit(next);
				return saved;
			}
			if (current.length >= MAX_LANGUAGES) return 'full';
			commit([saved, ...current]);
			return saved;
		},
		remove(code: string) {
			commit(current.filter((entry) => entry.code !== code));
		},
		clear() {
			commit([]);
		},
		count(): number {
			return current.length;
		}
	};
}

export const languageLibrary = createLanguageLibrary();

export const languageLibraryInfo = derived(languageLibrary, (entries) => ({
	count: entries.length,
	full: entries.length >= MAX_LANGUAGES
}));
