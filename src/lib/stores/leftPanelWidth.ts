import { writable } from 'svelte/store';

const STORAGE_KEY = 'pigeon_left_panel_width';

export const SIDEBAR_WIDTH = 42;

export const LEFT_PANEL_MIN = 240;
export const LEFT_PANEL_MAX = 560;
export const LEFT_PANEL_DEFAULT = 320;

export const RIGHT_MIN = 320;

export function clampLeftPanelWidth(width: number, viewportWidth?: number): number {
	let max = LEFT_PANEL_MAX;
	if (viewportWidth && viewportWidth > 0) {
		const available = viewportWidth - SIDEBAR_WIDTH - RIGHT_MIN;
		max = Math.min(max, Math.max(LEFT_PANEL_MIN, available));
	}
	return Math.max(LEFT_PANEL_MIN, Math.min(max, Math.round(width)));
}

function loadWidth(): number {
	if (typeof window === 'undefined') return LEFT_PANEL_DEFAULT;
	const raw = window.localStorage.getItem(STORAGE_KEY);
	if (raw == null) return LEFT_PANEL_DEFAULT;
	const parsed = Number(raw);
	if (Number.isNaN(parsed)) return LEFT_PANEL_DEFAULT;
	return clampLeftPanelWidth(parsed, window.innerWidth);
}

function createLeftPanelWidthStore() {
	const { subscribe, set } = writable<number>(loadWidth());

	function currentViewport(): number | undefined {
		return typeof window !== 'undefined' ? window.innerWidth : undefined;
	}

	return {
		subscribe,
		set(width: number) {
			set(clampLeftPanelWidth(width, currentViewport()));
		},
		commit(width: number) {
			const clamped = clampLeftPanelWidth(width, currentViewport());
			set(clamped);
			if (typeof window !== 'undefined') {
				window.localStorage.setItem(STORAGE_KEY, String(clamped));
			}
			return clamped;
		},

		reset() {
			this.commit(LEFT_PANEL_DEFAULT);
		}
	};
}

export const leftPanelWidth = createLeftPanelWidthStore();