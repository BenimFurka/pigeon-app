import type { ChatMember } from '$lib/types/models';
import { ChatType } from '$lib/types/models';

export function supportsReadReceipts(chatType: string | null | undefined): boolean {
	return chatType !== ChatType.CHANNEL;
}

export function resolveReadersWatermark(
	chatType: string | null | undefined,
	currentUserId: number | null | undefined,
	members: ChatMember[] | null | undefined
): number | null {
	if (!supportsReadReceipts(chatType)) return null;
	if (currentUserId == null || !members) return null;

	let watermark: number | null = null;
	for (const member of members) {
		if (member.user_id === currentUserId) continue;

		const id = member.last_read_message_id;
		if (id == null || id <= 0) continue;

		if (watermark == null || id > watermark) watermark = id;
	}

	return watermark;
}

export function isMessageRead(messageId: number, watermark: number | null): boolean {
	if (!Number.isFinite(messageId) || messageId <= 0) return false;
	if (watermark == null) return false;
	return watermark >= messageId;
}