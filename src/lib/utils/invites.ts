const INVITE_CODE_LENGTH = 10;

const CODE_PATTERN = `[A-Za-z0-9]{${INVITE_CODE_LENGTH}}`;

const INVITE_QUERY_PATTERN = new RegExp(`[?&]invite=(${CODE_PATTERN})(?![A-Za-z0-9])`);
const BARE_CODE_PATTERN = new RegExp(`^(${CODE_PATTERN})$`);

export function isValidInviteCode(value: string): boolean {
    return BARE_CODE_PATTERN.test(value.trim());
}

export function extractInviteCode(input: string): string | null {
    const value = input.trim();
    if (!value) return null;

    const fromQuery = value.match(INVITE_QUERY_PATTERN);
    if (fromQuery) return fromQuery[1];

    if (isValidInviteCode(value)) return value;

    const loose = value.match(new RegExp(`\\b(${CODE_PATTERN})\\b`));
    return loose ? loose[1] : null;
}

export function findInviteCodeInText(text: string | null | undefined): string | null {
    if (!text) return null;
    const match = text.match(INVITE_QUERY_PATTERN);
    return match ? match[1] : null;
}

export function buildInviteLink(code: string, webBaseUrl: string): string {
    const base = webBaseUrl.replace(/\/+$/, '');
    return `${base}/?invite=${encodeURIComponent(code.trim())}`;
}

export function takeInviteFromUrl(): string {
    if (typeof window === 'undefined') return '';

    const code = extractInviteCode(new URLSearchParams(window.location.search).get('invite') || '');
    if (!code) return '';

    clearInviteFromUrl();
    return code;
}

export function clearInviteFromUrl() {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
}