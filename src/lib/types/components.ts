export * from '@pigeon/shared/types/components';

import type { Profile } from "$lib/queries/profile";
import type { Message, ChatType } from "$lib/types/models";

export interface ChatItem {
    type: ChatType,
    name: string,
    lastSender: Profile,
    lastMessage: Message
}
