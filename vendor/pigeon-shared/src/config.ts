import { writable, get, type Writable } from 'svelte/store';
import type { HourCyclePreference } from './i18n/schema';

export interface ServerDefaults {
    secure: boolean;
    host: string;
    port: number;
}

export interface ClientConfigMeta {
    version?: string;
    defaultLanguage?: string;
}

export interface ClientConfigShape {
    server: {
        secure: boolean;
        host: string;
        port: number;
        apiPath: string;
        apiVer: string;
    };
    websocket: {
        reconnectDelay: number;
    };
    app: {
        defaultLanguage: string;
        timeFormat: HourCyclePreference;
        version: string;
        notifications: {
            enabled: boolean;
            sound: boolean;
        };
        experimental: {
            enableFullEditor: boolean;
            advancedAppearance: boolean;
        };
    };
}

export interface ClientConfig {
    config: Writable<ClientConfigShape>;
    loadConfigFromStorage(): void;
    saveConfigToStorage(): void;
    resetConfig(): void;
    getServerUrl(): string;
    getWebSocketUrl(): string;
    getApiUrl(endpoint?: string): string;
}

export function createClientConfig(serverDefaults: ServerDefaults, meta: ClientConfigMeta = {}): ClientConfig {
    const initialConfig: ClientConfigShape = {
        server: {
            ...serverDefaults,
            apiPath: '/api',
            apiVer: 'v1'
        },

        websocket: {
            reconnectDelay: 3000,
        },

        app: {
            defaultLanguage: meta.defaultLanguage ?? 'en',
            timeFormat: 'auto',
            version: meta.version ?? '0.0.0',
            notifications: {
                enabled: true,
                sound: true
            },
            experimental: {
                enableFullEditor: true,
                advancedAppearance: false
            }
        }
    };

    const config: Writable<ClientConfigShape> = writable(initialConfig);

    const STORAGE_KEY = 'app-config';

    function loadConfigFromStorage(): void {
        if (typeof window === 'undefined') return;
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (!parsed.app?.notifications) {
                    localStorage.removeItem(STORAGE_KEY);
                    config.set(initialConfig);
                    return;
                }

                config.set({
                    server: { ...initialConfig.server, ...parsed.server },
                    websocket: { ...initialConfig.websocket, ...parsed.websocket },
                    app: { ...initialConfig.app, ...parsed.app }
                });
            }
        } catch (error) {
            console.warn('Failed to load config from storage:', error);
        }
    }

    function saveConfigToStorage(): void {
        if (typeof window === 'undefined') return;
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(get(config)));
        } catch (error) {
            console.warn('Failed to save config to storage:', error);
        }
    }

    function resetConfig(): void {
        config.set(initialConfig);
        if (typeof window !== 'undefined') {
            localStorage.removeItem(STORAGE_KEY);
        }
    }

    const getServerUrl = () => {
        const currentConfig = get(config);
        const protocol = currentConfig.server.secure ? 'https' : 'http';
        return `${protocol}://${currentConfig.server.host}:${currentConfig.server.port}`;
    };

    const getWebSocketUrl = (): string => {
        const currentConfig = get(config);
        const protocol = currentConfig.server.secure ? 'wss' : 'ws';
        return `${protocol}://${currentConfig.server.host}:${currentConfig.server.port}${currentConfig.server.apiPath}/${currentConfig.server.apiVer}/ws`;
    };

    const getApiUrl = (endpoint = '') => {
        const baseUrl = getServerUrl();
        const currentConfig = get(config);
        const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        return `${baseUrl}${currentConfig.server.apiPath}/${currentConfig.server.apiVer}${normalizedEndpoint}`;
    };

    loadConfigFromStorage();

    return {
        config,
        loadConfigFromStorage,
        saveConfigToStorage,
        resetConfig,
        getServerUrl,
        getWebSocketUrl,
        getApiUrl
    };
}

function defaultServerDefaults(): ServerDefaults {
    if (typeof window === 'undefined') {
        return { secure: false, host: 'localhost', port: 80 };
    }
    const secure = window.location.protocol === 'https:';
    const port = Number(window.location.port) || (secure ? 443 : 80);
    return { secure, host: window.location.hostname, port };
}

let active: ClientConfig | null = null;

export function registerClientConfig(instance: ClientConfig): void {
    active = instance;
}

function activeConfig(): ClientConfig {
    if (!active) {
        active = createClientConfig(defaultServerDefaults());
    }
    return active;
}

export function loadConfigFromStorage(): void {
    activeConfig().loadConfigFromStorage();
}

export function saveConfigToStorage(): void {
    activeConfig().saveConfigToStorage();
}

export function resetConfig(): void {
    activeConfig().resetConfig();
}

export function getServerUrl(): string {
    return activeConfig().getServerUrl();
}

export function getWebSocketUrl(): string {
    return activeConfig().getWebSocketUrl();
}

export function getApiUrl(endpoint = ''): string {
    return activeConfig().getApiUrl(endpoint);
}

export const config: Writable<ClientConfigShape> = {
    subscribe: (run, invalidate) => activeConfig().config.subscribe(run, invalidate),
    set: (value) => activeConfig().config.set(value),
    update: (updater) => activeConfig().config.update(updater)
};
