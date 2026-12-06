import { get, writable, derived, type Readable, type Writable } from 'svelte/store';
import { config as configStore, saveConfigToStorage, resetConfig } from '$lib/config';
import { applyActiveProfile } from '$lib/stores/servers';
import { changeLocale } from '$lib/i18n';

type Unwrap<T> = T extends Writable<infer U> ? U : never;
export type AppConfig = Unwrap<typeof configStore>;

const HOST_PATTERN =
    /^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$|^localhost$|^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

export function validateHost(host: string): boolean {
    return Boolean(host) && HOST_PATTERN.test(host);
}

export function validatePort(port: number): boolean {
    return port > 0 && port <= 65535;
}

export function clampPort(value: string): number {
    const port = parseInt(value, 10);
    return Number.isNaN(port) ? 80 : Math.min(Math.max(port, 1), 65535);
}

export function buildServerUrl(conf: AppConfig): string {
    const protocol = conf.server.secure ? 'https' : 'http';
    return `${protocol}://${conf.server.host}:${conf.server.port}`;
}

export function buildWebSocketUrl(conf: AppConfig): string {
    const protocol = conf.server.secure ? 'wss' : 'ws';
    return `${protocol}://${conf.server.host}:${conf.server.port}${conf.server.apiPath}/${conf.server.apiVer}/ws`;
}

export const configDraft = writable<AppConfig | null>(null);

export const isConfigDraftDirty: Readable<boolean> = derived(
    [configDraft, configStore],
    ([$draft, $saved]) => ($draft ? JSON.stringify($draft) !== JSON.stringify($saved) : false)
);

export function resetConfigDraft(): void {
    configDraft.set(structuredClone(get(configStore)));
}

export function resetConfigDraftToDefaults(): void {
    resetConfig();
    applyActiveProfile();
    configDraft.set(structuredClone(get(configStore)));
}

export function commitConfigDraft(): boolean {
    const draft = get(configDraft);
    if (!draft) return false;

    const serverChanged =
        draft.server.host !== get(configStore).server.host ||
        draft.server.port !== get(configStore).server.port ||
        draft.server.secure !== get(configStore).server.secure ||
        draft.server.apiPath !== get(configStore).server.apiPath ||
        draft.server.apiVer !== get(configStore).server.apiVer;

    configStore.set(draft);
    saveConfigToStorage();
    return serverChanged;
}

type FieldPath = string;

export function updateConfigDraft(path: FieldPath, value: unknown): void {
    const draft = get(configDraft);
    if (!draft) return;

    const keys = path.split('.');
    const clone = structuredClone(draft);
    let cursor: Record<string, unknown> = clone as unknown as Record<string, unknown>;
    for (let i = 0; i < keys.length - 1; i++) {
        const key = keys[i];
        if (typeof cursor[key] !== 'object' || cursor[key] === null) return;
        cursor = cursor[key] as Record<string, unknown>;
    }
    cursor[keys[keys.length - 1]] = value;
    configDraft.set(clone);

    if (path === 'app.defaultLanguage' && typeof value === 'string') {
        changeLocale(value);
    }
}