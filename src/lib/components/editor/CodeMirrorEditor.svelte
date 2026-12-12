<script context="module" lang="ts">
    let nextEditorId = 1;
</script>
<script lang="ts">
    import { onMount, onDestroy, createEventDispatcher } from 'svelte';
    import { EditorView, keymap, highlightActiveLine, lineNumbers, ViewPlugin, WidgetType, Decoration } from '@codemirror/view';
    import type { DecorationSet, ViewUpdate } from '@codemirror/view';
    import { EditorState, Prec } from '@codemirror/state';
    import { history, historyKeymap, defaultKeymap } from '@codemirror/commands';
    import { markdown } from '@codemirror/lang-markdown';
    import { GFM } from '@lezer/markdown';
    import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
    import { tags } from '@lezer/highlight';
    import { _ } from 'svelte-i18n';

    import { spoilerExtension, underlineExtension, inlineMathExtension } from '$lib/editor/markdown-extensions';
    import { markdownLivePreview, markdownBlockPreview } from '$lib/editor/markdown-live-preview';
    import { mentionExtension, mentionCandidates, mentionQuery, wasMentionKeyHandled, registerMentionEditor, unregisterMentionEditor, type MentionCandidate } from '$lib/editor/mention';
    import MentionPopup from '$lib/components/editor/MentionPopup.svelte';
    import { insertTable, reformatTable, addTableRow, removeTableRow, addTableColumn, removeTableColumn } from '$lib/editor/markdown-table';
    import { type HotkeyAction, hotkeys, matchesHotkey } from '$lib/stores/hotkeys';
    import { type SavedSelection, clampSelection } from '$lib/editor/selection';

    export let variant: 'compact' | 'full' = 'compact';
    export let initialValue: string = '';
    export let placeholder: string = $_('codemirror_editor.placeholder');
    export let hotkeyAction: HotkeyAction = 'send_message';
    export let mentionCandidatesProp: MentionCandidate[] = [];

    const dispatch = createEventDispatcher<{ change: { markdown: string }; submit: void }>();

    const editorId = nextEditorId++;
    const coarsePointer = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches;

    let editorContainer: HTMLDivElement;
    let view: EditorView | null = null;
    let currentMarkdown = initialValue;
    
    let savedSelection: SavedSelection = { anchor: 0, head: 0 };
    $: sendKeyBinding = $hotkeys[hotkeyAction];
    $: mentionCandidates.set(mentionCandidatesProp);

    export function getEditorMarkdown(): string {
        if (!view) return currentMarkdown;
        return view.state.doc.toString();
    }

    export function setEditorMarkdown(md: string) {
        if (!view) { initialValue = md; currentMarkdown = md; return; }
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: md } });
        currentMarkdown = md;
        const { from, to } = view.state.selection.main;
        savedSelection = { anchor: from, head: to };
    }

    function getRestorableSelection(): SavedSelection {
        if (!view) return { anchor: 0, head: 0 };
        return clampSelection(savedSelection, view.state.doc.length);
    }

    export function focusEditor() {
        if (view) {
            view.focus();
            const selection = getRestorableSelection();
            view.dispatch({ selection });
            savedSelection = selection;
        }
    }

    export function clearEditor() { setEditorMarkdown(''); }

    function ensureSelection(): boolean {
        if (!view) return false;
        if (!view.hasFocus) {
            view.focus();
            const selection = getRestorableSelection();
            view.dispatch({ selection });
            savedSelection = selection;
        }
        return true;
    }

    export function insertMarkdownSyntax(before: string, after: string = before) {
        if (!ensureSelection()) return;
        const { from, to } = view!.state.selection.main;
        const selectedText = view!.state.sliceDoc(from, to);
        view!.dispatch({
            changes: { from, to, insert: before + selectedText + after },
            selection: { anchor: from + before.length, head: from + before.length + selectedText.length }
        });
        view!.focus();
    }

    export function insertBlockPrefix(prefix: string) {
        if (!ensureSelection()) return;
        const { from } = view!.state.selection.main;
        const line = view!.state.doc.lineAt(from);
        if (line.text.startsWith(prefix)) {
            view!.dispatch({ changes: { from: line.from, to: line.from + prefix.length, insert: '' } });
        } else {
            view!.dispatch({ changes: { from: line.from, insert: prefix } });
        }
        view!.focus();
    }

    export function insertTableAtCursor(rows: number = 3, cols: number = 3) {
        if (!ensureSelection()) return;
        insertTable(view!, rows, cols);
    }
    export function reformatTableAtCursor() { if (view) reformatTable(view, view.state.selection.main.from); }
    export function addTableRowAtCursor() { if (view) addTableRow(view); }
    export function removeTableRowAtCursor() { if (view) removeTableRow(view); }
    export function addTableColumnAtCursor() { if (view) addTableColumn(view); }
    export function removeTableColumnAtCursor() { if (view) removeTableColumn(view); }
    export function blurEditor() {
        if (!view) return;
        const { from, to } = view.state.selection.main;
        savedSelection = { anchor: from, head: to };
        view.contentDOM.blur();
    }

    export function insertTextAtCursor(text: string) {
        if (!view) return;
        let sel: SavedSelection;
        if (view.hasFocus) {
            const s = view.state.selection.main;
            sel = { anchor: s.from, head: s.to };
        } else {
            sel = getRestorableSelection();
        }
        const from = Math.min(sel.anchor, sel.head);
        const to = Math.max(sel.anchor, sel.head);
        view.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + text.length, head: from + text.length }
        });
        savedSelection = { anchor: from + text.length, head: from + text.length };
    }

    export function insertSpoiler() { insertMarkdownSyntax('||', '||'); }
    export function insertUnderline() { insertMarkdownSyntax('++', '++'); }

    function handleWrapperKeydown(event: KeyboardEvent) {
        if (event.defaultPrevented) return;
        if (event.isComposing) return;
        if (wasMentionKeyHandled()) return;

        const bindingHasModifiers = Boolean(sendKeyBinding.ctrl || sendKeyBinding.alt || sendKeyBinding.meta || sendKeyBinding.shift);
        if (coarsePointer && !bindingHasModifiers) return;

        if (matchesHotkey(event, sendKeyBinding)) {
            event.preventDefault();
            dispatch('submit');
        }
    }

    const submitKeyHandler = EditorView.domEventHandlers({
        keydown: (event) => {
            if (event.isComposing) return false;
            if ($mentionQuery) return false;
            if (wasMentionKeyHandled()) return false;

            const bindingHasModifiers = Boolean(sendKeyBinding.ctrl || sendKeyBinding.alt || sendKeyBinding.meta || sendKeyBinding.shift);
            if (coarsePointer && !bindingHasModifiers) return false;

            if (!matchesHotkey(event, sendKeyBinding)) return false;

            event.preventDefault();
            dispatch('submit');
            return true;
        }
    });

    const tableAutoFormat = EditorView.updateListener.of((update) => {
        if (!update.selectionSet && !update.docChanged) return;
        const prevPos = update.startState.selection.main.from;
        const currPos = update.state.selection.main.from;
        const wasInTable = update.startState.doc.lineAt(prevPos).text.trim().startsWith('|');
        const isInTable = update.state.doc.lineAt(currPos).text.trim().startsWith('|');
        
        if (wasInTable && !isInTable) {
            setTimeout(() => {
                if (!view) return;
                reformatTable(view, Math.min(prevPos, view.state.doc.length));
            }, 0);
        }
    });

    const selectionSaver = EditorView.domEventHandlers({
        blur: () => {
            if (view) {
                const { from, to } = view.state.selection.main;
                savedSelection = { anchor: from, head: to };
            }
            return false;
        }
    });

    const taskCheckboxMouseDown = EditorView.domEventHandlers({
        mousedown: (event) => {
            const target = event.target as HTMLElement;
            if (!target.classList.contains('cm-task-checkbox')) return false;
            event.preventDefault();
            return true;
        }
    });

    const taskCheckboxClick = EditorView.domEventHandlers({
        click: (event) => {
            if (!view) return false;
            const target = event.target as HTMLElement;
            if (!target.classList.contains('cm-task-checkbox')) return false;

            event.preventDefault();
            event.stopPropagation();

            let pos: number;
            try {
                pos = view.posAtDOM(target);
            } catch {
                return true;
            }
            const line = view.state.doc.lineAt(pos);

            const re = /\[([ xX])\]/g;
            let match: RegExpExecArray | null = null;
            let best: { start: number; end: number; state: string; dist: number } | null = null;
            while ((match = re.exec(line.text)) !== null) {
                const start = line.from + match.index;
                const end = start + match[0].length;
                const dist = pos < start ? start - pos : pos > end ? pos - end : 0;
                if (!best || dist < best.dist) {
                    best = { start, end, state: match[1], dist };
                }
                if (dist === 0) break;
            }
            if (!best) return true;

            const markerStart = best.start;
            const markerEnd = best.end;
            const insert = best.state === ' ' ? '[x]' : '[ ]';
            view.dispatch({
                changes: { from: markerStart, to: markerEnd, insert }
            });
            return true;
        }
    });

    const markdownHighlighting = HighlightStyle.define([
        { tag: tags.heading1, color: 'var(--color-text)', fontWeight: 'bold', fontSize: '1.5em' },
        { tag: tags.heading2, color: 'var(--color-text)', fontWeight: 'bold', fontSize: '1.3em' },
        { tag: tags.heading3, color: 'var(--color-text)', fontWeight: 'bold', fontSize: '1.15em' },
        { tag: tags.strong, color: 'var(--color-text)', fontWeight: 'bold' },
        { tag: tags.emphasis, color: 'var(--color-text)', fontStyle: 'italic' },
        { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '1.0' },
        { tag: tags.link, color: 'var(--color-accent)', textDecoration: 'underline' },
        { tag: tags.monospace, color: 'var(--color-accent)', backgroundColor: 'var(--color-bg)', padding: '1px 4px', borderRadius: '3px' },
        { tag: tags.quote, color: 'var(--color-text)', opacity: '0.8', fontStyle: 'italic' },
        { tag: tags.meta, color: 'var(--color-text-muted)' }
    ]);

    const updateListener = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
            currentMarkdown = update.state.doc.toString();
            dispatch('change', { markdown: currentMarkdown });
        }
    });

    class PlaceholderWidget extends WidgetType {
        constructor(readonly content: string) {
            super();
        }

        eq(other: PlaceholderWidget) {
            return other.content === this.content;
        }

        toDOM() {
            const wrap = document.createElement('span');
            wrap.className = 'cm-placeholder';
            wrap.style.pointerEvents = 'none';
            wrap.textContent = this.content;
            wrap.setAttribute('aria-hidden', 'true');
            return wrap;
        }

        ignoreEvent() {
            return false;
        }
    }

    const placeholderExtension = (content: string) => [
        ViewPlugin.fromClass(
            class {
                decorations: DecorationSet;

                constructor(view: EditorView) {
                    this.decorations = this.build(view);
                }

                update(update: ViewUpdate) {
                    if (update.docChanged) this.decorations = this.build(update.view);
                }

                build(view: EditorView): DecorationSet {
                    if (!content || view.state.doc.length > 0) return Decoration.none;
                    return Decoration.set([
                        Decoration.widget({
                            widget: new PlaceholderWidget(content),
                            side: 1,
                        }).range(0),
                    ]);
                }
            },
            { decorations: (v) => v.decorations }
        ),
        EditorView.contentAttributes.of({ 'aria-placeholder': content }),
    ];


    function createEditor() {
        if (view) {
            view.destroy();
        }
        
        const editorTheme = EditorView.theme({
            '&': { backgroundColor: 'transparent', color: 'var(--color-text)', height: '100%', fontSize: '14px' },
            '.cm-scroller': { fontFamily: 'inherit', overflowX: 'hidden', overflowY: 'auto' },
            '.cm-content': { padding: variant === 'compact' ? '10px 12px' : '16px 20px', fontFamily: 'inherit', lineHeight: '1.5', caretColor: 'var(--color-accent)', minHeight: '20px', minWidth: '0', flexShrink: '1' },
            '.cm-line': { padding: '0' },
            '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--color-text-muted)', minWidth: variant === 'full' ? '40px' : '0', display: variant === 'full' ? 'block' : 'none' },
            '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
            '&.cm-focused': { outline: 'none' },
            '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--color-accent)', borderLeftWidth: '2px' },
            '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--color-accent-soft) !important' },
            '.cm-placeholder': {
                color: 'var(--color-text-muted)',
                display: 'inline-block',
                maxWidth: '100%',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                verticalAlign: 'top'
            },
            '.cm-md-bold': { fontWeight: 'bold' },
            '.cm-md-italic': { fontStyle: 'italic' },
            '.cm-md-strike': { textDecoration: 'line-through', color: 'var(--color-text)', opacity: "1.0"},
            '.cm-md-code, .cm-md-inline-math': { fontFamily: "'JetBrains Mono', monospace", backgroundColor: 'var(--color-bg)', color: 'var(--color-accent)', padding: '1px 4px', borderRadius: '3px', fontSize: '0.92em' },
            '.cm-md-spoiler': { backgroundColor: 'var(--overlay-strong)', color: 'var(--overlay-strong)', borderRadius: '2px', padding: '0 2px', transition: 'all 0.2s ease', cursor: 'pointer' },
            '.cm-md-spoiler:hover': { backgroundColor: 'transparent', color: 'var(--color-text)'},
            '.cm-md-underline': { textDecoration: 'underline', textUnderlineOffset: '3px' },
            '.cm-md-h1': { fontSize: '1.6em', fontWeight: 'bold', lineHeight: '1.3' },
            '.cm-md-h2': { fontSize: '1.35em', fontWeight: 'bold', lineHeight: '1.3' },
            '.cm-md-h3': { fontSize: '1.15em', fontWeight: 'bold', lineHeight: '1.3' },
            '.cm-md-h4': { fontSize: '1.05em', fontWeight: 'bold' },
            '.cm-md-blockquote': { fontStyle: 'italic', opacity: '0.85', borderLeft: '3px solid var(--color-accent)', paddingLeft: '10px', marginLeft: '4px' },
            '.cm-md-list-marker': { color: 'var(--color-accent)', fontWeight: 'bold' },
            '.cm-md-code-block': { fontFamily: "'JetBrains Mono', monospace", backgroundColor: 'var(--color-bg)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.92em', display: 'block' },
            '.cm-md-table': { fontFamily: "'JetBrains Mono', monospace", fontSize: '0.9em', color: 'var(--color-accent)' },
            '.cm-md-link': { color: 'var(--color-accent)', textDecoration: 'underline', cursor: 'pointer', textDecorationStyle: 'solid', textDecorationThickness: '1px' },
            '.cm-cursor-anchor': { opacity: '0' },
            '.cm-link-widget': { color: 'var(--color-accent)', textDecoration: 'underline', cursor: 'pointer', textDecorationStyle: 'solid', textDecorationThickness: '1px'  },
        
            '.cm-hr-widget-container': {
                display: 'block',
                height: '1.5em',
                position: 'relative'
            },
            '.cm-hr-widget': {
                border: 'none',
                borderTop: '1px solid var(--color-border)',
                margin: '0',
                position: 'absolute',
                top: '50%',
                left: '0',
                right: '0'
            },
            '.cm-table-widget': {
                margin: '8px 0',
                padding: '0',
                display: 'block'
            },
            '.cm-table-widget table': {
                borderCollapse: 'collapse',
                width: '100%',
                margin: '0',
                fontFamily: 'inherit',
                fontSize: '14px'
            },
            '.cm-table-widget th, .cm-table-widget td': {
                border: '1px solid var(--color-border)',
                padding: '8px 12px',
                textAlign: 'left',
                color: 'var(--color-text)',
                backgroundColor: 'var(--color-bg-elevated)',
                outline: 'none',
                transition: 'background 0.15s ease',
                cursor: 'text'
            },
            '.cm-table-widget th': {
                backgroundColor: 'var(--color-bg)',
                fontWeight: '600'
            },
            '.cm-table-widget th:focus, .cm-table-widget td:focus': {
                backgroundColor: 'var(--color-bg)',
                boxShadow: 'inset 0 0 0 2px var(--color-accent)'
            },
            '.cm-table-widget tr:hover td': {
                backgroundColor: 'var(--color-bg)'
            },
            '.cm-hidden-mark': {
                display: 'inline-block',
                width: '0',
                height: '0',
                fontSize: '0',
                lineHeight: '0',
                overflow: 'hidden',
                opacity: '0'
            },
            '.cm-task-checkbox': {
                appearance: 'none',
                WebkitAppearance: 'none',
                width: '14px',
                height: '14px',
                margin: '0 6px 0 2px',
                verticalAlign: 'middle',
                border: '1.5px solid var(--color-border)',
                borderRadius: '3px',
                background: 'var(--color-bg, transparent)',
                cursor: 'pointer',
                position: 'relative',
                boxSizing: 'border-box',
                flexShrink: '0'
            },
            '.cm-task-checkbox:checked': {
                background: 'var(--color-accent)',
                borderColor: 'var(--color-accent)'
            },
            '.cm-task-checkbox:checked::after': {
                content: '""',
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -55%) rotate(45deg)',
                width: '4px',
                height: '7px',
                border: 'solid var(--color-button-text)',
                borderWidth: '0 2px 2px 0',
                boxSizing: 'border-box'
            },
            '.cm-task-checkbox:focus-visible': {
                outline: '2px solid var(--color-accent)',
                outlineOffset: '1px'
            }
        });

        const extensions = [
            Prec.highest(submitKeyHandler),
            history(), highlightActiveLine(), keymap.of([...defaultKeymap, ...historyKeymap]),
            markdown({ extensions: [GFM, spoilerExtension, underlineExtension, inlineMathExtension] }),
            syntaxHighlighting(markdownHighlighting), placeholderExtension(placeholder), updateListener,
            markdownLivePreview,
            markdownBlockPreview,
            mentionExtension,
            tableAutoFormat, selectionSaver, taskCheckboxMouseDown, taskCheckboxClick, EditorView.lineWrapping, editorTheme
        ];
        if (variant === 'full') extensions.push(lineNumbers());

        view = new EditorView({ state: EditorState.create({ doc: initialValue, extensions }), parent: editorContainer });
        registerMentionEditor(view, { editorId, variant });
    }

    onMount(() => {
        createEditor();
    });

    onDestroy(() => {
        if (view) unregisterMentionEditor(view);
        view?.destroy();
    });
</script>

<MentionPopup {editorId} preferTop={variant === 'compact'} />

<!-- svelte-ignore a11y-no-static-element-interactions -->
<div
    class="cm-wrapper"
    class:compact={variant === 'compact'}
    class:full={variant === 'full'}
    bind:this={editorContainer}
    on:keydown={handleWrapperKeydown}
>
</div>

<style>
    .cm-wrapper {
        width: 100%; background: var(--color-bg-elevated);
        border-radius: var(--radius-md); transition: border-color 0.2s, box-shadow 0.2s; display: flex; flex-direction: column;
    }
    .cm-wrapper.compact { min-height: 40px; max-height: 200px; overflow-y: auto; }
    .cm-wrapper.full { flex: 1; min-width: 0; min-height: 0; border-radius: 0; border: none; background: transparent; }
    .cm-wrapper:focus-within { border-color: var(--color-accent); box-shadow: 0 0 0 2px var(--color-accent-soft); }
    .cm-wrapper.full:focus-within { box-shadow: none; }
    .cm-wrapper::-webkit-scrollbar { width: 4px; }
    .cm-wrapper::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb); border-radius: 2px; }
</style>