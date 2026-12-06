export const BASE_DOCUMENT_TITLE = 'Pigeon App';
export const BLINK_INTERVAL_MS = 1000;

export type UnreadChatLike = { unread_count?: number | null };

export function totalUnreadCount(
	chats: readonly UnreadChatLike[] | null | undefined
): number {
	if (!chats) return 0;
	let total = 0;
	for (const chat of chats) {
		const count = chat?.unread_count;
		if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
			total += Math.floor(count);
		}
	}
	return total;
}

export function formatDocumentTitle(
	unread: number,
	baseTitle: string = BASE_DOCUMENT_TITLE
): string {
	const count = Number.isFinite(unread) ? Math.max(0, Math.floor(unread)) : 0;
	return count > 0 ? `${baseTitle} (${count})` : baseTitle;
}

export interface UnreadTitleWatcher {
	update: () => void;
	stop: () => void;
}

export function createUnreadTitleWatcher(
	getUnreadCount: () => number,
	baseTitle: string = BASE_DOCUMENT_TITLE
): UnreadTitleWatcher {
	if (typeof document === 'undefined') {
		return { update: () => {}, stop: () => {} };
	}

	let timer: ReturnType<typeof setInterval> | null = null;
	let showingAlert = true;
	let stopped = false;

	const currentUnread = () => {
		const count = getUnreadCount();
		return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
	};

	const setTitle = (title: string) => {
		if (document.title !== title) document.title = title;
	};

	const stopBlink = () => {
		if (timer) {
			clearInterval(timer);
			timer = null;
		}
	};

	function render() {
		if (stopped) return;
		const unread = currentUnread();
		if (unread === 0) {
			stopBlink();
			showingAlert = true;
			setTitle(baseTitle);
			return;
		}

		const alertTitle = formatDocumentTitle(unread, baseTitle);

		if (document.visibilityState !== 'hidden') {
			stopBlink();
			showingAlert = true;
			setTitle(alertTitle);
			return;
		}

		setTitle(showingAlert ? alertTitle : baseTitle);
		if (!timer) {
			timer = setInterval(() => {
				showingAlert = !showingAlert;
				render();
			}, BLINK_INTERVAL_MS);
		}
	}

	const onVisibilityChange = () => {
		showingAlert = true;
		render();
	};

	document.addEventListener('visibilitychange', onVisibilityChange);
	render();

	return {
		update: render,
		stop: () => {
			stopped = true;
			stopBlink();
			document.removeEventListener('visibilitychange', onVisibilityChange);
			setTitle(baseTitle);
		}
	};
}
