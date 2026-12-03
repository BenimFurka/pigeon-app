import { writable, derived } from 'svelte/store';

export type OverlayLayer = 'modal' | 'popover';

export interface ModalEntry {
    id: number;
    zIndex: number;
    layer: OverlayLayer;
}

let titleSeq = 0;

export function nextModalTitleId(): string {
    return `modal-title-${++titleSeq}`;
}

export const LAYER_BASE: Record<OverlayLayer, number> = {
    modal: 1000,
    popover: 10000,
};
const Z_INDEX_STEP = 100;

let nextId = 0;

const stack = writable<ModalEntry[]>([]);

export const modalStack = stack;

function reindex(entries: ModalEntry[]): ModalEntry[] {
    const counters: Record<OverlayLayer, number> = { modal: 0, popover: 0 };
    return entries.map((entry) => {
        const offset = counters[entry.layer]++;
        return { ...entry, zIndex: LAYER_BASE[entry.layer] + offset * Z_INDEX_STEP };
    });
}

export const modalStackActions = {
    open(layer: OverlayLayer = 'modal'): ModalEntry {
        let assigned: ModalEntry = { id: 0, zIndex: 0, layer };
        stack.update((current) => {
            const next = reindex([...current, { id: ++nextId, zIndex: 0, layer }]);
            assigned = next[next.length - 1];
            return next;
        });
        return assigned;
    },

    close(id: number): void {
        stack.update((current) => reindex(current.filter((e) => e.id !== id)));
    },
};

export const isModalOpen = derived(
    modalStack,
    ($stack) => $stack.some((e) => e.layer === 'modal')
);

export const isPopoverOpen = derived(
    modalStack,
    ($stack) => $stack.some((e) => e.layer === 'popover')
);

export const topModal = derived(modalStack, ($stack) => $stack[$stack.length - 1] ?? null);

let savedOverflow: string | null = null;

stack.subscribe(($stack) => {
    if (typeof document === 'undefined') return;
    const body = document.body;
    if ($stack.some((e) => e.layer === 'modal')) {
        if (savedOverflow === null) {
            savedOverflow = body.style.overflow;
            body.style.overflow = 'hidden';
        }
    } else if (savedOverflow !== null) {
        body.style.overflow = savedOverflow;
        savedOverflow = null;
    }
});
