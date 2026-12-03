import { writable } from 'svelte/store';
import { refreshAccentContrast, updateThemeColor } from './accent';

export const VARIANT_STORAGE_KEYS = ['theme'] as const;

const STORAGE_KEY = VARIANT_STORAGE_KEYS[0];

export const THEME_VARIANTS = ['dark', 'light'] as const;
export type ThemeVariant = (typeof THEME_VARIANTS)[number];

const DEFAULT_VARIANT: ThemeVariant = 'dark';

function isVariant(value: unknown): value is ThemeVariant {
	return typeof value === 'string' && (THEME_VARIANTS as readonly string[]).includes(value);
}

function prefersLight(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
	try {
		return window.matchMedia('(prefers-color-scheme: light)').matches;
	} catch {
		return false;
	}
}

function getInitialVariant(): ThemeVariant {
	if (typeof window === 'undefined') return DEFAULT_VARIANT;

	const saved = window.localStorage.getItem(STORAGE_KEY);
	if (isVariant(saved)) return saved;

	return prefersLight() ? 'light' : DEFAULT_VARIANT;
}

function applyVariant(variant: ThemeVariant) {
	if (typeof document === 'undefined') return;

	document.documentElement.dataset.theme = variant;
	document.documentElement.style.colorScheme = variant;
	refreshAccentContrast();
	updateThemeColor();
}

function createVariantStore() {
	const initial = getInitialVariant();
	const { subscribe, set } = writable<ThemeVariant>(initial);

	if (typeof window !== 'undefined') {
		applyVariant(initial);
	}

	function commit(next: ThemeVariant) {
		set(next);
		if (typeof window !== 'undefined') {
			window.localStorage.setItem(STORAGE_KEY, next);
			applyVariant(next);
		}
	}

	return {
		subscribe,
		set: commit
	};
}

export const variant = createVariantStore();
