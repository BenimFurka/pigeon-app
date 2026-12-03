export interface SavedSelection {
    anchor: number;
    head: number;
}

export function clampSelection(selection: SavedSelection, docLength: number): SavedSelection {
    const max = Math.max(0, docLength);
    const anchor = Math.min(Math.max(selection.anchor, 0), max);
    const head = Math.min(Math.max(selection.head, 0), max);
    return { anchor, head };
}