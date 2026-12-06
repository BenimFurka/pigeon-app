import { createClientConfig, registerClientConfig } from '@pigeon/shared/config';
import {
	config as sharedConfig,
	loadConfigFromStorage,
	saveConfigToStorage,
	resetConfig,
	getServerUrl,
	getWebSocketUrl,
	getApiUrl
} from '@pigeon/shared/config';

export interface EnvServerSpec {
	name?: string;
	secure: boolean;
	host: string;
	port: number;
}

function parseSecureEnv(raw: string | undefined): boolean | undefined {
	if (raw === 'true') return true;
	if (raw === 'false') return false;
	return undefined;
}

function normalizeEnvServer(entry: unknown): EnvServerSpec | null {
	if (!entry || typeof entry !== 'object') return null;
	const e = entry as Record<string, unknown>;
	const host = typeof e.host === 'string' ? e.host.trim() : '';
	const port = typeof e.port === 'number' ? e.port : Number(e.port);
	if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
	const name = typeof e.name === 'string' ? e.name.trim() : '';
	return {
		name: name || undefined,
		secure: e.secure === true || e.secure === 'true',
		host,
		port
	};
}

export function parseEnvServers(): EnvServerSpec[] {
	const raw = import.meta.env.VITE_SERVERS;
	if (raw) {
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) {
				const servers = parsed
					.map(normalizeEnvServer)
					.filter((s): s is EnvServerSpec => s !== null);
				if (servers.length > 0) return servers;
			}
		} catch (error) {
			console.warn('Failed to parse VITE_SERVERS:', error);
		}
	}

	const host = import.meta.env.VITE_DEFAULT_SERVER_HOST;
	if (host) {
		const locationSecure =
			typeof window !== 'undefined' && window.location.protocol === 'https:';
		const secure = parseSecureEnv(import.meta.env.VITE_DEFAULT_SERVER_SECURE) ?? locationSecure;
		const portEnv = import.meta.env.VITE_DEFAULT_SERVER_PORT;
		const port = portEnv ? Number(portEnv) : secure ? 7443 : 8443;
		return [{ secure, host, port }];
	}

	return [];
}

const envServers = parseEnvServers();
const hasWindow = typeof window !== 'undefined';
const locationSecure = hasWindow && window.location.protocol === 'https:';
const primary = envServers[0] ?? {
	secure: locationSecure,
	host: hasWindow ? window.location.hostname : 'localhost',
	port: locationSecure ? 7443 : 8443
};

const instance = createClientConfig(
	{ secure: primary.secure, host: primary.host, port: primary.port },
	{ version: '1.9.0' }
);
registerClientConfig(instance);

export { sharedConfig as config, loadConfigFromStorage, saveConfigToStorage, resetConfig, getServerUrl, getWebSocketUrl, getApiUrl };

export default {
	subscribe: sharedConfig.subscribe,
	set: sharedConfig.set,
	update: sharedConfig.update
};
