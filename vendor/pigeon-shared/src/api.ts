import type { ApiResponse, ApiError, UserPublic, NewsResponse, News, PrivacySettings, PrivacyAction, PrivacyMode, PrivacyDecision, BlockedUserEntry, RelationshipInfo, Bot, BotToken, BotWebhook, CreateBotRequest, CreateBotTokenRequest, CreateBotTokenResponse, CreateWebhookRequest } from "./types/models";
import { getApiUrl } from "./config";
import { getIsTauriEnvironment } from "./tauri-env";

export type ApiErrorKind = 'network' | 'auth' | 'http' | 'unknown';

export class ApiRequestError extends Error {
    readonly kind: ApiErrorKind;
    readonly status?: number;
    readonly key?: string;
    readonly values?: Record<string, string | number>;

    constructor(
        message: string,
        kind: ApiErrorKind = 'unknown',
        status?: number,
        key?: string,
        values?: Record<string, string | number>
    ) {
        super(message);
        this.name = 'ApiRequestError';
        this.kind = kind;
        this.status = status;
        this.key = key;
        this.values = values;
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
        return err.kind === 'auth' || err.status === 401;
    }
    return false;
}

function statusFromErrorBody(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') return undefined;
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'number') return code;
    if (typeof code === 'string' && /^\d+$/.test(code)) return Number(code);
    return undefined;
}

function errorMessageOf(error: unknown, fallback: string): string {
    if (typeof error === 'string' && error) return error;
    if (error && typeof error === 'object') {
        const message = (error as { message?: unknown }).message;
        if (typeof message === 'string' && message) return message;
    }
    return fallback;
}

function errorKeyOf(error: unknown): string | undefined {
    if (error && typeof error === 'object') {
        const key = (error as { key?: unknown }).key;
        if (typeof key === 'string' && key) return key;
    }
    return undefined;
}

function errorValuesOf(error: unknown): Record<string, string | number> | undefined {
    if (error && typeof error === 'object') {
        const values = (error as { values?: unknown }).values;
        if (values && typeof values === 'object' && !Array.isArray(values)) {
            return values as Record<string, string | number>;
        }
    }
    return undefined;
}

function apiErrorToRequestError(
    error: unknown,
    fallbackKey: string,
    fallbackMessage: string,
    status?: number
): ApiRequestError {
    const kind: ApiErrorKind =
        status === 401 || status === 403 ? 'auth' : status !== undefined ? 'http' : 'unknown';
    return new ApiRequestError(
        errorMessageOf(error, fallbackMessage),
        kind,
        status,
        errorKeyOf(error) ?? fallbackKey,
        errorValuesOf(error)
    );
}

function toApiRequestError(err: unknown, fallback = 'Request failed'): ApiRequestError {
    if (err instanceof ApiRequestError) {
        return err;
    }
    if (isNetworkError(err)) {
        const message = err instanceof Error ? err.message : 'Network unavailable';
        return new ApiRequestError(message, 'network', undefined, 'network.unavailable');
    }
    const message =
        typeof err === 'string' && err
            ? err
            : err instanceof Error
              ? err.message
              : fallback;
    return new ApiRequestError(message, 'unknown', undefined, 'request.failed');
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
                throw apiErrorToRequestError(
                    res.error,
                    'request.failed',
                    'Request failed',
                    res.status ?? statusFromErrorBody(res.error)
                );
            }

            const httpStatus =
                typeof res.status === 'number' && res.status >= 400
                    ? res.status
                    : undefined;
            if (res.success === false || httpStatus !== undefined) {
                throw apiErrorToRequestError(
                    { code: httpStatus ?? res.status ?? 0, message: res.message ?? 'Request failed' },
                    'request.failed',
                    res.message ?? 'Request failed',
                    httpStatus
                );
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
                    throw apiErrorToRequestError(
                        undefined,
                        'request.http_error',
                        `HTTP ${res.status}: ${res.statusText}`,
                        res.status
                    );
                }
                throw new ApiRequestError('Invalid JSON response', 'unknown', res.status, 'request.invalid_response');
            }

            if (isApiError(data)) {
                throw apiErrorToRequestError(
                    data.error,
                    'request.failed',
                    'Request failed',
                    res.status
                );
            }

            if (!res.ok) {
                throw apiErrorToRequestError(
                    data.error,
                    'request.http_error',
                    `HTTP ${res.status}: ${res.statusText}`,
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
            throw new ApiRequestError(
                'File too large. Maximum size: 5MB',
                'unknown',
                undefined,
                'upload.file_too_large',
                { max: '5MB' }
            );
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new ApiRequestError('Authentication required', 'unknown', undefined, 'auth.required');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            const { invoke } = await import('@tauri-apps/api/core');
            const { writeFile } = await import('@tauri-apps/plugin-fs');
            const { tempDir, join } = await import('@tauri-apps/api/path');

            const tempDirPath = await tempDir();
            const tempFilePath = await join(tempDirPath, file.name);
            const arrayBuffer = await file.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            await writeFile(tempFilePath, uint8Array);

            const options = {
                url: getApiUrl('/users/me/avatar'),
                file_path: tempFilePath,
                field_name: 'avatar',
                mime_type: file.type,
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                }
            };

            try {
                const res = await invoke('upload_attachment', { options }) as ApiResponse<UserPublic>;
                if (isApiError(res)) {
                    throw apiErrorToRequestError(res.error, 'upload.failed', 'Upload failed');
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
            throw apiErrorToRequestError(data.error, 'request.failed', 'Request failed', res.status);
        }

        if (!res.ok) {
            throw apiErrorToRequestError(data.error, 'request.http_error', `HTTP ${res.status}: ${res.statusText}`, res.status);
        }

        return data;
    } catch (err) {
        console.error(err);
        throw toApiRequestError(err);
    }
}

export async function uploadChatAvatar(
    chatId: number,
    file: File
): Promise<ApiResponse<any>> {
    try {
        const MAX_FILE_SIZE = 5 * 1024 * 1024;
        if (file.size > MAX_FILE_SIZE) {
            throw new ApiRequestError(
                'File too large. Maximum size: 5MB',
                'unknown',
                undefined,
                'upload.file_too_large',
                { max: '5MB' }
            );
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new ApiRequestError('Authentication required', 'unknown', undefined, 'auth.required');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            const { invoke } = await import('@tauri-apps/api/core');
            const { writeFile } = await import('@tauri-apps/plugin-fs');
            const { tempDir, join } = await import('@tauri-apps/api/path');

            const tempDirPath = await tempDir();
            const tempFilePath = await join(tempDirPath, file.name);
            const arrayBuffer = await file.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            await writeFile(tempFilePath, uint8Array);

            const options = {
                url: getApiUrl(`/chats/${chatId}/avatar`),
                file_path: tempFilePath,
                field_name: 'avatar',
                mime_type: file.type,
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                }
            };

            try {
                const res = await invoke('upload_attachment', { options }) as ApiResponse<any>;
                if (isApiError(res)) {
                    throw apiErrorToRequestError(res.error, 'upload.failed', 'Upload failed');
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
            throw apiErrorToRequestError(data.error, 'request.failed', 'Request failed', res.status);
        }

        if (!res.ok) {
            throw apiErrorToRequestError(data.error, 'request.http_error', `HTTP ${res.status}: ${res.statusText}`, res.status);
        }

        return data;
    } catch (err) {
        console.error(err);
        throw toApiRequestError(err);
    }
}

export async function uploadAttachment(
    chatId: number,
    file: File
): Promise<ApiResponse<import("./types/models").UploadedMedia>> {
    try {
        const MAX_FILE_SIZE = 10 * 1024 * 1024;
        if (file.size > MAX_FILE_SIZE) {
            throw new ApiRequestError(
                'File too large. Maximum size: 10MB',
                'unknown',
                undefined,
                'upload.file_too_large',
                { max: '10MB' }
            );
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new ApiRequestError('Authentication required', 'unknown', undefined, 'auth.required');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            const { invoke } = await import('@tauri-apps/api/core');
            const { writeFile } = await import('@tauri-apps/plugin-fs');
            
            const { tempDir, join } = await import('@tauri-apps/api/path');
            const tempDirPath = await tempDir();
            const tempFilePath = await join(tempDirPath, file.name);
            const arrayBuffer = await file.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            
            await writeFile(tempFilePath, uint8Array);
            
            const options = {
                url: getApiUrl(`/chats/${chatId}/upload`),
                file_path: tempFilePath,
                field_name: 'file',
                mime_type: file.type,
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                }
            };

            try {
                const res: ApiResponse<import("./types/models").UploadedMedia> = await invoke('upload_attachment', {
                    options
                });

                if (isApiError(res)) {
                    throw apiErrorToRequestError(
                        res.error,
                        'upload.failed',
                        'Upload failed',
                        res.status ?? statusFromErrorBody(res.error)
                    );
                }

                const httpStatus =
                    typeof res.status === 'number' && res.status >= 400
                        ? res.status
                        : undefined;
                if (res.success === false || httpStatus !== undefined) {
                    throw apiErrorToRequestError(
                        { code: httpStatus ?? res.status ?? 0, message: res.message ?? 'Upload failed' },
                        'upload.failed',
                        res.message ?? 'Upload failed',
                        httpStatus
                    );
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

            const data: ApiResponse<import("./types/models").UploadedMedia> = await res.json();

            if (isApiError(data)) {
                throw apiErrorToRequestError(data.error, 'request.failed', 'Request failed', res.status);
            }

            if (!res.ok) {
                throw apiErrorToRequestError(data.error, 'request.http_error', `HTTP ${res.status}: ${res.statusText}`, res.status);
            }

            return data;
        }
    } catch (err) {
        console.error(err);
        throw toApiRequestError(err);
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

export async function getPrivacySettings(): Promise<ApiResponse<PrivacySettings>> {
    return makeRequest<PrivacySettings>('users/me/privacy', null, true, 'GET');
}

export async function setPrivacyRule(
    action: PrivacyAction,
    mode: PrivacyMode
): Promise<ApiResponse<PrivacySettings>> {
    return makeRequest<PrivacySettings>(
        'users/me/privacy/rules',
        { data: { action, mode } },
        true,
        'PUT'
    );
}

export async function setPrivacyException(
    action: PrivacyAction,
    targetId: number,
    decision: PrivacyDecision | null
): Promise<ApiResponse<PrivacySettings>> {
    return makeRequest<PrivacySettings>(
        'users/me/privacy/exceptions',
        { data: { action, target_id: targetId, decision } },
        true,
        'PUT'
    );
}

export async function setBlockSettings(
    settings: { avatar?: boolean; bio?: boolean; last_seen?: boolean }
): Promise<ApiResponse<PrivacySettings>> {
    return makeRequest<PrivacySettings>(
        'users/me/privacy/blocked-settings',
        { data: settings },
        true,
        'PUT'
    );
}

export async function getBlockedUsers(): Promise<ApiResponse<BlockedUserEntry[]>> {
    return makeRequest<BlockedUserEntry[]>('users/me/blocks', null, true, 'GET');
}

export async function blockUser(userId: number): Promise<ApiResponse<BlockedUserEntry>> {
    return makeRequest<BlockedUserEntry>(
        'users/me/blocks',
        { data: { user_id: userId } },
        true,
        'POST'
    );
}

export async function unblockUser(userId: number): Promise<ApiResponse<null>> {
    return makeRequest<null>(`users/me/blocks/${userId}`, null, true, 'DELETE');
}

export async function getUserRelationship(userId: number): Promise<ApiResponse<RelationshipInfo>> {
    return makeRequest<RelationshipInfo>(`users/${userId}/relationship`, null, true, 'GET');
}

export async function getMyBots(): Promise<ApiResponse<Bot[]>> {
    return makeRequest<Bot[]>('bots', null, true, 'GET');
}

export async function getBot(botId: number): Promise<ApiResponse<Bot>> {
    return makeRequest<Bot>(`bots/${botId}`, null, true, 'GET');
}

export async function createBot(data: CreateBotRequest): Promise<ApiResponse<Bot>> {
    return makeRequest<Bot>('bots', { data }, true, 'POST');
}

export async function deleteBot(botId: number): Promise<ApiResponse<null>> {
    return makeRequest<null>(`bots/${botId}`, null, true, 'DELETE');
}

export async function getBotTokens(botId: number): Promise<ApiResponse<BotToken[]>> {
    return makeRequest<BotToken[]>(`bots/${botId}/tokens`, null, true, 'GET');
}

export async function createBotToken(
    botId: number,
    data: CreateBotTokenRequest
): Promise<ApiResponse<CreateBotTokenResponse>> {
    return makeRequest<CreateBotTokenResponse>(`bots/${botId}/tokens`, { data }, true, 'POST');
}

export async function getBotWebhooks(botId: number): Promise<ApiResponse<BotWebhook[]>> {
    return makeRequest<BotWebhook[]>(`bots/${botId}/webhooks`, null, true, 'GET');
}

export async function createBotWebhook(
    botId: number,
    data: CreateWebhookRequest
): Promise<ApiResponse<BotWebhook>> {
    return makeRequest<BotWebhook>(`bots/${botId}/webhooks`, { data }, true, 'POST');
}

export async function uploadBotAvatar(
    botId: number,
    file: File
): Promise<ApiResponse<Bot>> {
    try {
        const MAX_FILE_SIZE = 5 * 1024 * 1024;
        if (file.size > MAX_FILE_SIZE) {
            throw new ApiRequestError(
                'File too large. Maximum size: 5MB',
                'unknown',
                undefined,
                'upload.file_too_large',
                { max: '5MB' }
            );
        }

        const accessToken = localStorage.getItem('access_token');
        if (!accessToken) {
            throw new ApiRequestError('Authentication required', 'unknown', undefined, 'auth.required');
        }

        const isTauri = await getIsTauriEnvironment();

        if (isTauri) {
            const { invoke } = await import('@tauri-apps/api/core');
            const { writeFile } = await import('@tauri-apps/plugin-fs');
            const { tempDir, join } = await import('@tauri-apps/api/path');

            const tempDirPath = await tempDir();
            const tempFilePath = await join(tempDirPath, file.name);
            const arrayBuffer = await file.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            await writeFile(tempFilePath, uint8Array);

            const options = {
                url: getApiUrl(`/bots/${botId}/avatar`),
                file_path: tempFilePath,
                field_name: 'file',
                mime_type: file.type,
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                }
            };

            try {
                const res = await invoke('upload_attachment', { options }) as ApiResponse<Bot>;
                if (isApiError(res)) {
                    throw apiErrorToRequestError(res.error, 'upload.failed', 'Upload failed');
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
        }

        const formData = new FormData();
        formData.append('file', file);

        const res = await fetch(getApiUrl(`/bots/${botId}/avatar`), {
            method: 'POST',
            headers: {
                'ngrok-skip-browser-warning': '1',
                'Authorization': `Bearer ${accessToken}`
            },
            body: formData
        });

        const data: ApiResponse<Bot> = await res.json();

        if (isApiError(data)) {
            throw apiErrorToRequestError(data.error, 'request.failed', 'Request failed', res.status);
        }

        if (!res.ok) {
            throw apiErrorToRequestError(data.error, 'request.http_error', `HTTP ${res.status}: ${res.statusText}`, res.status);
        }

        return data;
    } catch (err) {
        console.error(err);
        throw toApiRequestError(err);
    }
}
