import { writable, get } from 'svelte/store';
import { config, saveConfigToStorage, parseEnvServers } from '$lib/config';

export interface ServerProfile {
	id: string;
	name: string;
	secure: boolean;
	host: string;
	port: number;
}

type ServerSpec = Omit<ServerProfile, 'id' | 'name'> & { name?: string };

interface ServersState {
	profiles: ServerProfile[];
	activeId: string | null;
}

const SERVERS_KEY = 'pigeon_servers';
const SESSION_PREFIX = 'pigeon_session:';
const TOKEN_OWNER_KEY = 'pigeon_token_owner';
const TOKEN_KEYS = ['access_token', 'refresh_token', 'last_token_update', 'token_expiry'];

function newId(): string {
	if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
		return crypto.randomUUID();
	}
	return `srv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function toProfile(spec: ServerSpec): ServerProfile {
	return {
		id: newId(),
		name: spec.name?.trim() || spec.host,
		secure: spec.secure,
		host: spec.host,
		port: spec.port
	};
}

function sameServer(
	a: { secure: boolean; host: string; port: number },
	b: { secure: boolean; host: string; port: number }
): boolean {
	return a.secure === b.secure && a.host === b.host && a.port === b.port;
}

function isValidProfile(p: unknown): p is ServerProfile {
	if (!p || typeof p !== 'object') return false;
	const e = p as Record<string, unknown>;
	return (
		typeof e.id === 'string' &&
		typeof e.name === 'string' &&
		typeof e.secure === 'boolean' &&
		typeof e.host === 'string' &&
		e.host.length > 0 &&
		typeof e.port === 'number' &&
		Number.isInteger(e.port) &&
		e.port >= 1 &&
		e.port <= 65535
	);
}

function seedState(): ServersState {
	const specs = parseEnvServers();
	const current = get(config).server;
	if (specs.length === 0) {
		const p = toProfile({
			name: current.host,
			secure: current.secure,
			host: current.host,
			port: current.port
		});
		return { profiles: [p], activeId: p.id };
	}

	const profiles = specs.map(toProfile);
	const match = profiles.find((p) => sameServer(p, current));
	if (match) return { profiles, activeId: match.id };

	const migrated = toProfile({
		name: current.host,
		secure: current.secure,
		host: current.host,
		port: current.port
	});
	profiles.push(migrated);
	return { profiles, activeId: migrated.id };
}

function loadState(): { state: ServersState; seeded: boolean } {
	if (typeof window === 'undefined') {
		return { state: { profiles: [], activeId: null }, seeded: false };
	}
	try {
		const raw = localStorage.getItem(SERVERS_KEY);
		if (raw) {
			const parsed = JSON.parse(raw);
			const profiles: ServerProfile[] = Array.isArray(parsed?.profiles)
				? parsed.profiles.filter(isValidProfile)
				: [];
			const activeId =
				typeof parsed?.activeId === 'string' && profiles.some((p) => p.id === parsed.activeId)
					? parsed.activeId
					: (profiles[0]?.id ?? null);
			return { state: { profiles, activeId }, seeded: false };
		}
	} catch (error) {
		console.warn('Failed to load server profiles:', error);
	}
	return { state: seedState(), seeded: true };
}

const initial = loadState();
export const servers = writable<ServersState>(initial.state);
const seededFresh = initial.seeded;
let sessionRestoredFor: string | null = null;
let initialized = false;

function persistServers(): void {
	if (typeof window === 'undefined') return;
	try {
		localStorage.setItem(SERVERS_KEY, JSON.stringify(get(servers)));
	} catch (error) {
		console.warn('Failed to save server profiles:', error);
	}
}

function applyServerToConfig(profile: ServerProfile): void {
	config.update((c) => ({
		...c,
		server: { ...c.server, secure: profile.secure, host: profile.host, port: profile.port }
	}));
}

export function applyActiveProfile(): void {
	const state = get(servers);
	const active = state.profiles.find((p) => p.id === state.activeId) ?? state.profiles.at(0);
	if (active) applyServerToConfig(active);
}

export function getActiveServerId(): string | null {
	return get(servers).activeId;
}

export function getActiveProfile(): ServerProfile | null {
	const state = get(servers);
	return state.profiles.find((p) => p.id === state.activeId) ?? state.profiles.at(0) ?? null;
}

export function initServers(): void {
	if (initialized || typeof window === 'undefined') return;
	initialized = true;
	if (seededFresh) {
		persistServers();
	}
	applyActiveProfile();
}

initServers();

export function addServer(input: { name?: string; secure: boolean; host: string; port: number }): ServerProfile {
	const profile = toProfile(input);
	servers.update((s) => ({ ...s, profiles: [...s.profiles, profile] }));
	persistServers();
	return profile;
}

export function updateServer(
	id: string,
	patch: { name?: string; secure?: boolean; host?: string; port?: number }
): void {
	const isActive = get(servers).activeId === id;
	const connectionChanged =
		patch.secure !== undefined || patch.host !== undefined || patch.port !== undefined;

	servers.update((s) => ({
		...s,
		profiles: s.profiles.map((p) =>
			p.id === id
				? {
						...p,
						secure: patch.secure ?? p.secure,
						host: patch.host ?? p.host,
						port: patch.port ?? p.port,
						name: patch.name !== undefined ? patch.name.trim() || p.name : p.name
					}
				: p
		)
	}));
	persistServers();

	if (isActive) {
		applyActiveProfile();
		const updated = get(servers).profiles.find((p) => p.id === id);
		if (connectionChanged && updated) {
			saveConfigToStorage();
			void syncConfigDraftServerFields(updated);
			void restartSessionOnCurrentServer().catch((error) =>
				console.error('Failed to restart session after server edit:', error)
			);
		}
	}
}

export function removeServer(id: string): void {
	const wasActive = get(servers).activeId === id;
	clearSessionSnapshot(id);
	servers.update((s) => {
		const profiles = s.profiles.filter((p) => p.id !== id);
		return {
			profiles,
			activeId: s.activeId === id ? (profiles[0]?.id ?? null) : s.activeId
		};
	});
	persistServers();
	applyActiveProfile();

	if (wasActive) {
		const next = getActiveProfile();
		saveConfigToStorage();
		if (next) void syncConfigDraftServerFields(next);
		void restartSessionOnCurrentServer().catch((error) =>
			console.error('Failed to restart session after server removal:', error)
		);
	}
}

function readGlobalTokens(): Record<string, string> {
	const data: Record<string, string> = {};
	for (const key of TOKEN_KEYS) {
		const value = localStorage.getItem(key);
		if (value !== null) data[key] = value;
	}
	return data;
}

function hasStoredTokens(): boolean {
	return TOKEN_KEYS.some((key) => localStorage.getItem(key) !== null);
}

function clearGlobalTokens(): void {
	for (const key of TOKEN_KEYS) {
		localStorage.removeItem(key);
	}
}

function sessionKey(id: string): string {
	return `${SESSION_PREFIX}${id}`;
}

function snapshotSession(id: string | null): void {
	if (!id || typeof window === 'undefined') return;
	const data = readGlobalTokens();
	if (Object.keys(data).length > 0) {
		localStorage.setItem(sessionKey(id), JSON.stringify(data));
	} else {
		localStorage.removeItem(sessionKey(id));
	}
}

function hasSessionSnapshot(id: string): boolean {
	return localStorage.getItem(sessionKey(id)) !== null;
}

function restoreSession(id: string): void {
	const raw = localStorage.getItem(sessionKey(id));
	clearGlobalTokens();
	if (raw) {
		try {
			const data = JSON.parse(raw) as Record<string, unknown>;
			for (const key of TOKEN_KEYS) {
				const value = data[key];
				if (typeof value === 'string') localStorage.setItem(key, value);
			}
		} catch (error) {
			console.warn('Failed to restore session:', error);
		}
	}
	localStorage.removeItem(sessionKey(id));
}

export function clearSessionSnapshot(id: string | null): void {
	if (!id || typeof window === 'undefined') return;
	localStorage.removeItem(sessionKey(id));
}

export function clearActiveSessionSnapshot(): void {
	clearSessionSnapshot(getActiveServerId());
}

export function restoreActiveSession(): void {
	if (typeof window === 'undefined') return;
	const id = get(servers).activeId;
	if (!id || sessionRestoredFor === id) return;
	sessionRestoredFor = id;

	const owner = localStorage.getItem(TOKEN_OWNER_KEY);
	if (owner === id) return;
	if (owner === null) {
		localStorage.setItem(TOKEN_OWNER_KEY, id);
		return;
	}

	restoreSession(id);
	localStorage.setItem(TOKEN_OWNER_KEY, id);
}

async function restartSessionOnCurrentServer(): Promise<void> {
	const { wsService } = await import('$lib/ws-service');
	const { session } = await import('$lib/session');
	const { queryClient } = await import('$lib/query');
	const { stopQueryPersistence, setupQueryPersistence } = await import('$lib/query-persist');

	stopQueryPersistence();
	wsService.disconnect();
	session.prepareForServerSwitch();
	queryClient.clear();

	await setupQueryPersistence(queryClient);
	await session.checkAuthState();
}

async function syncConfigDraftServerFields(profile: ServerProfile): Promise<void> {
	const { configDraft, updateConfigDraft } = await import('$lib/stores/configDraft');
	if (!get(configDraft)) return;
	updateConfigDraft('server.secure', profile.secure);
	updateConfigDraft('server.host', profile.host);
	updateConfigDraft('server.port', profile.port);
}

export async function switchServer(id: string): Promise<boolean> {
	const state = get(servers);
	const target = state.profiles.find((p) => p.id === id);
	if (!target || !state.activeId || id === state.activeId || typeof window === 'undefined') {
		return false;
	}

	snapshotSession(state.activeId);

	const { wsService } = await import('$lib/ws-service');
	const { session } = await import('$lib/session');
	const { queryClient } = await import('$lib/query');
	const { stopQueryPersistence, setupQueryPersistence } = await import('$lib/query-persist');
	const { refreshTokens } = await import('$lib/stores/auth');

	stopQueryPersistence();
	wsService.disconnect();
	session.prepareForServerSwitch();
	queryClient.clear();

	servers.update((s) => ({ ...s, activeId: id }));
	persistServers();
	applyServerToConfig(target);
	saveConfigToStorage();
	await syncConfigDraftServerFields(target);

	const hadStoredTokens = hasStoredTokens();
	if (hadStoredTokens) {
		let result: 'ok' | 'network' | 'invalid' | 'missing' | 'error' = 'error';
		try {
			result = await refreshTokens();
		} catch (error) {
			console.warn('Cross-server token carry-over failed:', error);
		}
		if (result === 'ok') {
			clearSessionSnapshot(id);
		} else if (result === 'network' || result === 'missing') {
			if (hasSessionSnapshot(id)) {
				restoreSession(id);
			}
		} else if (hasSessionSnapshot(id)) {
			restoreSession(id);
		} else {
			clearGlobalTokens();
		}
	} else if (hasSessionSnapshot(id)) {
		restoreSession(id);
	} else {
		clearGlobalTokens();
	}

	sessionRestoredFor = id;
	localStorage.setItem(TOKEN_OWNER_KEY, id);

	await setupQueryPersistence(queryClient);
	await session.checkAuthState();
	return true;
}

export function serverToJson(profile: ServerProfile): string {
	return JSON.stringify(
		{
			type: 'pigeon-server',
			v: 1,
			name: profile.name,
			secure: profile.secure,
			host: profile.host,
			port: profile.port
		},
		null,
		2
	);
}

export interface ServerImportResult {
	added: number;
	skipped: number;
	error?: string;
}

function normalizeImportEntry(entry: unknown): { name?: string; secure: boolean; host: string; port: number } | null {
	if (!entry || typeof entry !== 'object') return null;
	const e = entry as Record<string, unknown>;
	const host = typeof e.host === 'string' ? e.host.trim() : '';
	const port = typeof e.port === 'number' ? e.port : Number(e.port);
	if (!host || host.includes('://') || !Number.isInteger(port) || port < 1 || port > 65535) {
		return null;
	}
	const name = typeof e.name === 'string' ? e.name.trim() : '';
	return {
		name: name || undefined,
		secure: e.secure === true || e.secure === 'true',
		host,
		port
	};
}

export function importServersJson(text: string): ServerImportResult {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { added: 0, skipped: 0, error: 'invalid_json' };
	}
	const entries = Array.isArray(parsed) ? parsed : [parsed];
	const specs = entries.map(normalizeImportEntry).filter((s) => s !== null);
	if (specs.length === 0) {
		return { added: 0, skipped: entries.length, error: 'no_valid_servers' };
	}

	const state = get(servers);
	let added = 0;
	let skipped = entries.length - specs.length;
	const profiles = [...state.profiles];
	for (const spec of specs) {
		const profile = toProfile(spec);
		if (profiles.some((p) => sameServer(p, profile))) {
			skipped++;
			continue;
		}
		profiles.push(profile);
		added++;
	}
	servers.set({ ...state, profiles });
	persistServers();
	return { added, skipped };
}
