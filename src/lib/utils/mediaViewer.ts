export const MIN_SCALE = 1;
export const MAX_SCALE = 8;

export const DOUBLE_TAP_SCALE = 2.5;

const WHEEL_ZOOM_FACTOR = 0.0025;

const WHEEL_NAVIGATE_THRESHOLD = 90;

export const SWIPE_MIN_DISTANCE = 50;

export const SWIPE_ENGAGE_PX = 12;

export const SWIPE_COMMIT_RATIO = 0.3;

export const SWIPE_COMMIT_MIN_PX = 80;

export const SWIPE_FLICK_VELOCITY = 0.5;

export const ALBUM_SWIPE_MS = 260;

export function shouldCommitSwipe(distance: number, velocity: number, viewportWidth: number): boolean {
    const commitDistance = Math.max(SWIPE_COMMIT_MIN_PX, viewportWidth * SWIPE_COMMIT_RATIO);
    return Math.abs(distance) >= commitDistance || Math.abs(velocity) >= SWIPE_FLICK_VELOCITY;
}

export const SWIPE_ASPECT_RATIO = 1.4;

export type WheelAction = 'zoom' | 'navigate';

export function clampScale(scale: number): number {
    if (!Number.isFinite(scale)) return MIN_SCALE;
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function scaleFromWheel(currentScale: number, deltaY: number): number {
    return clampScale(currentScale * Math.exp(-deltaY * WHEEL_ZOOM_FACTOR));
}

export function scaleFromPinch(currentScale: number, startScale: number, startDistance: number, distance: number): number {
    if (startDistance <= 0) return currentScale;
    return clampScale(startScale * (distance / startDistance));
}

export function formatZoomPercent(scale: number): string {
    return `${Math.round(clampScale(scale) * 100)}%`;
}

export function wrapIndex(index: number, length: number): number {
    if (length <= 0) return -1;
    return ((Math.trunc(index) % length) + length) % length;
}

export function stepIndex(index: number, length: number, delta: number): number {
    return wrapIndex(index + delta, length);
}

export function wheelNavigationStep(accumulated: number, deltaY: number): -1 | 0 | 1 {
    const next = accumulated + deltaY;
    if (Math.abs(next) < WHEEL_NAVIGATE_THRESHOLD) return 0;
    return next > 0 ? 1 : -1;
}

export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
    if (Math.abs(dx) < SWIPE_MIN_DISTANCE) return 0;
    if (Math.abs(dx) < Math.abs(dy) * SWIPE_ASPECT_RATIO) return 0;
    return dx > 0 ? -1 : 1;
}

export function clampOffset(offset: number, viewport: number, content: number): number {
    const limit = Math.max(0, (content - viewport) / 2);
    return Math.min(limit, Math.max(-limit, offset));
}

export function fitScale(naturalWidth: number, naturalHeight: number, viewportWidth: number, viewportHeight: number): number {
    if (!naturalWidth || !naturalHeight || !viewportWidth || !viewportHeight) return 0;
    return Math.min(viewportWidth / naturalWidth, viewportHeight / naturalHeight);
}

export function zoomTargetScale(naturalWidth: number, naturalHeight: number, viewportWidth: number, viewportHeight: number): number {
    return clampScale(Math.max(DOUBLE_TAP_SCALE, fitScale(naturalWidth, naturalHeight, viewportWidth, viewportHeight)));
}