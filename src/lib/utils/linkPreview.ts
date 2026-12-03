const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/;

function stripCode(text: string): string {
    return text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`[^`\n]*`/g, ' ');
}

export function extractFirstLink(text: string | null | undefined): string | null {
    if (!text) return null;

    const matches = stripCode(text).match(URL_PATTERN);
    if (!matches) return null;

    for (const match of matches) {
        const candidate = match.replace(TRAILING_PUNCTUATION, '');
        if (!candidate) continue;

        try {
            const url = new URL(candidate);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
            if (url.searchParams.has('invite')) continue;
            return url.toString();
        } catch { }
    }

    return null;
}

export function displayHost(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
        return url;
    }
}
