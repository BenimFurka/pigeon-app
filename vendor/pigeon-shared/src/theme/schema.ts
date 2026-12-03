import type { Oklch } from '../utils/color';
import { CHROMA_RANGE, LIGHTNESS_RANGE } from '../stores/accent';
import type { OtherBubbleStyle, OwnBubbleStyle } from '../stores/bubbles';

export const THEME_FILE_VERSION = 1;

const COLOR_PREFIXES = [
	'--color-',
	'--code-',
	'--overlay-',
	'--scrollbar-',
	'--on-media-',
	'--scrim',
	'--shadow-',
	'--surface-glass',
	'--hue-',
	'--bg-',
	'--elev-',
	'--accent-',
	'--bubble-'
] as const;

export const PALETTE_TOKENS = [
	'--elev-delta',
	'--elev-c',
	'--color-border',
	'--color-text',
	'--color-text-muted',
	'--color-danger',
	'--color-danger-soft',
	'--color-success',
	'--color-success-soft',
	'--color-online',
	'--color-warning',
	'--color-warning-soft',
	'--surface-glass',
	'--hover-filter',
	'--overlay-subtle',
	'--overlay-muted',
	'--overlay-strong',
	'--overlay-hover',
	'--overlay-active',
	'--overlay-border',
	'--scrollbar-thumb',
	'--scrollbar-thumb-hover',
	'--scrollbar-thumb-active',
	'--on-media-text',
	'--on-media-text-muted',
	'--on-media-subtle',
	'--on-media-overlay',
	'--on-media-overlay-hover',
	'--on-media-border',
	'--scrim-light',
	'--scrim',
	'--scrim-strong',
	'--shadow-color',
	'--shadow-color-strong',
	'--shadow-surface',
	// Подсветка кода.
	'--code-bg',
	'--code-fg',
	'--code-comment',
	'--code-keyword',
	'--code-string',
	'--code-number',
	'--code-function',
	'--code-attr',
	'--code-meta',
	'--code-diff-del-bg',
	'--code-diff-add-bg'
] as const;

export type PaletteToken = (typeof PALETTE_TOKENS)[number];

export const NON_FILE_TOKENS = [
	'--hue-accent',
	'--hue-bg',
	'--accent-l',
	'--accent-c',
	'--accent-l-hover',
	'--bg-l',
	'--bg-c',
	'--color-bg',
	'--color-bg-elevated',
	'--color-accent',
	'--color-accent-soft',
	'--color-accent-hover',
	'--color-on-accent',
	'--color-button-text',
	'--color-button-text-muted',
	'--bubble-own-bg',
	'--bubble-own-fg',
	'--bubble-other-bg',
	'--bubble-other-fg'
] as const;

export const EXPORTED_TOKENS = PALETTE_TOKENS;

export function isPaletteToken(name: string): name is PaletteToken {
	return (PALETTE_TOKENS as readonly string[]).includes(name);
}

export const DRIVER_TOKENS = ['--hue-accent', '--hue-bg', '--accent-l', '--accent-c', '--bg-l', '--bg-c'] as const;

export const STORE_MANAGED_TOKENS = [
	...DRIVER_TOKENS,
	'--color-on-accent'
] as const;

export const RESETTABLE_TOKENS: readonly string[] = [
	...PALETTE_TOKENS,
	...NON_FILE_TOKENS.filter((token) => !(STORE_MANAGED_TOKENS as readonly string[]).includes(token))
];

export type ThemeFile = {
	name?: string;
	version: number;
	accent?: Partial<Oklch>;
	bg?: Partial<Oklch>;
	bgLinked?: boolean;
	bubbles?: { own?: OwnBubbleStyle; other?: OtherBubbleStyle };
	tokens?: Partial<Record<PaletteToken, string>>;
};

export type ThemeMessage = {
	key: string;
	values?: Record<string, string | number>;
	message: string;
};

const themeMsg = (
	key: string,
	message: string,
	values?: Record<string, string | number>
): ThemeMessage => (values ? { key, message, values } : { key, message });

export type ParseResult =
	| { ok: true; theme: ThemeFile; warnings: ThemeMessage[] }
	| { ok: false; error: ThemeMessage };

const OWN_STYLES: readonly string[] = ['accent', 'neutral'];
const OTHER_STYLES: readonly string[] = ['neutral', 'accent'];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberIn(value: unknown, min: number, max: number): number | undefined {
	if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
	return Math.min(max, Math.max(min, value));
}

function oneOf<T extends string>(value: unknown, allowed: readonly string[]): T | undefined {
	if (typeof value !== 'string') return undefined;
	return (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

export type FlatPaletteFile = {
	version?: number;
	name?: string;
	[key: `--${string}`]: string | number | undefined;
};

const THEME_FILE_ONLY_KEYS = ['accent', 'bg', 'bgLinked', 'bubbles', 'tokens'];

export function looksLikeFlatPalette(raw: unknown): raw is FlatPaletteFile {
	if (!isRecord(raw)) return false;
	if (THEME_FILE_ONLY_KEYS.some((key) => key in raw)) return false;
	const customProperties = Object.keys(raw).filter((key) => key.startsWith('--'));
	return customProperties.length >= 2;
}

export function parseFlatPalette(input: string): ParseResult {
	let raw: unknown;
	try {
		raw = JSON.parse(input);
	} catch {
		return { ok: false, error: themeMsg('theme.invalid_json', 'File is not valid JSON') };
	}

	if (!looksLikeFlatPalette(raw)) {
		return { ok: false, error: themeMsg('theme.not_palette', 'File does not look like a palette: expected CSS variables like --color-bg') };
	}

	const warnings: ThemeMessage[] = [];
	const tokens: Record<string, string> = {};

	for (const [name, value] of Object.entries(raw)) {
		if (!name.startsWith('--')) continue;
		if (typeof value !== 'string' || value.length > 120 || /[;{}]/.test(value)) {
			warnings.push(themeMsg('theme.unsafe_value', 'Value was discarded: not a safe CSS string', { name }));
			continue;
		}
		tokens[name] = value.trim();
	}

	if (!Object.keys(tokens).length) {
		return { ok: false, error: themeMsg('theme.no_variables', 'The file contains no usable CSS variables') };
	}

	const pinned = Object.keys(tokens).filter((name) =>
		(NON_FILE_TOKENS as readonly string[]).includes(name)
	);
	if (pinned.length) {
		warnings.push(
			themeMsg('theme.pinned_computed', 'The file sets computed colors directly: sliders will stop changing them until the colors are removed', {
				tokens: pinned.slice(0, 3).join(', ')
			})
		);
	}

	const unknown = Object.keys(tokens).filter((name) => !isKnownToken(name));
	if (unknown.length) {
		warnings.push(themeMsg('theme.unknown_variables', 'Variables are not part of Pigeon styling — applied, but they may not change anything', { count: unknown.length }));
	}

	const theme: ThemeFile = { version: THEME_FILE_VERSION, tokens: tokens as ThemeFile['tokens'] };
	if (typeof raw.name === 'string' && raw.name.trim()) theme.name = raw.name.trim().slice(0, 64);
	return { ok: true, theme, warnings };
}

function isKnownToken(name: string): boolean {
	return isPaletteToken(name) || (NON_FILE_TOKENS as readonly string[]).includes(name);
}

export function parseThemeFile(input: string): ParseResult {
	let raw: unknown;
	try {
		raw = JSON.parse(input);
	} catch {
		return { ok: false, error: themeMsg('theme.invalid_json', 'File is not valid JSON') };
	}

	if (!isRecord(raw)) return { ok: false, error: themeMsg('theme.not_object', 'Theme file must be a JSON object') };

	if (looksLikeFlatPalette(raw)) return parseFlatPalette(input);

	const warnings: ThemeMessage[] = [];
	const theme: ThemeFile = { version: THEME_FILE_VERSION };

	const recognized = THEME_FILE_ONLY_KEYS.some((key) => key in raw);
	if (!recognized) {
		return {
			ok: false,
			error: themeMsg(
				'theme.no_theme_fields',
				'The file has no theme fields. Expected fields (accent, bg, tokens) or CSS variables like --color-bg'
			)
		};
	}

	if (typeof raw.colorModel === 'string' && raw.colorModel !== 'oklch') {
		warnings.push(themeMsg('theme.legacy_color_model', 'File was written in the old color model (HSL) — colors will be converted'));
	}

	if (typeof raw.version === 'number') {
		if (raw.version > THEME_FILE_VERSION) {
			warnings.push(
				themeMsg('theme.newer_version', 'File was written by a newer app version; unknown fields will be ignored', { version: raw.version as number })
			);
		}
		theme.version = raw.version;
	} else {
		warnings.push(themeMsg('theme.no_version', 'File has no version field — it will be treated as the current one'));
	}

	if (typeof raw.name === 'string' && raw.name.trim() !== '') {
		theme.name = raw.name.trim().slice(0, 64);
	}

	if (raw.mode !== undefined) {
		warnings.push(themeMsg('theme.mode_ignored', 'The "mode" field is no longer used — the appearance variant is chosen separately'));
	}

	const readOklch = (value: unknown, label: string): Partial<Oklch> | undefined => {
		if (value === undefined) return undefined;
		if (!isRecord(value)) {
			warnings.push(themeMsg('theme.field_not_object', 'Field must be an object — skipped', { field: label }));
			return undefined;
		}
		const l = numberIn(value.l, LIGHTNESS_RANGE.min, LIGHTNESS_RANGE.max);
		const c = numberIn(value.c, CHROMA_RANGE.min, CHROMA_RANGE.max);
		const h = numberIn(value.h, 0, 360);
		if (l === undefined && c === undefined && h === undefined) {
			warnings.push(themeMsg('theme.field_no_numbers', 'Field contains no numbers — skipped', { field: label }));
			return undefined;
		}
		const result: Partial<Oklch> = {};
		if (l !== undefined) result.l = l;
		if (c !== undefined) result.c = c;
		if (h !== undefined) result.h = h;
		return result;
	};

	const accent = readOklch(raw.accent, 'accent');
	if (accent) theme.accent = accent;
	const bg = readOklch(raw.bg, 'bg');
	if (bg) theme.bg = bg;

	if (typeof raw.bgLinked === 'boolean') theme.bgLinked = raw.bgLinked;

	if (raw.bubbles !== undefined) {
		if (isRecord(raw.bubbles)) {
			const own = oneOf<OwnBubbleStyle>(raw.bubbles.own, OWN_STYLES);
			const other = oneOf<OtherBubbleStyle>(raw.bubbles.other, OTHER_STYLES);
			if (own || other) theme.bubbles = { ...(own && { own }), ...(other && { other }) };
			else warnings.push(themeMsg('theme.bubbles_unknown', 'Field "bubbles" has no known values — skipped'));
		} else {
			warnings.push(themeMsg('theme.field_not_object', 'Field must be an object — skipped', { field: 'bubbles' }));
		}
	}

	if (raw.tokens !== undefined) {
		if (isRecord(raw.tokens)) {
			const tokens: Partial<Record<PaletteToken, string>> = {};
			let rejected = 0;
			for (const [name, value] of Object.entries(raw.tokens)) {
				if (!isPaletteToken(name)) {
					rejected++;
					continue;
				}
				if (typeof value !== 'string' || value.length > 120 || /[;{}]/.test(value)) {
					rejected++;
					continue;
				}
				tokens[name] = value.trim();
			}
			if (Object.keys(tokens).length) theme.tokens = tokens;
			if (rejected) warnings.push(themeMsg('theme.tokens_rejected', 'Fields in "tokens" discarded as unknown or invalid', { count: rejected }));
		} else {
			warnings.push(themeMsg('theme.field_not_object', 'Field must be an object — skipped', { field: 'tokens' }));
		}
	}

	return { ok: true, theme, warnings };
}

export function serializeTheme(theme: ThemeFile): string {
	const ordered: ThemeFile = { version: THEME_FILE_VERSION };
	if (theme.name) ordered.name = theme.name;
	if (theme.accent) ordered.accent = theme.accent;
	if (theme.bg) ordered.bg = theme.bg;
	if (theme.bgLinked !== undefined) ordered.bgLinked = theme.bgLinked;
	if (theme.bubbles) ordered.bubbles = theme.bubbles;
	if (theme.tokens && Object.keys(theme.tokens).length) ordered.tokens = theme.tokens;
	return JSON.stringify(ordered, null, 2);
}

export function serializeFlatPalette(tokens: Record<string, string>, name?: string): string {
	const flat: Record<string, string> = {};
	if (name) flat.name = name;
	for (const key of Object.keys(tokens).sort()) {
		flat[key] = tokens[key];
	}
	return JSON.stringify(flat, null, 2);
}

export function paletteFileName(name?: string): string {
	const base = (name ?? 'pigeon-palette')
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9а-яё]+/gi, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40);
	return `${base || 'pigeon-palette'}.palette.json`;
}

export function themeFileName(name?: string): string {
	const base = (name ?? 'pigeon-theme')
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9а-яё]+/gi, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40);
	return `${base || 'pigeon-theme'}.pigeon-theme.json`;
}
