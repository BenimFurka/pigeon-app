import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import { toHtml } from 'hast-util-to-html';
import hljs from 'highlight.js';
import type { Root, PhrasingContent } from 'mdast';
import type { Element, ElementContent, Root as HastRoot, Text as HastText } from 'hast';
import type { Plugin } from 'unified';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import DOMPurify from 'dompurify';

const KATEX_MATHML_TAGS = [
    'math', 'semantics', 'mrow', 'mfrac', 'msqrt', 'mroot', 'mspace', 'mtext',
    'mn', 'mo', 'mi', 'msup', 'msub', 'msubsup', 'munder', 'mover', 'munderover',
    'mtable', 'mtr', 'mtd', 'mstyle', 'mpadded', 'menclose', 'merror', 'mfenced',
    'annotation', 'annotation-xml', 'none', 'mphantom', 'mstack', 'mlongdiv',
    'msgroup', 'msrow', 'mscarries', 'mscarry',
];

const ALLOWED_MARKDOWN_TAGS = [
    'p', 'br', 'hr', 'strong', 'em', 'del', 'u', 'ins', 'mark', 'sub', 'sup',
    'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'table', 'thead', 'tbody',
    'tfoot', 'tr', 'th', 'td', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'a', 'span', 'div', 'input', 'b', 'i', 's', 'small',
    ...KATEX_MATHML_TAGS,
];

const ALLOWED_MARKDOWN_ATTRS = [
    'href', 'src', 'alt', 'title', 'class', 'type', 'checked', 'disabled',
    'colspan', 'rowspan', 'lang', 'align', 'data-username', 'data-prevent-menu',
];

const ESCAPE_NON_ALLOWED_TAG = new RegExp(
    `<\\/?(?!\\/?(?:${ALLOWED_MARKDOWN_TAGS.join('|')})\\b)[a-zA-Z][a-zA-Z0-9]*(?:\\s[^>]*)?\\/?>`,
    'g'
);

function escapeDangerousTagsInMarkdown(text: string): string {
    const lines = text.split('\n');
    let inCodeBlock = false;
    const out: string[] = [];

    for (const line of lines) {
        const trimmed = line.trim();

        if (!inCodeBlock && trimmed.startsWith('```')) {
            inCodeBlock = true;
            out.push(line);
            continue;
        }
        if (inCodeBlock && trimmed === '```') {
            inCodeBlock = false;
            out.push(line);
            continue;
        }
        if (inCodeBlock) {
            out.push(line);
            continue;
        }

        out.push(
            line.replace(ESCAPE_NON_ALLOWED_TAG, (match) =>
                match.replace(/&/g, '\x26amp;').replace(/</g, '\x26lt;').replace(/>/g, '\x26gt;')
            )
        );
    }

    return out.join('\n');
}

export function sanitizeHtml(html: string): string {
    if (DOMPurify.isSupported && typeof DOMPurify.sanitize === 'function') {
        return DOMPurify.sanitize(html, {
            USE_PROFILES: { html: true },
            ALLOWED_TAGS: ALLOWED_MARKDOWN_TAGS,
            ALLOWED_ATTR: ALLOWED_MARKDOWN_ATTRS,
            ADD_ATTR: ['target', 'rel', 'src', 'href', 'poster'],
            FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form', 'svg', 'video', 'audio', 'source', 'track', 'canvas', 'base', 'img'],
            KEEP_CONTENT: true,
        });
    }

    const DROP_SUBTREE_TAGS = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

    const ESCAPE_AS_TEXT_TAGS = /<(script|style|iframe|object|embed|link|meta|form|svg|math|video|audio|source|track|canvas|base|img)\b[^>]*>/gi;

    const SAFE_TAG = /<([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;

    const DANGEROUS_URL_PATTERN = /^\s*(javascript|vbscript|data|file):/i;

    const escapeHtmlText = (text: string): string =>
        text
            .replace(/&/g, '\x26amp;')
            .replace(/</g, '\x26lt;')
            .replace(/>/g, '\x26gt;')
            .replace(/"/g, '\x26quot;');

    return html
        .replace(DROP_SUBTREE_TAGS, '')
        .replace(ESCAPE_AS_TEXT_TAGS, (match) => escapeHtmlText(match))
        .replace(SAFE_TAG, (_match, tagName: string, attrs: string, selfClosing: string) => {
            const name = tagName.toLowerCase();
            if (ALLOWED_MARKDOWN_TAGS.includes(name)) {
                const cleaned = attrs
                    .replace(/\son[a-z][a-z0-9_]*\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
                    .replace(/\s(href|src|xlink:href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (attrMatch, _attrName: string, value: string) => {
                        const url = value.replace(/^["']|["']$/g, '');
                        return DANGEROUS_URL_PATTERN.test(url) ? '' : attrMatch;
                    })
                    .replace(/^\s+|\s+$/g, '');
                return `<${name}${cleaned ? ' ' + cleaned : ''}${selfClosing}>`;
            }
            return '';
        })
        .replace(/(href|src|xlink:href)\s*=\s*(['"]?)\s*(javascript|vbscript|data|file):/gi, '$1=$2');
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function splitInlinePattern(
    tree: Root,
    pattern: RegExp,
    toHtml: (content: string) => string
): void {
    visit(tree, 'text', (node, index, parent) => {
        if (index == null || !parent) return;

        pattern.lastIndex = 0;
        if (!pattern.test(node.value)) return;

        pattern.lastIndex = 0;
        const newNodes: PhrasingContent[] = [];
        let lastIndex = 0;
        let match: RegExpExecArray | null;

        while ((match = pattern.exec(node.value)) !== null) {
            if (match.index > lastIndex) {
                newNodes.push({ type: 'text', value: node.value.slice(lastIndex, match.index) });
            }
            newNodes.push({ type: 'html', value: toHtml(match[1]) });
            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < node.value.length) {
            newNodes.push({ type: 'text', value: node.value.slice(lastIndex) });
        }

        parent.children.splice(index, 1, ...newNodes);
    });
}

interface SpoilerFlowItem {
    kind: 'mark' | 'text' | 'inline';
    value?: string;
    node?: ElementContent;
}

function spoilerTokenize(children: ElementContent[]): SpoilerFlowItem[] {
    const items: SpoilerFlowItem[] = [];
    for (const child of children) {
        if (child.type === 'text' && typeof child.value === 'string') {
            const parts = child.value.split(/(\|\|)/);
            for (const part of parts) {
                if (part === '') continue;
                if (part === '||') items.push({ kind: 'mark' });
                else items.push({ kind: 'text', value: part });
            }
        } else {
            items.push({ kind: 'inline', node: child });
        }
    }
    return items;
}

function spoilerRebuild(items: SpoilerFlowItem[]): ElementContent[] {
    const out: ElementContent[] = [];
    let i = 0;
    while (i < items.length) {
        const item = items[i];
        if (item.kind === 'mark') {
            let j = i + 1;
            let hasContent = false;
            while (j < items.length && items[j].kind !== 'mark') {
                if (items[j].kind === 'inline' || (items[j].kind === 'text' && (items[j].value || '').trim() !== '')) {
                    hasContent = true;
                }
                j++;
            }
            if (hasContent && j < items.length) {
                const inner: ElementContent[] = items.slice(i + 1, j).map((it) => {
                    if (it.kind === 'inline') {
                        const node = it.node;
                        if (node && node.type === 'element' && SPOILER_DANGEROUS_TAGS.has(node.tagName)) {
                            return {
                                type: 'text',
                                value: toHtml(node as any, { characterReferences: { useNamedReferences: true } }),
                            };
                        }
                        return node!;
                    }
                    return { type: 'text', value: it.value || '' };
                });
                out.push({
                    type: 'element',
                    tagName: 'span',
                    properties: { className: ['spoiler'] },
                    children: inner,
                });
                i = j + 1;
                continue;
            }
            out.push({ type: 'text', value: '||' });
            i++;
        } else if (item.kind === 'text') {
            out.push({ type: 'text', value: item.value || '' });
            i++;
        } else {
            out.push(item.node!);
            i++;
        }
    }
    return out;
}

const SPOILER_SKIP_TAGS = new Set(['pre', 'code', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'script', 'style']);
const SPOILER_DANGEROUS_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form']);

const rehypeSpoiler: Plugin<[], HastRoot> = () => (tree) => {
    visit(tree, (node) => {
        if (typeof node !== 'object' || !('children' in node)) return;
        const container = node as { tagName?: string; children?: ElementContent[] };
        if (!Array.isArray(container.children)) return;
        if (container.tagName && SPOILER_SKIP_TAGS.has(container.tagName)) return;
        const tokens = spoilerTokenize(container.children);
        const rebuilt = spoilerRebuild(tokens);
        const changed =
            rebuilt.length !== container.children.length ||
            rebuilt.some((child, idx) => child !== container.children![idx]);
        if (changed) {
            container.children = rebuilt;
        }
    });
};

const remarkUnderline: Plugin<[], Root> = () => (tree) => {
    splitInlinePattern(tree, /\+\+([^+\n]+?)\+\+/g, (content) =>
        `<u>${escapeHtml(content)}</u>`
    );
};

const MENTION_PATTERN = /(^|[^\w@])@([A-Za-z0-9_]{3,32})\b/g;

function mentionToHtml(username: string): string {
    const safe = escapeHtml(username);
    return `<span class="mention" data-username="${safe}" data-prevent-menu>@${safe}</span>`;
}

const remarkMentions: Plugin<[], Root> = () => (tree) => {
    visit(tree, 'text', (node, index, parent) => {
        if (index == null || !parent) return;
        if (parent.type === 'link' || parent.type === 'linkReference') return;

        MENTION_PATTERN.lastIndex = 0;
        if (!MENTION_PATTERN.test(node.value)) return;

        MENTION_PATTERN.lastIndex = 0;
        const newNodes: PhrasingContent[] = [];
        let lastIndex = 0;
        let match: RegExpExecArray | null;

        while ((match = MENTION_PATTERN.exec(node.value)) !== null) {
            const prefix = match[1];
            const mentionStart = match.index + prefix.length;
            if (mentionStart > lastIndex) {
                newNodes.push({ type: 'text', value: node.value.slice(lastIndex, mentionStart) });
            }
            newNodes.push({ type: 'html', value: mentionToHtml(match[2]) });
            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < node.value.length) {
            newNodes.push({ type: 'text', value: node.value.slice(lastIndex) });
        }

        parent.children.splice(index, 1, ...newNodes);
    });
};

function getElementText(node: Element): string {
    return node.children
        .map((child) => {
            if (child.type === 'text') return (child).value;
            if (child.type === 'element') return getElementText(child);
            return '';
        })
        .join('');
}

const rehypeCustomCodeBlocks: Plugin<[], HastRoot> = () => (tree) => {
    visit(tree, 'element', (node, index, parent) => {
        if (index == null || !parent || node.tagName !== 'pre') return;

        const codeEl = node.children.at(0);
        if (!codeEl || codeEl.type !== 'element' || codeEl.tagName !== 'code') return;

        const className = codeEl.properties.className as unknown;
        let lang = '';

        if (Array.isArray(className)) {
            const langClass = className.find((item) => String(item).startsWith('language-'));
            if (langClass) lang = String(langClass).replace('language-', '');
        } else if (typeof className === 'string' && className.startsWith('language-')) {
            lang = className.replace('language-', '');
        }

        const content = getElementText(codeEl).replace(/\n$/, '');
        const lines = content.split('\n');
        let highlighted: string;
        let langDisplay = 'TEXT';

        if (lang && hljs.getLanguage(lang)) {
            try {
                highlighted = hljs.highlight(content, { language: lang, ignoreIllegals: true }).value;
                langDisplay = lang.toUpperCase();
            } catch {
                highlighted = hljs.highlightAuto(content).value;
            }
        } else {
            highlighted = hljs.highlightAuto(content).value;
        }

        const highlightedLines = highlighted.split('\n');
        let codeHtml = '';

        for (let i = 0; i < lines.length; i++) {
            const lineNumber = i + 1;
            const highlightedLine = highlightedLines[i] || '';
            codeHtml += `<div class="code-line"><span class="line-number">${lineNumber}</span><span class="line-content">${highlightedLine}</span></div>`;
        }

        parent.children[index] = {
            type: 'raw',
            value: `<div class="code-block"><div class="code-header">${langDisplay}</div><div class="code-content">${codeHtml}</div></div>`,
        };
    });
};

const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkUnderline)
    .use(remarkMentions)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeKatex)
    .use(rehypeSpoiler)
    .use(rehypeCustomCodeBlocks)
    .use(rehypeStringify, { allowDangerousHtml: true });

export function renderMarkdown(text: string): string {
    if (!text) return '';
    
    const escaped = escapeDangerousTagsInMarkdown(text);
    const normalized = normalizeMarkdown(escaped);
    return sanitizeHtml(processor.processSync(normalized).toString().trim());
}

function classNameOf(node: Element | HastText | ElementContent): string[] {
    if (node.type !== 'element') return [];
    const cn = node.properties.className as unknown;
    if (Array.isArray(cn)) return cn.map(String);
    if (typeof cn === 'string') return cn.split(/\s+/);
    return [];
}

function hasClass(node: Element | HastText | ElementContent, cls: string): boolean {
    return classNameOf(node).includes(cls);
}

function toInlineCode(children: ElementContent[]): Element {
    return {
        type: 'element',
        tagName: 'code',
        properties: {},
        children,
    } satisfies Element;
}

const INLINE_UNWRAP_TAGS = new Set(['p', 'blockquote', 'ul', 'ol', 'div']);
const INLINE_HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const INLINE_TABLE_WRAP_TAGS = new Set(['table', 'tbody', 'thead', 'tfoot']);

export const DEFAULT_MATH_PLACEHOLDER = 'Formula';

export interface InlineRenderOptions {
    mathPlaceholder?: string;
}

interface InlineCollapseOptions {
    mathPlaceholder: string;
}

const rehypeInlineCollapse: Plugin<[InlineCollapseOptions], HastRoot> = ({ mathPlaceholder }) => (tree) => {
    visit(tree, 'raw', (node, index, parent) => {
        if (index == null || !parent) return;
        const value = (node as { value?: unknown }).value;
        if (typeof value !== 'string' || !value.includes('class="code-block"')) return;

        const lines = value.match(/<span class="line-content">([\s\S]*?)<\/span><\/div>/g) ?? [];
        const plainText = lines
            .map((l) => l.replace(/^<span class="line-content">/, '').replace(/<\/span><\/div>$/, ''))
            .map((html) => html
                .replace(/<[^>]*>/g, '')
                .replace(/&/g, '&')
                .replace(/</g, '<')
                .replace(/>/g, '>')
                .replace(/"/g, '"')
                .replace(/'/g, "'")
            )
            .join('');

        parent.children.splice(index, 1, toInlineCode([{ type: 'text', value: plainText }]));
    });

    const visitNode = (node: Element, parent: HastRoot | Element, index: number): void => {
        const children = node.children;

        for (let i = 0; i < children.length; i++) {
            const child = children[i];
            if (child.type === 'element') {
                visitNode(child, node, i);
            }
        }

        const current = node.children;
        const tag = node.tagName;
        const replaceWith = (nodes: ElementContent[]): void => {
            if (index >= 0 && index < parent.children.length) {
                parent.children.splice(index, 1, ...nodes);
            }
        };

        if (tag === 'li') {
            node.children = current.filter((child) => {
                if (child.type !== 'element') return true;
                const el = child;
                if (el.tagName !== 'input') return true;
                const type = String(el.properties.type ?? '');
                return !(type === 'checkbox' || hasClass(el, 'task-list-item-checkbox'));
            });
            return;
        }

        if (tag === 'tr') {
            const cells = current.filter(
                (child): child is Element =>
                    child.type === 'element' && (child.tagName === 'td' || child.tagName === 'th')
            );
            const rendered = cells.flatMap((cell) => cell.children);
            replaceWith([...rendered, { type: 'text', value: ' | ' }]);
            return;
        }

        if (INLINE_TABLE_WRAP_TAGS.has(tag)) {
            replaceWith(current);
            return;
        }

        if (tag === 'div' && hasClass(node, 'code-block')) {
            const contentDiv = current.find(
                (child): child is Element => child.type === 'element' && hasClass(child, 'code-content')
            );
            const lines = contentDiv?.children.filter(
                (child): child is Element => child.type === 'element' && hasClass(child, 'code-line')
            );
            const codeText = lines
                ? lines.flatMap((line) =>
                    line.children.filter(
                        (child): child is Element => child.type === 'element' && hasClass(child, 'line-content')
                    ).flatMap((span) => span.children)
                )
                : [];
            replaceWith([toInlineCode(codeText)]);
            return;
        }

        if (tag === 'pre') {
            const codeEl = current.find(
                (child): child is Element => child.type === 'element' && child.tagName === 'code'
            );
            replaceWith([toInlineCode(codeEl?.children ?? [])]);
            return;
        }

        if (tag === 'hr') {
            replaceWith([{ type: 'text', value: '———' }]);
            return;
        }

        if (hasClass(node, 'katex-display')) {
            replaceWith([{ type: 'text', value: mathPlaceholder }]);
            return;
        }

        if (tag === 'a') {
            replaceWith(current);
            return;
        }

        if (INLINE_HEADING_TAGS.has(tag)) {
            replaceWith([...current, { type: 'text', value: ' ' }]);
            return;
        }

        if (INLINE_UNWRAP_TAGS.has(tag)) {
            replaceWith(current);
        }
    };

    const rootChildren = tree.children;
    for (let i = 0; i < rootChildren.length; i++) {
        const child = rootChildren[i];
        if (child.type === 'element') {
            visitNode(child, tree, i);
        }
    }
};

function buildInlineProcessor(mathPlaceholder: string) {
    return unified()
        .use(remarkParse)
        .use(remarkGfm)
        .use(remarkMath)
        .use(remarkUnderline)
        .use(remarkMentions)
        .use(remarkRehype, { allowDangerousHtml: true })
        .use(rehypeRaw)
        .use(rehypeKatex)
        .use(rehypeSpoiler)
        .use(rehypeCustomCodeBlocks)
        .use(rehypeInlineCollapse, { mathPlaceholder })
        .use(rehypeStringify, { allowDangerousHtml: true })
        .freeze();
}

const inlineProcessors = new Map<string, ReturnType<typeof buildInlineProcessor>>();

function getInlineProcessor(mathPlaceholder: string) {
    let processor = inlineProcessors.get(mathPlaceholder);
    if (!processor) {
        processor = buildInlineProcessor(mathPlaceholder);
        inlineProcessors.set(mathPlaceholder, processor);
    }
    return processor;
}

export function renderMarkdownInline(
    text: string,
    options: InlineRenderOptions = {}
): string {
    if (!text) return '';

    const mathPlaceholder = options.mathPlaceholder ?? DEFAULT_MATH_PLACEHOLDER;
    const escaped = escapeDangerousTagsInMarkdown(text);
    const normalized = normalizeMarkdown(escaped);
    return sanitizeHtml(getInlineProcessor(mathPlaceholder).processSync(normalized).toString().trim());
}

export function normalizeMarkdown(text: string): string {
    if (!text) return text;

    const lines = text.split('\n');
    const newLines: string[] = [];
    let inCodeBlock = false;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!inCodeBlock) {
            if (trimmed.startsWith('```')) {
                inCodeBlock = true;
                newLines.push(line);
            } else {
                newLines.push(line);
            }
        } else {
            if (trimmed === '```') {
                inCodeBlock = false;
                newLines.push(line);
                if (i + 1 < lines.length && lines[i + 1].trim().startsWith('```')) {
                    newLines.push('');
                }
            } else if (line.includes('```')) {
                const idx = line.indexOf('```');
                const before = line.substring(0, idx);
                const after = line.substring(idx + 3);

                if (before.length > 0) {
                    newLines.push(before);
                }

                newLines.push('```');
                inCodeBlock = false;

                const afterTrimmed = after.trimStart();
                if (afterTrimmed.startsWith('```')) {
                    newLines.push('');
                    newLines.push(afterTrimmed);
                    inCodeBlock = true;
                } else if (afterTrimmed.length > 0) {
                    newLines.push(afterTrimmed);
                }

                if (i + 1 < lines.length && lines[i + 1].trim().startsWith('```')) {
                    const last = newLines[newLines.length - 1];
                    if (last !== '' && !last.trim().startsWith('```')) {
                        newLines.push('');
                    }
                }
            } else {
                newLines.push(line);
            }
        }
    }

    const result: string[] = [];
    for (let i = 0; i < newLines.length; i++) {
        result.push(newLines[i]);
        if (i < newLines.length - 1) {
            const current = newLines[i].trim();
            const next = newLines[i + 1].trim();
            if (current === '```' && next.startsWith('```') && newLines[i + 1] !== '') {
                result.push('');
            }
        }
    }

    return result.join('\n');
}