import { writable } from 'svelte/store';
import type { ApiResponse, AuthResponse, UserPublic } from '../types/models';
import { makeRequest, isNetworkError, isAuthError, ApiRequestError } from '../api';

export const loggedIn = writable<boolean>(false);
export const currentUser = writable<UserPublic | null>(null);
export const authError = writable<string | null>(null);
export const authErrorKey = writable<string | null>(null);
export const authErrorValues = writable<Record<string, string | number> | null>(null);
export const authNetworkDegraded = writable<boolean>(false);
export const authInitialized = writable<boolean>(false);

export const emailForVerification = writable<string>('');
export const needsEmailVerification = writable<boolean>(false);

function storage(): Storage | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
}

async function makeAuthRequest<T = any>(endpoint: string, body?: any, includeAuth = false): Promise<{ response?: ApiResponse<T>; status?: number }> {
    try {
        const response = await makeRequest<T>(endpoint, body, includeAuth);
        return { response };
    } catch (err: any) {
        console.error(err);
        const errorMessage = err?.message || 'An unknown error occurred';
        authError.set(errorMessage);
        authErrorKey.set(err instanceof ApiRequestError ? err.key ?? null : null);
        authErrorValues.set(err instanceof ApiRequestError ? err.values ?? null : null);
        return { status: err?.status };
    }
}

function saveTokens(accessToken: string, refreshToken: string) {
    const store = storage();
    if (!store) return;
    store.setItem('access_token', accessToken);
    store.setItem('refresh_token', refreshToken);
    updateTokenTimestamp();
}

export async function login(login: string, password: string) {
    const { response, status } = await makeAuthRequest<AuthResponse>('auth/login', { data: { login, password } });
    if (status === 403) {
        emailForVerification.set(login);
        needsEmailVerification.set(true);
        return false;
    }

    if (response?.data) {
        const { access_token, refresh_token, user } = response.data;
        saveTokens(access_token, refresh_token);
        currentUser.set(user);
        loggedIn.set(true);
        needsEmailVerification.set(false);
        return true;
    }
    return false;
}

export async function verifyEmail(email: string, code: string) {
    const { response } = await makeAuthRequest<AuthResponse>('auth/verify', { data: { email, code } });
    if (response && response.data) {
        const { access_token, refresh_token, user } = response.data;
        saveTokens(access_token, refresh_token);
        currentUser.set(user);
        loggedIn.set(true);
    }
}

export async function verifyPasswordReset(email: string, code: string, new_password: string) {
    if (new_password.length < 6) {
        authError.set('New password must be at least 6 characters long.');
        authErrorKey.set('auth.password_too_short');
        return false;
    }
    const { response } = await makeAuthRequest<AuthResponse>('auth/password/reset/confirm', { data: { email, code, new_password } });
    if (response && response.data) {
        const { access_token, refresh_token, user } = response.data;
        saveTokens(access_token, refresh_token);
        currentUser.set(user);
        loggedIn.set(true);
        return true;
    }
    return false;
}

export async function logout() {
    authNetworkDegraded.set(false);
    loggedIn.set(false);
    currentUser.set(null);
    const store = storage();
    if (store) {
        store.removeItem('access_token');
        store.removeItem('refresh_token');
        store.removeItem(TOKEN_UPDATE_KEY);
    }
}

export async function register(username: string, email: string, password: string, name: string) {
    if (password.length < 6) {
        authError.set('Password must be at least 6 characters long.');
        authErrorKey.set('auth.password_too_short');
        return false;
    }
    if (!email.includes('@')) {
        authError.set('Please enter a valid email.');
        authErrorKey.set('auth.invalid_email');
        return false;
    }
    const { response } = await makeAuthRequest('auth/register', { data: { username, email, password, name } });
    return !!response && !response.error;
}

export async function requestPasswordReset(login: string) {
    const { response } = await makeAuthRequest('auth/password/reset/request', { data: { login } });
    return !!response && !response.error;
}

const TOKEN_EXPIRY_BUFFER = 1 * 60 * 1000;
const TOKEN_UPDATE_KEY = 'last_token_update';

export function shouldRefreshToken(): boolean {
    const store = storage();
    const expiryTime = Number(store?.getItem('token_expiry'));

    if (isNaN(expiryTime) || Date.now() >= expiryTime) {
        return true;
    }

    return (expiryTime - Date.now()) < TOKEN_EXPIRY_BUFFER;
}

function updateTokenTimestamp() {
    storage()?.setItem(TOKEN_UPDATE_KEY, Date.now().toString());
}

export function shouldRefreshTokens(): boolean {
    const lastUpdate = storage()?.getItem(TOKEN_UPDATE_KEY);
    if (!lastUpdate) return true;

    const thirtyMinutes = 1 * 60 * 1000;
    return Date.now() - parseInt(lastUpdate, 10) > thirtyMinutes;
}

export type RefreshTokensResult = 'ok' | 'network' | 'invalid' | 'missing';

export async function refreshTokens(): Promise<RefreshTokensResult> {
    const store = storage();
    const refreshToken = store?.getItem('refresh_token');
    if (!refreshToken) {
        loggedIn.set(false);
        return 'missing';
    }

    try {
        const response = await makeRequest<AuthResponse>(
            'auth/refresh',
            { data: { refresh_token: refreshToken } },
            false,
            'POST'
        );

        if (response?.data?.access_token) {
            store?.setItem('access_token', response.data.access_token);
            if (response.data.refresh_token) {
                store?.setItem('refresh_token', response.data.refresh_token);
            }
            if (response.data.user) {
                currentUser.set(response.data.user);
            }
            updateTokenTimestamp();
            authNetworkDegraded.set(false);
            loggedIn.set(true);
            return 'ok';
        }

        throw new ApiRequestError('Invalid token data', 'auth');
    } catch (error) {
        console.error('Token refresh failed:', error);

        if (isNetworkError(error)) {
            authNetworkDegraded.set(true);
            if (store?.getItem('access_token') || store?.getItem('refresh_token')) {
                loggedIn.set(true);
            }
            return 'network';
        }

        if (isAuthError(error)) {
            store?.removeItem('access_token');
            store?.removeItem('refresh_token');
            authNetworkDegraded.set(false);
            loggedIn.set(false);
            currentUser.set(null);
            return 'invalid';
        }

        authNetworkDegraded.set(true);
        if (store?.getItem('access_token') || store?.getItem('refresh_token')) {
            loggedIn.set(true);
        }
        return 'network';
    }
}

export async function checkAuthState() {
    const store = storage();
    if (!store) {
        authInitialized.set(true);
        return;
    }

    const hasTokens = !!(store.getItem('access_token') || store.getItem('refresh_token'));
    if (!hasTokens) {
        loggedIn.set(false);
        currentUser.set(null);
        authInitialized.set(true);
        return;
    }

    try {
        if (shouldRefreshTokens() || shouldRefreshToken()) {
            const result = await refreshTokens();
            if (result === 'invalid' || result === 'missing') {
                store.removeItem('access_token');
                store.removeItem('refresh_token');
                store.removeItem(TOKEN_UPDATE_KEY);
                currentUser.set(null);
                return;
            }
        }

        const response = await makeRequest<UserPublic>('users/me', null, true, 'GET');
        if (response.data) {
            currentUser.set(response.data);
            loggedIn.set(true);
        } else {
            throw new ApiRequestError('Failed to get user', 'auth');
        }
    } catch (error) {
        console.error('Auth check failed:', error);
        if (isAuthError(error)) {
            store.removeItem('access_token');
            store.removeItem('refresh_token');
            store.removeItem(TOKEN_UPDATE_KEY);
            authNetworkDegraded.set(false);
            loggedIn.set(false);
            currentUser.set(null);
        } else {
            authNetworkDegraded.set(true);
            loggedIn.set(true);
        }
    } finally {
        authInitialized.set(true);
    }
}
