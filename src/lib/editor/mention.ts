import { get, writable } from 'svelte/store';
import { Prec } from '@codemirror/state';
import type {
    ViewUpdate} from '@codemirror/view';
import {
    EditorView,
    keymap,
    ViewPlugin
} from '@codemirror/view';

export interface MentionCandidate {
    userId: number;
    username: string;
    name?: string | null;
    avatarUrl?: string | null;
}

export interface MentionQuery {
    from: number;
    to: number;
    query: string;
    left: number;
    top: number;
    bottom: number;
    height: number;
    editorId: number;
    variant: 'compact' | 'full';
}

export const mentionQuery = writable<MentionQuery | null>(null);
export const mentionCandidates = writable<MentionCandidate[]>([]);
export const mentionIndex = writable<number>(0);

export interface MentionEditorMeta {
    editorId: number;
    variant: 'compact' | 'full';
}

const mentionEditorMeta = new WeakMap<EditorView, MentionEditorMeta>();

export function registerMentionEditor(view: EditorView, meta: MentionEditorMeta) {
    mentionEditorMeta.set(view, meta);
}

export function unregisterMentionEditor(view: EditorView) {
    mentionEditorMeta.delete(view);
}

let mentionQueryOwner: EditorView | null = null;

let lastMentionKeyAt = 0;
export function wasMentionKeyHandled(): boolean {
    return Date.now() - lastMentionKeyAt < 100;
}
function markMentionKey() {
    lastMentionKeyAt = Date.now();
}

const MENTION_AT_CURSOR = /(^|[^\w@])@([A-Za-z0-9_]*)$/;

function detectMention(view: EditorView): { from: number; query: string } | null {
    const state = view.state;
    const head = state.selection.main.head;
    const line = state.doc.lineAt(head);
    const before = line.text.slice(0, head - line.from);
    const match = before.match(MENTION_AT_CURSOR);
    if (!match) return null;
    return { from: head - match[2].length - 1, query: match[2] };
}

function coordsFor(view: EditorView, pos: number) {
    const coords = view.coordsAtPos(pos);
    if (!coords) return null;
    return { left: coords.left, top: coords.top, bottom: coords.bottom, height: coords.bottom - coords.top };
}

export function refreshMentionState(view: EditorView) {
    const found = detectMention(view);
    const coords = found ? coordsFor(view, found.from) : null;
    if (!found || !coords) {
        if (mentionQueryOwner === view || mentionQueryOwner === null) {
            mentionQuery.set(null);
            mentionQueryOwner = null;
        }
        return;
    }
    mentionQueryOwner = view;
    const meta = mentionEditorMeta.get(view) ?? { editorId: 0, variant: 'compact' as const };
    mentionQuery.set({ from: found.from, to: view.state.selection.main.head, query: found.query, ...coords, ...meta });
}

export function getMentionItems(query: string): MentionCandidate[] {
    const q = query.toLowerCase();
    return get(mentionCandidates)
        .filter((c) => c.username.toLowerCase().startsWith(q) || (c.name ?? '').toLowerCase().includes(q))
        .sort((a, b) => {
            const aExact = a.username.toLowerCase().startsWith(q) ? 0 : 1;
            const bExact = b.username.toLowerCase().startsWith(q) ? 0 : 1;
            if (aExact !== bExact) return aExact - bExact;
            return a.username.localeCompare(b.username);
        })
        .slice(0, 8);
}

function applyMention(username: string) {
    const view = mentionQueryOwner;
    const state = get(mentionQuery);
    if (!view || !state) return;
    const insert = `@${username} `;
    view.dispatch({
        changes: { from: state.from, to: state.to, insert },
        selection: { anchor: state.from + insert.length },
    });
    mentionQuery.set(null);
    view.focus();
}

export function selectMentionCandidate(username: string) {
    applyMention(username);
}

export function refreshMentionPopupPosition() {
    if (mentionQueryOwner) refreshMentionState(mentionQueryOwner);
}

function selectCurrent() {
    const state = get(mentionQuery);
    if (!state) return;
    const items = getMentionItems(state.query);
    const idx = get(mentionIndex);
    const item = items.at(Math.min(idx, items.length - 1));
    if (item) applyMention(item.username);
}

const mentionKeys = Prec.highest(keymap.of([
    {
        key: 'ArrowDown',
        run: () => {
            if (!get(mentionQuery)) return false;
            const items = getMentionItems(get(mentionQuery)!.query);
            mentionIndex.update((i) => (i + 1) % Math.max(items.length, 1));
            markMentionKey();
            return true;
        },
    },
    {
        key: 'ArrowUp',
        run: () => {
            if (!get(mentionQuery)) return false;
            const items = getMentionItems(get(mentionQuery)!.query);
            mentionIndex.update((i) => (i - 1 + items.length) % Math.max(items.length, 1));
            markMentionKey();
            return true;
        },
    },
    {
        key: 'Enter',
        run: () => {
            if (!get(mentionQuery)) return false;
            selectCurrent();
            markMentionKey();
            return true;
        },
    },
    {
        key: 'Tab',
        run: () => {
            if (!get(mentionQuery)) return false;
            selectCurrent();
            markMentionKey();
            return true;
        },
    },
    {
        key: 'Escape',
        run: () => {
            if (!get(mentionQuery)) return false;
            mentionQuery.set(null);
            markMentionKey();
            return true;
        },
    },
]));

const mentionPlugin = ViewPlugin.fromClass(
    class {
        constructor(readonly view: EditorView) { }
        update(update: ViewUpdate) {
            if (update.selectionSet || update.docChanged) {
                mentionIndex.set(0);
                const view = update.view;
                requestAnimationFrame(() => refreshMentionState(view));
            }
        }
        destroy() {
            if (mentionQueryOwner === this.view) {
                mentionQuery.set(null);
                mentionQueryOwner = null;
            }
        }
    }
);

export const mentionExtension = [
    mentionPlugin,
    mentionKeys,
    EditorView.domEventHandlers({
        blur: (_event, view) => {
            if (view === mentionQueryOwner) {
                mentionQuery.set(null);
                mentionQueryOwner = null;
            }
            return false;
        },
        scroll: (_event, view) => {
            if (view === mentionQueryOwner) refreshMentionState(view);
        },
    }),
];
