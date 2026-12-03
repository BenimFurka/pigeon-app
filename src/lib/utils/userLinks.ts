const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,32}$/;

export function isValidUsername(value: string): boolean {
    return USERNAME_PATTERN.test(value.trim());
}

export function buildUserLink(username: string, webBaseUrl: string): string {
    const base = webBaseUrl.replace(/\/+$/, '');
    return `${base}/u/${encodeURIComponent(username.trim())}`;
}

export function extractUsernameParam(search: string): string | null {
    const params = new URLSearchParams(search);
    const raw = params.get('u') || params.get('user') || '';
    const value = raw.trim();
    return isValidUsername(value) ? value : null;
}

export function extractUsernameFromPath(pathname: string): string | null {
    const match = pathname.match(/^(?:\/web)?\/u\/([A-Za-z0-9_]{3,32})\/?$/);
    return match ? match[1] : null;
}
