import {
	EXPORTED_TOKENS,
	NON_FILE_TOKENS,
	PALETTE_TOKENS,
	RESETTABLE_TOKENS,
	THEME_FILE_VERSION,
	parseThemeFile,
	serializeFlatPalette,
	paletteFileName,
	serializeTheme,
	themeFileName,
	type PaletteToken,
	type ThemeFile,
	type ThemeMessage
} from './schema';

const ALL_COLOR_TOKENS: readonly string[] = [...PALETTE_TOKENS, ...NON_FILE_TOKENS];
import { accent, DEFAULT_ACCENT, DEFAULT_BG } from '../stores/accent';
import { bubbles } from '../stores/bubbles';
import { get } from 'svelte/store';
import { fitToGamut, formatOklch, hslToOklch, oklchToRgb, rgbToOklch, type Oklch } from '../utils/color';

export type CurrentTheme = ThemeFile & { tokens: Partial<Record<PaletteToken, string>> };
export function getCurrentTheme(): CurrentTheme {
	const state = get(accent);
	return {
		version: THEME_FILE_VERSION,
		accent: { l: state.accent.l, c: state.accent.c, h: state.accent.h },
		bg: { l: state.bg.l, c: state.bg.c, h: state.bg.h },
		bgLinked: state.linked,
		bubbles: { ...get(bubbles) },
		tokens: readOverriddenTokens()
	};
}

function readOverriddenTokens(): Partial<Record<PaletteToken, string>> {
	if (typeof window === 'undefined') return {};
	const root = document.documentElement;
	const styles = getComputedStyle(root);
	const result: Partial<Record<PaletteToken, string>> = {};

	for (const token of EXPORTED_TOKENS) {
		const current = styles.getPropertyValue(token).trim();
		if (!current) continue;
		result[token] = current;
	}
	return result;
}

export function exportTheme(name?: string): string {
	const theme = getCurrentTheme();
	if (name?.trim()) theme.name = name.trim();
	return serializeTheme(theme);
}

export type ApplyResult = { applied: boolean; warnings: ThemeMessage[] };

export function resetTokens(): void {
	if (typeof document === 'undefined') return;
	const style = document.documentElement.style;
	for (const token of RESETTABLE_TOKENS) style.removeProperty(token);
}

export function hasTokenOverrides(): boolean {
	if (typeof document === 'undefined') return false;
	const style = document.documentElement.style;
	return RESETTABLE_TOKENS.some((token) => style.getPropertyValue(token) !== '');
}

export function applyThemeFile(file: ThemeFile): ApplyResult {
	const warnings: ThemeMessage[] = [];

	const hadOverrides = hasTokenOverrides();
	resetTokens();

	if (file.accent || file.bg || file.bgLinked !== undefined) {
		const state = get(accent);
		const linked = file.bgLinked ?? state.linked;
		accent.setTheme({
			accent: { ...state.accent, ...file.accent },
			bg: { ...state.bg, ...file.bg },
			linked
		});
	}

	if (file.bubbles) {
		const current = get(bubbles);
		bubbles.setAll({
			own: file.bubbles.own ?? current.own,
			other: file.bubbles.other ?? current.other
		});
	}

	if (file.tokens) {
		const style = document.documentElement.style;
		for (const [token, value] of Object.entries(file.tokens)) {
			if (typeof value === 'string') style.setProperty(token, value);
		}
	}

	if (hadOverrides && !file.tokens) {
		warnings.push({ key: 'theme.overrides_reset', message: 'Previously pinned palette colors were reset' });
	}
	if (!file.tokens || !Object.keys(file.tokens).length) {
		warnings.push({ key: 'theme.no_tokens', message: 'No palette tokens set — theme values are used' });
	}

	return { applied: true, warnings };
}

export function importTheme(text: string): ApplyResult & { error?: ThemeMessage } {
	const parsed = parseThemeFile(text);
	if (parsed.ok === false) return { applied: false, warnings: [], error: parsed.error };

	const result = applyThemeFile(parsed.theme);
	const warnings = [...parsed.warnings, ...result.warnings];
	return { ...result, warnings };
}

export function exportPalette(name?: string): string {
	if (typeof window === 'undefined') return '{}';
	const root = document.documentElement;
	const styles = getComputedStyle(root);
	const tokens: Record<string, string> = {};

	for (const token of ALL_COLOR_TOKENS) {
		const value = styles.getPropertyValue(token).trim();
		if (value) tokens[token] = value;
	}
	return serializeFlatPalette(tokens, name);
}

export function suggestThemeName(state = get(accent)): string {
	const { l, c, h } = fitToGamut(state.accent);
	const tone = l < 0.25 ? 'тёмный' : l > 0.75 ? 'светлый' : 'средний';
	if (c < 0.02) return `${tone} монохромный`;
	return `${tone} акцент ${Math.round(h)}°`;
}

export {
	formatOklch,
	oklchToRgb,
	rgbToOklch,
	hslToOklch,
	DEFAULT_ACCENT,
	DEFAULT_BG,
	themeFileName,
	paletteFileName,
	serializeFlatPalette
};
export type { Oklch };
