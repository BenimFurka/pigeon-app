import { invoke } from '@tauri-apps/api/core';

export interface GalleryMediaItem {
    id: number;
    uri: string;
    name: string;
    mime?: string;
    size?: number;
    date?: number;
    duration?: number;
    artist?: string;
}

export type GalleryKind = 'media' | 'audio';

const PLUGIN_PREFIX = 'plugin:gallery|';

export function galleryMockEnabled(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        if (localStorage.getItem('pigeon_gallery_mock') === '1') return true;
        return new URLSearchParams(window.location.search).has('gallery_mock');
    } catch {
        return false;
    }
}

export function isAndroidTauri(): boolean {
    return (
        typeof window !== 'undefined' &&
        /Android/i.test(navigator.userAgent) &&
        '__TAURI_INTERNALS__' in window
    );
}

export async function gallerySupported(): Promise<boolean> {
    if (galleryMockEnabled()) return true;
    if (!isAndroidTauri()) return false;
    try {
        await invoke(`${PLUGIN_PREFIX}check_permissions`);
        return true;
    } catch {
        return false;
    }
}

export interface GalleryPermissionState {
    media: boolean;
    audio: boolean;
}

function normalizeState(value: unknown): boolean {
    return typeof value === 'string' && value.toLowerCase() === 'granted';
}

export async function checkGalleryPermissions(): Promise<GalleryPermissionState> {
    if (galleryMockEnabled()) return { media: true, audio: true };
    const res = await invoke<{ media?: unknown; audio?: unknown } | null>(`${PLUGIN_PREFIX}check_permissions`);
    return {
        media: normalizeState(res?.media),
        audio: normalizeState(res?.audio),
    };
}

export async function requestGalleryPermissions(
    kinds: GalleryKind[] = ['media', 'audio']
): Promise<GalleryPermissionState> {
    if (galleryMockEnabled()) return { media: true, audio: true };
    await invoke(`${PLUGIN_PREFIX}request_permissions`, {
        permissions: kinds,
    });
    return checkGalleryPermissions();
}

export async function listGalleryMedia(
    kind: GalleryKind,
    offset: number,
    limit: number
): Promise<GalleryMediaItem[]> {
    const res = await invoke(`${PLUGIN_PREFIX}list_media`, { kind, offset, limit });
    return Array.isArray(res) ? (res as GalleryMediaItem[]) : [];
}

const thumbnailCache = new Map<string, string>();

export async function galleryThumbnailUri(itemUri: string, size = 256): Promise<string | null> {
    const cached = thumbnailCache.get(itemUri);
    if (cached) return cached;
    try {
        const res = await invoke<{ data?: string } | null>(`${PLUGIN_PREFIX}load_thumbnail`, {
            uri: itemUri,
            size,
        });
        if (!res?.data) return null;
        const blobUrl = base64ToBlobUrl(res.data, 'image/jpeg');
        thumbnailCache.set(itemUri, blobUrl);
        return blobUrl;
    } catch {
        return null;
    }
}

export function revokeGalleryThumbnail(itemUri: string): void {
    const url = thumbnailCache.get(itemUri);
    if (url) {
        URL.revokeObjectURL(url);
        thumbnailCache.delete(itemUri);
    }
}

export function clearGalleryThumbnailCache(): void {
    for (const url of thumbnailCache.values()) {
        URL.revokeObjectURL(url);
    }
    thumbnailCache.clear();
}

export async function readGalleryFile(item: GalleryMediaItem): Promise<File> {
    if (galleryMockEnabled()) {
        const bytes = new Uint8Array(2048);
        return new File([bytes], item.name || 'file', {
            type: item.mime || 'application/octet-stream',
        });
    }
    const res = await invoke<{ data?: string } | null>(`${PLUGIN_PREFIX}read_file`, { uri: item.uri });
    if (!res?.data) {
        throw new Error('empty file data');
    }
    const bytes = base64ToBytes(res.data);
    const mime = item.mime || 'application/octet-stream';
    const name = item.name || 'file';
    return new File([bytes], name, { type: mime });
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
    const bin = atob(base64);
    const bytes = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
}

function base64ToBlobUrl(base64: string, mime: string): string {
    return URL.createObjectURL(new Blob([base64ToBytes(base64)], { type: mime }));
}
