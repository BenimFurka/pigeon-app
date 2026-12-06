export const LANGUAGE_PACK_VERSION = 1;
export const MAX_LANGUAGE_PACK_BYTES = 256 * 1024;

export const HOUR_CYCLES = ['auto', 'h12', 'h24'] as const;
export type HourCyclePreference = (typeof HOUR_CYCLES)[number];

export const LANGUAGE_DIRECTIONS = ['ltr', 'rtl'] as const;
export type LanguageDirection = (typeof LANGUAGE_DIRECTIONS)[number];

export type LanguagePackMeta = {
	formatVersion: number;
	code: string;
	name: string;
	englishName?: string;
	author?: string;
	version?: string;
	direction: LanguageDirection;
	hourCycle: HourCyclePreference;
};

export type LanguageMessages = { [key: string]: string | LanguageMessages };

export type LanguagePack = {
	meta: LanguagePackMeta;
	messages: LanguageMessages;
};

export type LanguageMessage = {
	key: string;
	values?: Record<string, string | number>;
	message: string;
};

export type LanguageCoverage = {
	translated: number;
	total: number;
	percent: number;
	extra: number;
	placeholderMismatches: number;
};

export type LanguageParseResult =
	| { ok: true; pack: LanguagePack; warnings: LanguageMessage[] }
	| { ok: false; error: LanguageMessage };

export type ParseLanguageOptions = {
	code?: string;
	name?: string;
};

const langMsg = (
	key: string,
	message: string,
	values?: Record<string, string | number>
): LanguageMessage => (values ? { key, message, values } : { key, message });

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown, maxLength: number): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, maxLength) : undefined;
}

export function normalizeLanguageCode(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.replace(/_/g, '-')
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 20);
}

export function shortHash(value: string): string {
	let hash = 5381;
	for (let i = 0; i < value.length; i++) {
		hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
	}
	return hash.toString(36);
}

export function codeFromName(name: string): string {
	const slug = normalizeLanguageCode(name);
	if (slug) return slug;
	return `custom-${shortHash(name.trim().toLowerCase())}`;
}

function sanitizeMessages(
	value: unknown,
	counter: { dropped: number }
): string | LanguageMessages | undefined {
	if (typeof value === 'string') return value;
	if (isRecord(value)) {
		const result: LanguageMessages = {};
		for (const [key, child] of Object.entries(value)) {
			const cleaned = sanitizeMessages(child, counter);
			if (cleaned !== undefined) result[key] = cleaned;
		}
		return Object.keys(result).length ? result : undefined;
	}
	counter.dropped++;
	return undefined;
}

export function parseLanguagePack(
	input: string,
	options: ParseLanguageOptions = {}
): LanguageParseResult {
	if (typeof input !== 'string') {
		return { ok: false, error: langMsg('language.invalid_json', 'File is not valid JSON') };
	}
	if (input.length > MAX_LANGUAGE_PACK_BYTES) {
		return {
			ok: false,
			error: langMsg('language.too_large', 'File is too large for a language pack', {
				max: Math.round(MAX_LANGUAGE_PACK_BYTES / 1024)
			})
		};
	}

	let raw: unknown;
	try {
		raw = JSON.parse(input);
	} catch {
		return { ok: false, error: langMsg('language.invalid_json', 'File is not valid JSON') };
	}
	if (!isRecord(raw)) {
		return { ok: false, error: langMsg('language.not_object', 'Language pack must be a JSON object') };
	}

	const warnings: LanguageMessage[] = [];
	const metaRaw = isRecord(raw._meta) ? raw._meta : null;
	if (raw._meta !== undefined && !metaRaw) {
		warnings.push(langMsg('language.meta_not_object', 'Field "_meta" must be an object - ignored'));
	}

	const formatVersion =
		typeof metaRaw?.formatVersion === 'number' ? metaRaw.formatVersion : LANGUAGE_PACK_VERSION;
	if (formatVersion > LANGUAGE_PACK_VERSION) {
		warnings.push(
			langMsg(
				'language.newer_version',
				'File was written by a newer app version ({version}); unknown fields will be ignored',
				{ version: formatVersion }
			)
		);
	}

	const name =
		readString(metaRaw?.name, 64) ??
		readString(options.name, 64) ??
		readString(metaRaw?.code, 32) ??
		readString(metaRaw?.language, 32) ??
		readString(options.code, 32);
	if (!name) {
		return {
			ok: false,
			error: langMsg('language.no_name', 'Language pack has no name: set "_meta.name" in the file')
		};
	}

	const code =
		normalizeLanguageCode(
			readString(metaRaw?.code, 32) ??
				readString(metaRaw?.language, 32) ??
				readString(options.code, 32) ??
				name
		) || codeFromName(name);

	const direction: LanguageDirection = metaRaw?.direction === 'rtl' ? 'rtl' : 'ltr';
	const hourCycle: HourCyclePreference = (HOUR_CYCLES as readonly unknown[]).includes(
		metaRaw?.hourCycle
	)
		? (metaRaw?.hourCycle as HourCyclePreference)
		: 'auto';

	const meta: LanguagePackMeta = {
		formatVersion: LANGUAGE_PACK_VERSION,
		code,
		name,
		direction,
		hourCycle
	};
	const englishName = readString(metaRaw?.englishName, 64);
	if (englishName) meta.englishName = englishName;
	const author = readString(metaRaw?.author, 64);
	if (author) meta.author = author;
	const version = readString(metaRaw?.version, 32);
	if (version) meta.version = version;

	const counter = { dropped: 0 };
	const messages: LanguageMessages = {};
	for (const [key, value] of Object.entries(raw)) {
		if (key === '_meta') continue;
		const cleaned = sanitizeMessages(value, counter);
		if (cleaned !== undefined) messages[key] = cleaned;
	}

	if (counter.dropped) {
		warnings.push(
			langMsg(
				'language.dropped_values',
				'{count, plural, one {# value was} other {# values were}} discarded: messages must be strings',
				{ count: counter.dropped }
			)
		);
	}

	if (!Object.keys(messages).length) {
		return {
			ok: false,
			error: langMsg('language.no_messages', 'The file contains no translation messages')
		};
	}

	return { ok: true, pack: { meta, messages }, warnings };
}

function flattenMessages(
	value: LanguageMessages,
	prefix = '',
	out = new Map<string, string>()
): Map<string, string> {
	for (const [key, child] of Object.entries(value)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof child === 'string') {
			out.set(path, child);
		} else if (isRecord(child)) {
			flattenMessages(child, path, out);
		}
	}
	return out;
}

export function extractPlaceholders(value: string): Set<string> {
	const names = new Set<string>();
	let i = 0;
	while (i < value.length) {
		if (value[i] !== '{') {
			i++;
			continue;
		}
		let depth = 0;
		let j = i;
		for (; j < value.length; j++) {
			if (value[j] === '{') depth++;
			else if (value[j] === '}') {
				depth--;
				if (depth === 0) break;
			}
		}
		if (depth !== 0) break;
		const inner = value.slice(i + 1, j).trim();
		const nameMatch = inner.match(/^([A-Za-z_]\w*)\s*(?:,|$)/);
		if (nameMatch) names.add(nameMatch[1]);
		i = j + 1;
	}
	return names;
}

export function computeLanguageCoverage(
	messages: LanguageMessages,
	reference: LanguageMessages
): LanguageCoverage {
	const packKeys = flattenMessages(messages);
	const refKeys = flattenMessages(reference);

	let translated = 0;
	let placeholderMismatches = 0;
	for (const [key, refValue] of refKeys) {
		const value = packKeys.get(key);
		if (typeof value !== 'string' || !value.trim()) continue;
		translated++;
		const expected = extractPlaceholders(refValue);
		const actual = extractPlaceholders(value);
		const same =
			expected.size === actual.size && [...expected].every((name) => actual.has(name));
		if (!same) placeholderMismatches++;
	}

	const extra = [...packKeys.keys()].filter((key) => !refKeys.has(key)).length;
	const total = refKeys.size;

	return {
		translated,
		total,
		percent: total ? Math.round((translated / total) * 100) : 0,
		extra,
		placeholderMismatches
	};
}

export function serializeLanguagePack(pack: LanguagePack): string {
	const meta: Record<string, unknown> = {
		formatVersion: LANGUAGE_PACK_VERSION,
		code: pack.meta.code,
		name: pack.meta.name
	};
	if (pack.meta.englishName) meta.englishName = pack.meta.englishName;
	if (pack.meta.author) meta.author = pack.meta.author;
	if (pack.meta.version) meta.version = pack.meta.version;
	meta.direction = pack.meta.direction;
	meta.hourCycle = pack.meta.hourCycle;

	return JSON.stringify({ _meta: meta, ...pack.messages }, null, 2);
}

export function languageFileName(meta: LanguagePackMeta): string {
	const base = (meta.code || meta.name)
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9а-яё]+/gi, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40);
	return `${base || 'language'}.pigeon-language.json`;
}
