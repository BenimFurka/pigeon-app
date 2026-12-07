import { invoke } from '@tauri-apps/api/core';
import { writeFile, remove } from '@tauri-apps/plugin-fs';
import { tempDir, join } from '@tauri-apps/api/path';

function sanitizeFileName(name: string): string {
    const cleaned = name.replace(/[\\/:*?"<>|]+/g, '_').trim();
    return cleaned || 'download';
}

async function invokeSaveToDownloads(path: string, fileName: string, mimeType: string): Promise<void> {
    const args = { path, fileName, mimeType };
    try {
        await invoke('plugin:gallery|save_to_downloads', args);
    } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        if (/permission/i.test(text)) {
            await invoke('plugin:gallery|request_permissions', { permissions: ['downloads'] });
            await invoke('plugin:gallery|save_to_downloads', args);
        } else {
            throw err;
        }
    }
}

export async function saveMediaToDownloads(
    sourceUrl: string,
    fileName: string,
    mimeType: string
): Promise<void> {
    const response = await fetch(sourceUrl);
    if (!response.ok) {
        throw new Error(`Failed to read media: HTTP ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const dir = await tempDir();
    const safeName = sanitizeFileName(fileName);
    const path = await join(dir, `pigeon-${Date.now()}-${safeName}`);

    await writeFile(path, bytes);
    try {
        await invokeSaveToDownloads(path, safeName, mimeType || 'application/octet-stream');
    } finally {
        try {
            await remove(path);
        } catch {
            // Best-effort cleanup.
        }
    }
}
