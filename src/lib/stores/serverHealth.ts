import { writable } from 'svelte/store';
import { makeRequest, ApiRequestError } from '$lib/api';

export type ServerProbeStatus = 'idle' | 'checking' | 'reachable' | 'unreachable';

export const serverProbeStatus = writable<ServerProbeStatus>('idle');

const DEFAULT_TIMEOUT_MS = 4000;

let probeId = 0;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('Server probe timed out')), timeoutMs);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			}
		);
	});
}

export async function probeActiveServer(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<boolean> {
	const id = ++probeId;
	serverProbeStatus.set('checking');

	let reachable: boolean;
	try {
		await withTimeout(makeRequest('', undefined, false, 'GET'), timeoutMs);
		reachable = true;
	} catch (error) {
		const status = error instanceof ApiRequestError ? error.status : undefined;
		reachable = status !== undefined && status !== 502 && status !== 503 && status !== 504;
	}

	if (id === probeId) {
		serverProbeStatus.set(reachable ? 'reachable' : 'unreachable');
	}
	return reachable;
}

export function markServerUnreachable(): void {
	probeId++;
	serverProbeStatus.set('unreachable');
}

export function resetServerProbe(): void {
	probeId++;
	serverProbeStatus.set('idle');
}
