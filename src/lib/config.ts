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

const defaultHost = (import.meta.env.VITE_DEFAULT_SERVER_HOST) || window.location.hostname;
const defaultSecure = (import.meta.env.VITE_DEFAULT_SERVER_SECURE) === 'true'
  ? true
  : (import.meta.env.VITE_DEFAULT_SERVER_SECURE) === 'false'
    ? false
    : window.location.protocol === 'https:';
const defaultPort = (import.meta.env.VITE_DEFAULT_SERVER_PORT)
  ? Number(import.meta.env.VITE_DEFAULT_SERVER_PORT)
  : (defaultSecure ? 7443 : 8443);

const instance = createClientConfig(
	{ secure: defaultSecure, host: defaultHost, port: defaultPort },
	{ version: '1.9.0' }
);
registerClientConfig(instance);

export { sharedConfig as config, loadConfigFromStorage, saveConfigToStorage, resetConfig, getServerUrl, getWebSocketUrl, getApiUrl };

export default {
	subscribe: sharedConfig.subscribe,
	set: sharedConfig.set,
	update: sharedConfig.update
};
