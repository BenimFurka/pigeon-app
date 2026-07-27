/* TODO: translate */
import type { ApiResponse, ApiError, UserPublic, NewsResponse, News } from "$lib/types/models";
import { getApiUrl } from "$lib/config";
import { getIsTauriEnvironment } from "$lib/tauri-env";

export type ApiErrorKind = 'network' | 'auth' | 'http' | 'unknown';

export class ApiRequestError extends Error {
    readonly kind: ApiErrorKind;
    readonly status?: number;

    constructor(message: string, kind: ApiErrorKind = 'unknown', status?: number) {
        super(message);
        this.name = 'ApiRequestError';
        this.kind = kind;
        this.status = status;
    }
}

export function isNetworkError(err: unknown): boolean {
    if (err instanceof ApiRequestError) {
        return err.kind === 'network';
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return true;
    }
    if (err instanceof TypeError) {
        return true;
    }
    if (err instanceof Error) {
        const msg = err.message.toLowerCase();
        return (
            msg.includes('failed to fetch') ||
            msg.includes('networkerror') ||
            msg.includes('network request failed') ||
            msg.includes('load failed') ||
            msg.includes('connection refused') ||
            msg.includes('connection reset') ||
            msg.includes('timed out') ||
            msg.includes('timeout') ||
            msg.includes('error sending request') ||
            msg.includes('dns') ||
            msg.includes('name or service not known')
        );
    }
    return false;
}

export function isAuthError(err: unknown): boolean {
    if (err instanceof ApiRequestError) {
        return err.kind === 'auth' || err.status === 401 || err.status === 403;
    }
    return false;
}

function toApiRequestError(err: unknown, fallback = 'Request failed'): ApiRequestError {
    if (err instanceof ApiRequestError) {
        return err;
    }
    if (isNetworkError(err)) {
        const message = err instanceof Error ? err.message : 'Network unavailable';
        return new ApiRequestError(message, 'network');
    }
    const message = err instanceof Error ? err.message : fallback;
    return new ApiRequestError(message, 'unknown');
}

export async function makeRequest<T = any>(
    endpoint: string, 
    body?: any, 
    includeAuth = false, 
    method?: string
): Promise<ApiResponse<T>> {
    try {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': '1'
        };

        if (includeAuth) {
            const accessToken = localStorage.getItem('access_token');
            if (accessToken) {
                headers['Authorization'] = `Bearer ${accessToken}`;
            }
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            const url = getApiUrl(endpoint);

            const options = {
                url: url,
                body: body,
                headers: headers,
                method: method || 'POST'
            }

            const { invoke } = await import('@tauri-apps/api/core');
            let res: ApiResponse<T> | string;
            try {
                res = await invoke('make_request', {
                    options
                });
            } catch (invokeErr) {
                throw toApiRequestError(invokeErr);
            }

            if (typeof res === "string") {
                throw toApiRequestError(new Error(res));
            }

            if (isApiError(res)) {
                const status = (res.error as any)?.code === 'UNAUTHORIZED' ? 401 : undefined;
                const kind: ApiErrorKind = status === 401 || status === 403 ? 'auth' : 'http';
                throw new ApiRequestError(res.error?.message || 'Request failed', kind, status);
            }

            return res;

        } else {
            let res: Response;
            try {
                res = await fetch(getApiUrl(endpoint), {
                    method: method || 'POST',
                    headers: headers,
                    body: body ? JSON.stringify(body) : undefined
                });
            } catch (fetchErr) {
                throw toApiRequestError(fetchErr);
            }

            if (res.status === 204) {
                return { data: null } as ApiResponse<T>;
            }

            let data: ApiResponse<T>;
            try {
                data = await res.json();
            } catch {
                if (!res.ok) {
                    const kind: ApiErrorKind =
                        res.status === 401 || res.status === 403 ? 'auth' : 'http';
                    throw new ApiRequestError(
                        `HTTP ${res.status}: ${res.statusText}`,
                        kind,
                        res.status
                    );
                }
                throw new ApiRequestError('Invalid JSON response', 'unknown', res.status);
            }

            if (isApiError(data)) {
                const kind: ApiErrorKind =
                    res.status === 401 || res.status === 403 ? 'auth' : 'http';
                throw new ApiRequestError(
                    data.error?.message || 'Request failed',
                    kind,
                    res.status
                );
            }

            if (!res.ok) {
                const kind: ApiErrorKind =
                    res.status === 401 || res.status === 403 ? 'auth' : 'http';
                throw new ApiRequestError(
                    data.error?.message || `HTTP ${res.status}: ${res.statusText}`,
                    kind,
                    res.status
                );
            }

            return data;
        }
    } catch (err) {
        console.error(err);
        throw toApiRequestError(err);
    }
}

export function isApiError<T>(response: ApiResponse<T>): response is ApiResponse<T> & { error: ApiError } {
    return response.error !== undefined && response.error !== null;
}

export function isApiSuccess<T>(response: ApiResponse<T>): response is ApiResponse<T> & { data: T } {
    return response.data !== undefined && response.error === undefined && response.error !== null;
}

export async function uploadUserAvatar(
    file: File
): Promise<ApiResponse<UserPublic>> {
    try {
        const MAX_FILE_SIZE = 5 * 1024 * 1024;
        if (file.size > MAX_FILE_SIZE) {
            throw new Error('Файл слишком большой. Максимальный размер: 5MB');
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new Error('Необходима авторизация');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            throw new Error('Загрузка аватара в настольной версии пока не поддерживается');
        }

        const formData = new FormData();
        formData.append('avatar', file);

        const res = await fetch(getApiUrl('/users/me/avatar'), {
            method: 'POST',
            headers: {       
                'ngrok-skip-browser-warning': '1',
                'Authorization': `Bearer ${accessToken}`
            },
            body: formData
        });

        const data: ApiResponse<UserPublic> = await res.json();

        if (isApiError(data)) {
            throw new Error(data.error.message || 'Request failed');
        }

        if (!res.ok) {
            throw new Error(data.error?.message || `HTTP ${res.status}: ${res.statusText}`);
        }

        return data;
    } catch (err) {
        console.error(err);
        const errorMessage = err instanceof Error ? err.message : 'Request failed';
        throw new Error(errorMessage);
    }
}

export async function uploadChatAvatar(
    chatId: number,
    file: File
): Promise<ApiResponse<any>> {
    try {
        const MAX_FILE_SIZE = 5 * 1024 * 1024;
        if (file.size > MAX_FILE_SIZE) {
            throw new Error('Файл слишком большой. Максимальный размер: 5MB');
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new Error('Необходима авторизация');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            throw new Error('Загрузка аватара в настольной версии пока не поддерживается');
        }

        const formData = new FormData();
        formData.append('avatar', file);

        const res = await fetch(getApiUrl(`/chats/${chatId}/avatar`), {
            method: 'POST',
            headers: {
                'ngrok-skip-browser-warning': '1',
                'Authorization': `Bearer ${accessToken}`
            },
            body: formData
        });

        const data: ApiResponse<any> = await res.json();

        if (isApiError(data)) {
            throw new Error(data.error.message || 'Request failed');
        }

        if (!res.ok) {
            throw new Error(data.error?.message || `HTTP ${res.status}: ${res.statusText}`);
        }

        return data;
    } catch (err) {
        console.error(err);
        const errorMessage = err instanceof Error ? err.message : 'Request failed';
        throw new Error(errorMessage);
    }
}

export async function uploadAttachment(
    chatId: number,
    file: File
): Promise<ApiResponse<import("$lib/types/models").MessageMedia>> {
    try {
        const MAX_FILE_SIZE = 100 * 1024 * 1024;
        if (file.size > MAX_FILE_SIZE) {
            throw new Error('Файл слишком большой. Максимальный размер: 8MB');
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new Error('Необходима авторизация');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            const { invoke } = await import('@tauri-apps/api/core');
            const { writeFile } = await import('@tauri-apps/plugin-fs');
            
            // TODO: tauri
            const { tempDir, join } = await import('@tauri-apps/api/path');
            const tempDirPath = await tempDir();
            const tempFilePath = await join(tempDirPath, file.name);
            const arrayBuffer = await file.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            
            await writeFile(tempFilePath, uint8Array);
            
            const options = {
                url: getApiUrl(`/chats/${chatId}/upload`),
                file_path: tempFilePath,
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                }
            };

            try {
                const res: ApiResponse<import("$lib/types/models").MessageMedia> = await invoke('upload_attachment', {
                    options
                });

                if (isApiError(res)) {
                    throw new Error(res.error?.message || 'Upload failed');
                }

                return res;
            } finally {
                try {
                    const fs = await import('@tauri-apps/plugin-fs');
                    await fs.remove(tempFilePath);
                } catch (e) {
                    console.warn('Failed to clean up temporary file:', e);
                }
            }
        } else {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch(getApiUrl(`/chats/${chatId}/upload`), {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                },
                body: formData
            });

            const data: ApiResponse<import("$lib/types/models").MessageMedia> = await res.json();

            if (isApiError(data)) {
                throw new Error(data.error?.message || 'Request failed');
            }

            if (!res.ok) {
                throw new Error(data.error?.message || `HTTP ${res.status}: ${res.statusText}`);
            }

            return data;
        }
    } catch (err) {
        console.error(err);
        const errorMessage = err instanceof Error ? err.message : 'Request failed';
        throw new Error(errorMessage);
    }
}

export async function sendMessageWithMedia(
    chatId: number,
    content: string,
    media?: import("$lib/types/models").MessageMedia[],
    replyTo?: number
): Promise<ApiResponse<import("$lib/types/models").Message>> {
    try {
        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new Error('Необходима авторизация');
        }

        const requestBody: any = {
            content,
            reply_to: replyTo
        };

        if (media && media.length > 0) {
            requestBody.media = media;
        }

        const res = await fetch(getApiUrl(`/chats/${chatId}/messages`), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`
            },
            body: JSON.stringify(requestBody)
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error?.message || `HTTP ${res.status}: ${res.statusText}`);
        }

        return data;
    } catch (err) {
        console.error(err);
        const errorMessage = err instanceof Error ? err.message : 'Request failed';
        throw new Error(errorMessage);
    }
}

export async function getLatestNews(): Promise<ApiResponse<News>> {
    return makeRequest<News>('news/latest', undefined, false, 'GET');
}

export async function getNewsForUser(): Promise<ApiResponse<NewsResponse>> {
    return makeRequest<NewsResponse>('news', undefined, true, 'GET');
}

export async function markNewsAsRead(newsId: number): Promise<ApiResponse<{ success: boolean }>> {
    return makeRequest<{ success: boolean }>('news/read', { data: { news_id: newsId } }, true, 'POST');
}
