import { writable, get } from 'svelte/store';
import { hslToOklch, parseCssNumber, solveAccent, type Oklch } from '../utils/color';
import { modifiers } from './modifiers';

const HUE_STORAGE_KEY = 'pigeon_accent_hue';
const BG_HUE_STORAGE_KEY = 'pigeon_bg_hue';
const LINKED_STORAGE_KEY = 'pigeon_bg_hue_linked';
const SATURATION_STORAGE_KEY = 'pigeon_accent_saturation';
const LIGHTNESS_STORAGE_KEY = 'pigeon_accent_lightness';
const BG_LIGHTNESS_STORAGE_KEY = 'pigeon_bg_lightness';
const BG_SATURATION_STORAGE_KEY = 'pigeon_bg_saturation';
const MODEL_VERSION_KEY = 'pigeon_color_model';
const COLOR_MODEL_VERSION = 'oklch-1';

export const DEFAULT_ACCENT: Oklch = { l: 0.5046, c: 0.1569, h: 275.43 };
export const DEFAULT_BG: Oklch = { l: 0.1656, c: 0.0086, h: 275.43 };

export const LIGHTNESS_RANGE = { min: 0.05, max: 0.98 };
export const CHROMA_RANGE = { min: 0, max: 0.37 };

export const ACCENT_STORAGE_KEYS = [
	HUE_STORAGE_KEY,
	BG_HUE_STORAGE_KEY,
	LINKED_STORAGE_KEY,
	SATURATION_STORAGE_KEY,
	LIGHTNESS_STORAGE_KEY,
	BG_LIGHTNESS_STORAGE_KEY,
	BG_SATURATION_STORAGE_KEY,
	MODEL_VERSION_KEY
] as const;

export type AccentState = {
	accent: Oklch;
	bg: Oklch;
	linked: boolean;
};

const DEFAULT_STATE: AccentState = {
	accent: DEFAULT_ACCENT,
	bg: DEFAULT_BG,
	linked: true
};

function readRaw(key: string): string | null {
	if (typeof window === 'undefined') return null;
	return window.localStorage.getItem(key);
}

function readNumber(key: string, fallback: number, min: number, max: number): number {
	const raw = readRaw(key);
	if (raw == null) return fallback;
	const n = Number(raw);
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function readFlag(key: string, fallback: boolean): boolean {
	const raw = readRaw(key);
	if (raw == null) return fallback;
	return raw === '1';
}

function migrateFromHsl(): AccentState {
	const hslHue = readNumber(HUE_STORAGE_KEY, 235, 0, 360);
	const hslSaturation = readNumber(SATURATION_STORAGE_KEY, 45, 0, 100);
	const hslLightness = readNumber(LIGHTNESS_STORAGE_KEY, 52, 0, 100);

	const accent = hslToOklch(hslHue, hslSaturation, hslLightness);
	const bg = hslToOklch(readNumber(BG_HUE_STORAGE_KEY, hslHue, 0, 360), 15, 10);

	return { accent, bg, linked: readFlag(LINKED_STORAGE_KEY, true) };
}

function loadState(): AccentState {
	if (typeof window === 'undefined') return DEFAULT_STATE;

	const model = readRaw(MODEL_VERSION_KEY);
	if (model === COLOR_MODEL_VERSION) {
		return {
			accent: {
				l: readNumber(LIGHTNESS_STORAGE_KEY, DEFAULT_ACCENT.l, LIGHTNESS_RANGE.min, LIGHTNESS_RANGE.max),
				c: readNumber(SATURATION_STORAGE_KEY, DEFAULT_ACCENT.c, CHROMA_RANGE.min, CHROMA_RANGE.max),
				h: readNumber(HUE_STORAGE_KEY, DEFAULT_ACCENT.h, 0, 360)
			},
			bg: {
				l: readNumber(BG_LIGHTNESS_STORAGE_KEY, DEFAULT_BG.l, 0, 1),
				c: readNumber(BG_SATURATION_STORAGE_KEY, DEFAULT_BG.c, 0, CHROMA_RANGE.max),
				h: readNumber(BG_HUE_STORAGE_KEY, DEFAULT_ACCENT.h, 0, 360)
			},
			linked: readFlag(LINKED_STORAGE_KEY, true)
		};
	}

	const hasLegacyValues = readRaw(HUE_STORAGE_KEY) != null;
	return hasLegacyValues ? migrateFromHsl() : DEFAULT_STATE;
}

function readAccentTokens(): Oklch {
	const root = document.documentElement;
	const styles = getComputedStyle(root);

	return {
		l: parseCssNumber(styles.getPropertyValue('--accent-l')) ?? DEFAULT_ACCENT.l,
		c: parseCssNumber(styles.getPropertyValue('--accent-c')) ?? DEFAULT_ACCENT.c,
		h: parseCssNumber(styles.getPropertyValue('--hue-accent')) ?? DEFAULT_ACCENT.h
	};
}

export function refreshAccentContrast() {
	if (typeof document === 'undefined') return;

	const style = document.documentElement.style;
	const requested = readAccentTokens();
	const solution = solveAccent(requested);

	style.setProperty('--accent-l', String(solution.lightness));
	style.setProperty('--accent-c', String(solution.chroma));
	style.setProperty('--color-on-accent', solution.text);
}

export function updateThemeColor() {
	if (typeof document === 'undefined') return;

	const accent = getComputedStyle(document.documentElement)
		.getPropertyValue('--color-accent')
		.trim();
	const meta = document.querySelector('meta[name="theme-color"]');
	if (!accent || !meta) return;
	meta.setAttribute('content', accent);
}


function applyState(state: AccentState) {
	if (typeof document === 'undefined') return;

	const style = document.documentElement.style;
	style.setProperty('--hue-accent', String(state.accent.h));
	style.setProperty('--accent-c', String(state.accent.c));
	style.setProperty('--accent-l', String(state.accent.l));

	if (state.linked || get(modifiers).oled) {
		style.removeProperty('--hue-bg');
		style.removeProperty('--bg-l');
		style.removeProperty('--bg-c');
	} else {
		style.setProperty('--hue-bg', String(state.bg.h));
		style.setProperty('--bg-l', String(state.bg.l));
		style.setProperty('--bg-c', String(state.bg.c));
	}

	refreshAccentContrast();
	updateThemeColor();
}

function persist(state: AccentState) {
	if (typeof window === 'undefined') return;
	const { accent, bg, linked } = state;
	window.localStorage.setItem(HUE_STORAGE_KEY, String(accent.h));
	window.localStorage.setItem(LIGHTNESS_STORAGE_KEY, String(accent.l));
	window.localStorage.setItem(SATURATION_STORAGE_KEY, String(accent.c));
	window.localStorage.setItem(BG_HUE_STORAGE_KEY, String(bg.h));
	window.localStorage.setItem(BG_LIGHTNESS_STORAGE_KEY, String(bg.l));
	window.localStorage.setItem(BG_SATURATION_STORAGE_KEY, String(bg.c));
	window.localStorage.setItem(LINKED_STORAGE_KEY, linked ? '1' : '0');
	window.localStorage.setItem(MODEL_VERSION_KEY, COLOR_MODEL_VERSION);
}

function createAccentStore() {
	const initial = loadState();
	const { subscribe, set } = writable<AccentState>(initial);
	let current = initial;

	if (typeof window !== 'undefined') {
		applyState(current);
		persist(current);
	}

	function update(patch: Partial<AccentState>) {
		current = { ...current, ...patch };
		set(current);
		persist(current);
		applyState(current);
	}

	let lastOled = get(modifiers).oled;
	modifiers.subscribe((state) => {
		if (typeof window === 'undefined' || state.oled === lastOled) return;
		lastOled = state.oled;
		applyState(current);
	});

	return {
		subscribe,
		setTheme(next: AccentState) {
			update(next);
		},
		setHue(hue: number) {
			update({ accent: { ...current.accent, h: clampAngle(hue) } });
		},
		setLightness(lightness: number) {
			update({ accent: { ...current.accent, l: clamp(lightness, LIGHTNESS_RANGE.min, LIGHTNESS_RANGE.max) } });
		},
		setChroma(chroma: number) {
			update({ accent: { ...current.accent, c: clamp(chroma, CHROMA_RANGE.min, CHROMA_RANGE.max) } });
		},
		setBgHue(hue: number) {
			update({ bg: { ...current.bg, h: clampAngle(hue) } });
		},
		setBgLightness(lightness: number) {
			update({ bg: { ...current.bg, l: clamp(lightness, 0, 1) } });
		},
		setBgChroma(chroma: number) {
			update({ bg: { ...current.bg, c: clamp(chroma, 0, CHROMA_RANGE.max) } });
		},
		setLinked(linked: boolean) {
			update(linked ? { linked } : { linked, bg: { ...current.bg, h: current.accent.h } });
		},
		reset() {
			update({ ...DEFAULT_STATE, bg: { ...DEFAULT_STATE.bg, h: current.accent.h } });
		}
	};
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function clampAngle(hue: number) {
	return ((hue % 360) + 360) % 360;
}

export const accent = createAccentStore();
