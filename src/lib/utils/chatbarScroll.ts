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
    if (!input.ready || input.jumping) {
        return null;
    }

    if (Math.abs(input.prevHeight - input.nextHeight) < MIN_HEIGHT_SHIFT_PX) {
        return null;
    }

    if (!input.anchoredToBottom) {
        return null;
    }

    const bottom = clampScrollTop(input.scrollHeight - input.clientHeight, input.scrollHeight, input.clientHeight);
    return Math.abs(bottom - input.scrollTop) < MIN_HEIGHT_SHIFT_PX ? null : bottom;
}