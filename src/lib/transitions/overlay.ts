import { cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export const BACKDROP_DURATION = 160;
export const PANEL_DURATION = 180;

const START_SCALE = 0.96;
const SHIFT = 8;

export type OverlayOrigin = 'center' | 'top' | 'bottom';

const TRANSFORM_ORIGIN: Record<OverlayOrigin, string> = {
    center: 'center',
    top: 'center top',
    bottom: 'center bottom',
};

const SHIFT_DIRECTION: Record<OverlayOrigin, number> = {
    center: 0,
    top: -1,
    bottom: 1,
};

export interface OverlayPopParams {
    origin?: OverlayOrigin;
    fullscreen?: boolean;
    duration?: number;
}

export interface NoticePopParams {
    duration?: number;
    distance?: number;
}

export function noticePop(
    node: Element,
    { duration = 180, distance = 8 }: NoticePopParams = {}
): TransitionConfig {
    return {
        duration: prefersReducedMotion() ? 0 : duration,
        easing: cubicOut,
        css: (t) => {
            const p = 1 - t;
            return `opacity: ${t}; transform: translateY(${distance * p}px) scale(${1 - 0.02 * p});`;
        },
    };
}

function prefersReducedMotion(): boolean {
    return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
}

export function overlayPop(
    node: Element,
    { origin = 'center', fullscreen = false, duration = PANEL_DURATION }: OverlayPopParams = {}
): TransitionConfig {
    const direction = SHIFT_DIRECTION[origin];

    if (!fullscreen) {
        (node as HTMLElement).style.transformOrigin = TRANSFORM_ORIGIN[origin];
    }

    return {
        duration: prefersReducedMotion() ? 0 : duration,
        easing: cubicOut,
        css: (t) => {
            const p = 1 - t;
            const shift = `${direction * SHIFT * p}px`;
            return fullscreen
                ? `opacity: ${t}; transform: translateY(${shift});`
                : `opacity: ${t}; transform: translateY(${shift}) scale(${1 - (1 - START_SCALE) * p});`;
        },
    };
}