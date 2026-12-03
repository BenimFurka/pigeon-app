export const MIN_HEIGHT_SHIFT_PX = 1;

export interface ContainerHeightChange {
    prevHeight: number;
    nextHeight: number;
    scrollTop: number;
    scrollHeight: number;
    clientHeight: number;
    anchoredToBottom: boolean;
    ready: boolean;
    jumping: boolean;
}

export function clampScrollTop(scrollTop: number, scrollHeight: number, clientHeight: number): number {
    const max = Math.max(0, scrollHeight - clientHeight);
    if (!Number.isFinite(scrollTop)) return 0;
    return Math.min(max, Math.max(0, scrollTop));
}

export function resolveHeightShift(input: ContainerHeightChange): number | null {
    if (!input.ready || input.jumping || !input.anchoredToBottom) {
        return null;
    }

    const delta = input.prevHeight - input.nextHeight;
    if (Math.abs(delta) < MIN_HEIGHT_SHIFT_PX) {
        return null;
    }

    const next = clampScrollTop(input.scrollTop + delta, input.scrollHeight, input.clientHeight);
    return next === input.scrollTop ? null : next;
}