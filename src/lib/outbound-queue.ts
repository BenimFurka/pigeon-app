import { getActiveServerId } from '$lib/stores/servers';
import type { MessageMedia, PendingAttachment } from '$lib/types/models';

export type OutboundStatus = 'queued' | 'sending' | 'sent' | 'failed';

export interface OutboundEntry {
    clientId: string;
    serverId: string | null;
    chatId: number;
    content: string;
    replyTo?: number;
    pending: PendingAttachment[];
    pendingUploaded?: boolean;
    extraMedia?: MessageMedia[];
    serverMedia?: MessageMedia[];
    status: OutboundStatus;
    error?: string | null;
    createdAt: number;
}

interface StoredEntry {
    clientId: string;
    chatId: number;
    content: string;
    replyTo?: number;
    createdAt: number;
    status: 'queued' | 'failed';
    error?: string | null;
}

type StoredMap = Record<string, StoredEntry[]>;

const STORAGE_KEY = 'pigeon_outbound_queue_v1';
const OWNER_KEY = 'pigeon_outbound_queue_owner_v1';

const entries = new Map<string, OutboundEntry>();
const loadedServers = new Set<string>();
const confirmedListeners = new Set<(entry: OutboundEntry) => void>();

function serverKey(serverId: string | null): string {
    return serverId ?? 'default';
}

function readStorage(): StoredMap {
    if (typeof localStorage === 'undefined') return {};
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as StoredMap) : {};
    } catch {
        return {};
    }
}

function readOwners(): Record<string, number | undefined> {
    if (typeof localStorage === 'undefined') return {};
    try {
        const raw = localStorage.getItem(OWNER_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
    } catch {
        return {};
    }
}

function writeOwners(owners: Record<string, number | undefined>): void {
    if (typeof localStorage === 'undefined') return;
    try {
        if (Object.keys(owners).length > 0) {
            localStorage.setItem(OWNER_KEY, JSON.stringify(owners));
        } else {
            localStorage.removeItem(OWNER_KEY);
        }
    } catch {
    }
}

export function adoptOwner(userId: number): void {
    ensureLoaded();
    const serverId = getActiveServerId();
    const key = serverKey(serverId);
    const owners = readOwners();
    const storedOwner = owners[key];

    if (storedOwner != null && storedOwner !== userId) {
        for (const [clientId, entry] of entries) {
            if (entry.serverId === serverId) entries.delete(clientId);
        }
        const map = readStorage();
        delete map[key];
        writeStorage(map);
    }

    owners[key] = userId;
    writeOwners(owners);
}

function writeStorage(map: StoredMap): void {
    if (typeof localStorage === 'undefined') return;
    try {
        const hasEntries = Object.values(map).some((list) => list.length > 0);
        if (hasEntries) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
        } else {
            localStorage.removeItem(STORAGE_KEY);
        }
    } catch {
    }
}

export function ensureLoaded(): void {
    const serverId = getActiveServerId();
    const key = serverKey(serverId);
    if (loadedServers.has(key)) return;
    loadedServers.add(key);

    const stored = readStorage()[key] ?? [];
    for (const raw of stored) {
        const item = raw as StoredEntry | null | undefined;
        if (!item || typeof item.clientId !== 'string' || typeof item.chatId !== 'number') continue;
        if (entries.has(item.clientId)) continue;
        entries.set(item.clientId, {
            clientId: item.clientId,
            serverId,
            chatId: item.chatId,
            content: typeof item.content === 'string' ? item.content : '',
            replyTo: typeof item.replyTo === 'number' ? item.replyTo : undefined,
            pending: [],
            status: item.status === 'failed' ? 'failed' : 'queued',
            error: item.error ?? null,
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        });
    }
}

export function persist(): void {
    ensureLoaded();
    const serverId = getActiveServerId();
    const key = serverKey(serverId);
    const map = readStorage();
    const list: StoredEntry[] = [];

    for (const entry of entries.values()) {
        if (entry.serverId !== serverId) continue;
        if (entry.pending.length > 0 || (entry.extraMedia?.length ?? 0) > 0) continue;
        if (entry.status === 'sent') continue;
        list.push({
            clientId: entry.clientId,
            chatId: entry.chatId,
            content: entry.content,
            replyTo: entry.replyTo,
            createdAt: entry.createdAt,
            status: entry.status === 'failed' ? 'failed' : 'queued',
            error: entry.error ?? null,
        });
    }

    if (list.length > 0) {
        map[key] = list;
    } else {
        delete map[key];
    }
    writeStorage(map);
}

function removeStoredEntry(clientId: string): void {
    const map = readStorage();
    let changed = false;
    for (const key of Object.keys(map)) {
        const list = map[key];
        const next = list.filter((item) => item.clientId !== clientId);
        if (next.length !== list.length) {
            changed = true;
            if (next.length > 0) {
                map[key] = next;
            } else {
                delete map[key];
            }
        }
    }
    if (changed) writeStorage(map);
}

function currentEntries(): OutboundEntry[] {
    ensureLoaded();
    const serverId = getActiveServerId();
    return [...entries.values()].filter((entry) => entry.serverId === serverId);
}

export function getEntry(clientId: string): OutboundEntry | undefined {
    ensureLoaded();
    return entries.get(clientId);
}

export function hasEntry(clientId: string): boolean {
    return getEntry(clientId) !== undefined;
}

export function getEntriesForChat(chatId: number): OutboundEntry[] {
    return currentEntries().filter((entry) => Number(entry.chatId) === Number(chatId));
}

export function getNextQueuedEntry(): OutboundEntry | undefined {
    return currentEntries().find((entry) => entry.status === 'queued');
}

export function enqueue(
    input: Omit<OutboundEntry, 'serverId' | 'status'> & { status?: OutboundStatus }
): OutboundEntry {
    ensureLoaded();
    const entry: OutboundEntry = {
        ...input,
        serverId: getActiveServerId(),
        status: input.status ?? 'queued',
    };
    entries.set(entry.clientId, entry);
    persist();
    return entry;
}

export function updateEntry(clientId: string, patch: Partial<OutboundEntry>): OutboundEntry | undefined {
    ensureLoaded();
    const entry = entries.get(clientId);
    if (!entry) return undefined;
    const next = { ...entry, ...patch };
    entries.set(clientId, next);
    persist();
    return next;
}

export function markSending(clientId: string): void {
    updateEntry(clientId, { status: 'sending', error: null });
}

export function markSent(clientId: string): void {
    updateEntry(clientId, { status: 'sent' });
}

export function markQueued(clientId: string): void {
    updateEntry(clientId, { status: 'queued' });
}

export function markFailed(clientId: string, error: string): void {
    updateEntry(clientId, { status: 'failed', error });
}

export function removeEntry(clientId: string): OutboundEntry | undefined {
    ensureLoaded();
    const entry = entries.get(clientId);
    if (!entry) return undefined;
    entries.delete(clientId);
    persist();
    removeStoredEntry(clientId);
    return entry;
}

export function confirmEntry(clientId: string): OutboundEntry | undefined {
    ensureLoaded();
    const entry = entries.get(clientId);
    if (!entry) return undefined;
    entries.delete(clientId);
    persist();
    removeStoredEntry(clientId);
    for (const listener of confirmedListeners) {
        try {
            listener(entry);
        } catch (err) {
            console.warn('[outbound-queue] confirmation listener failed', err);
        }
    }
    return entry;
}

export function onConfirmed(listener: (entry: OutboundEntry) => void): () => void {
    confirmedListeners.add(listener);
    return () => confirmedListeners.delete(listener);
}

export function clearForActiveServer(): void {
    ensureLoaded();
    const serverId = getActiveServerId();
    for (const [clientId, entry] of entries) {
        if (entry.serverId === serverId) entries.delete(clientId);
    }
    const map = readStorage();
    delete map[serverKey(serverId)];
    writeStorage(map);

    const owners = readOwners();
    delete owners[serverKey(serverId)];
    writeOwners(owners);
}
