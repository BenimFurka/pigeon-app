import { get } from 'svelte/store';
import { t } from 'svelte-i18n';

export interface ErrorLike {
    key?: string;
    values?: Record<string, string | number>;
    message?: string;
}

function translateKey(key: string, values?: Record<string, string | number>): string | null {
    const id = `errors.${key}`;
    const text = get(t)(`errors.${key}`, { values });
    return text && text !== id ? text : null;
}

export function errorKeyText(
    key: string | null | undefined,
    fallback?: string | null,
    values?: Record<string, string | number>
): string {
    if (key) {
        const text = translateKey(key, values);
        if (text) return text;
    }
    return fallback ?? '';
}

export function describeError(err: unknown, fallback = 'Unknown error'): string {
    if (err instanceof Error) return err.message;
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object') {
        const message = (err as { message?: unknown }).message;
        if (typeof message === 'string' && message) return message;
        try {
            return JSON.stringify(err);
        } catch {
            return fallback;
        }
    }
    return err == null ? fallback : String(err);
}

export function apiErrorText(err: unknown, fallbackId?: string): string {
    const e = err as ErrorLike | null | undefined;
    if (e?.key) {
        const text = translateKey(e.key, e.values);
        if (text) return text;
    }
    if (e?.message) return e.message;
    return fallbackId ? get(t)(fallbackId) : '';
}
