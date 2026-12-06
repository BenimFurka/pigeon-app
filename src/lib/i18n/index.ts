import { derived, get, writable } from 'svelte/store';
import { addMessages, getLocaleFromNavigator, init, locale } from 'svelte-i18n';
import config, { saveConfigToStorage } from '$lib/config';
import { languageLibrary, MAX_LANGUAGES, type SavedLanguage } from './library';
import {
	computeLanguageCoverage,
	normalizeLanguageCode,
	parseLanguagePack,
	type HourCyclePreference,
	type LanguageCoverage,
	type LanguageDirection,
	type LanguageMessage,
	type LanguageMessages,
	type LanguagePack,
	type ParseLanguageOptions
} from './schema';
import { baseLocale, intlLocaleId } from './intl';

export const FALLBACK_LOCALE = 'en';

export type LocaleSource = 'bundled' | 'custom';

export type LocaleEntry = {
	code: string;
	localeId: string;
	source: LocaleSource;
	name: string;
	englishName?: string;
	author?: string;
	version?: string;
	direction: LanguageDirection;
	hourCycle: HourCyclePreference;
};

export type LanguageImportResult =
	| {
			ok: true;
			status: 'added' | 'updated';
			pack: LanguagePack;
			coverage: LanguageCoverage;
			warnings: LanguageMessage[];
	  }
	| { ok: false; error: LanguageMessage };

type BundledModule = { default: unknown };

const bundledModules = import.meta.glob<BundledModule>('./translations/*.json', {
	eager: true
});
const bundledPacks = new Map<string, LanguagePack>();

for (const path of Object.keys(bundledModules).sort()) {
	const file = path.replace(/^\.\/translations\//, '').replace(/\.json$/, '');
	const parsed = parseLanguagePack(JSON.stringify(bundledModules[path].default), {
		code: file,
		name: file
	});
	if (!parsed.ok) {
		console.warn(`[i18n] ${file}.json: ${parsed.error.message}`);
		continue;
	}
	if (bundledPacks.has(parsed.pack.meta.code)) {
		console.warn(`[i18n] ${file}.json: code "${parsed.pack.meta.code}" is already declared by another file`);
		continue;
	}
	bundledPacks.set(parsed.pack.meta.code, parsed.pack);
}

const BUNDLED_CODES = [...bundledPacks.keys()].sort();
const registeredCustomIds = new Set<string>();

let initialized = false;
let librarySynced = false;
let currentCode = FALLBACK_LOCALE;
let refreshTick = 0;

export const availableLocales = writable<LocaleEntry[]>([]);

export const activeLocaleCode = derived(
	[locale, availableLocales],
	([$locale, $entries]) => {
		const plain = ($locale ?? '').replace(/-x-r[01]$/, '');
		return $entries.find((entry) => entry.localeId === plain)?.code ?? baseLocale($locale);
	}
);

function rebuildRegistry(): void {
	const customs: LocaleEntry[] = get(languageLibrary).map((saved) => ({
		code: saved.pack.meta.code,
		localeId: customLocaleId(saved),
		source: 'custom',
		name: saved.pack.meta.name,
		englishName: saved.pack.meta.englishName,
		author: saved.pack.meta.author,
		version: saved.pack.meta.version,
		direction: saved.pack.meta.direction,
		hourCycle: saved.pack.meta.hourCycle
	}));
	const shadowed = new Set(customs.map((entry) => entry.code));
	const bundled: LocaleEntry[] = BUNDLED_CODES.filter((code) => !shadowed.has(code)).map((code) => {
		const meta = bundledPacks.get(code)!.meta;
		return {
			code,
			localeId: intlLocaleId(code),
			source: 'bundled',
			name: meta.name,
			englishName: meta.englishName,
			direction: meta.direction,
			hourCycle: meta.hourCycle
		};
	});
	availableLocales.set([...customs, ...bundled]);
}

function customLocaleId(saved: SavedLanguage): string {
	return `${intlLocaleId(saved.pack.meta.code)}-x-p${saved.savedAt.toString(36).slice(-6)}`;
}

function registerCustom(saved: SavedLanguage): void {
	const id = customLocaleId(saved);
	if (registeredCustomIds.has(id)) return;
	addMessages(id, saved.pack.messages);
	registeredCustomIds.add(id);
}

function knownCodes(): string[] {
	return [...get(languageLibrary).map((entry) => entry.pack.meta.code), ...BUNDLED_CODES];
}

function matchCode(raw?: string | null): string | null {
	if (!raw) return null;
	const lowered = normalizeLanguageCode(raw);
	if (!lowered) return null;
	const codes = knownCodes();
	const exact = codes.find((code) => lowered === code);
	if (exact) return exact;
	return codes.find((code) => lowered.startsWith(`${code}-`)) ?? null;
}

export function resolveLocaleId(code?: string | null): string {
	const matched = matchCode(code);
	if (!matched) return FALLBACK_LOCALE;
	const custom = get(languageLibrary).find((entry) => entry.pack.meta.code === matched);
	return custom ? customLocaleId(custom) : intlLocaleId(matched);
}

function applyDocumentLanguage(code: string): void {
	if (typeof document === 'undefined') return;
	document.documentElement.lang = intlLocaleId(code);
	document.documentElement.dataset.locale = code;
}

function updateConfigLanguage(code: string): void {
	if (get(config).app.defaultLanguage === code) return;
	config.update((current) => ({ ...current, app: { ...current.app, defaultLanguage: code } }));
	saveConfigToStorage();
}

function syncLibrarySubscription(): void {
	if (librarySynced) return;
	librarySynced = true;
	languageLibrary.subscribe((entries) => {
		for (const saved of entries) registerCustom(saved);
		rebuildRegistry();

		const target = resolveLocaleId(currentCode);
		if (get(locale) !== target) locale.set(target);

		if (!matchCode(currentCode)) {
			currentCode = FALLBACK_LOCALE;
			applyDocumentLanguage(FALLBACK_LOCALE);
			updateConfigLanguage(FALLBACK_LOCALE);
		}
	});
}

export function changeLocale(next: string): void {
	const matched = matchCode(next) ?? FALLBACK_LOCALE;
	currentCode = matched;
	const target = resolveLocaleId(matched);
	if (get(locale) !== target) locale.set(target);
	applyDocumentLanguage(matched);
}

export function refreshIntl(): void {
	const current = get(locale);
	if (!current) return;
	refreshTick = 1 - refreshTick;
	const plain = current.replace(/-x-r[01]$/, '');
	locale.set(`${plain}-x-r${refreshTick}`);
	applyDocumentLanguage(currentCode);
}

export function setupI18n(initialLocale?: string | null): void {
	if (initialized) {
		if (initialLocale) changeLocale(initialLocale);
		return;
	}

	for (const [code, pack] of bundledPacks) addMessages(intlLocaleId(code), pack.messages);
	for (const saved of get(languageLibrary)) registerCustom(saved);

	const navigatorLocale = typeof navigator !== 'undefined' ? getLocaleFromNavigator() : null;
	const code = matchCode(initialLocale) ?? matchCode(navigatorLocale) ?? FALLBACK_LOCALE;

	init({
		fallbackLocale: FALLBACK_LOCALE,
		initialLocale: resolveLocaleId(code)
	});

	currentCode = code;
	applyDocumentLanguage(code);
	initialized = true;
	rebuildRegistry();
	syncLibrarySubscription();
}

export function getLocaleMeta(code: string): LocaleEntry | null {
	return get(availableLocales).find((entry) => entry.code === code) ?? null;
}

export async function getBundledMessages(code: string): Promise<LanguageMessages> {
	return bundledPacks.get(code)?.messages ?? {};
}

export async function importLanguagePack(
	text: string,
	options: ParseLanguageOptions = {}
): Promise<LanguageImportResult> {
	const parsed = parseLanguagePack(text, options);
	if (!parsed.ok) return { ok: false, error: parsed.error };

	const reference = await getBundledMessages(FALLBACK_LOCALE);
	const coverage = computeLanguageCoverage(parsed.pack.messages, reference);
	const warnings = [...parsed.warnings];
	if (coverage.placeholderMismatches) {
		warnings.push({
			key: 'language.placeholder_mismatch',
			message: 'Some messages have different placeholders than the reference language',
			values: { count: coverage.placeholderMismatches }
		});
	}

	const status = languageLibrary.has(parsed.pack.meta.code) ? 'updated' : 'added';
	const saved = languageLibrary.save(parsed.pack);
	if (saved === 'full') {
		return {
			ok: false,
			error: {
				key: 'language.library_full',
				message: 'Language library is full',
				values: { max: MAX_LANGUAGES }
			}
		};
	}

	return { ok: true, status, pack: parsed.pack, coverage, warnings };
}

export function removeLanguagePack(code: string): void {
	languageLibrary.remove(code);
}

export { format, locale } from 'svelte-i18n';
