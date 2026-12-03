export const Permission = {
    SEND_TEXT: 1 << 0,
    SEND_PHOTO: 1 << 1,
    SEND_VIDEO: 1 << 2,
    SEND_AUDIO: 1 << 3,
    SEND_DOCUMENTS: 1 << 4,
    SEND_STICKERS: 1 << 5,
    SEND_GIFS: 1 << 6,
    SEND_POLLS: 1 << 7,
    SEND_GEO: 1 << 8,
    SEND_CONTACTS: 1 << 9,
    EMBED_LINKS: 1 << 10,
    FORWARD_MESSAGES: 1 << 11,
    ADD_REACTIONS: 1 << 12,
    PIN_MESSAGES: 1 << 13,
    DELETE_MESSAGES: 1 << 14,
    CLOSE_POLLS: 1 << 15,
    ADD_MEMBERS: 1 << 16,
    REMOVE_MEMBERS: 1 << 17,
    BAN_MEMBERS: 1 << 18,
    MANAGE_PERMISSIONS: 1 << 19,
    CHANGE_CHAT_INFO: 1 << 20,
    CHANGE_CHAT_AVATAR: 1 << 21,
    MANAGE_INVITES: 1 << 22,
} as const;

export const ALL_PERMISSIONS = (1 << 23) - 1;

export const SEND_CONTENT =
    Permission.SEND_TEXT |
    Permission.SEND_PHOTO |
    Permission.SEND_VIDEO |
    Permission.SEND_AUDIO |
    Permission.SEND_DOCUMENTS |
    Permission.SEND_STICKERS |
    Permission.SEND_GIFS |
    Permission.SEND_POLLS |
    Permission.SEND_GEO |
    Permission.SEND_CONTACTS;

export const MEMBER_DEFAULT =
    SEND_CONTENT | Permission.EMBED_LINKS | Permission.FORWARD_MESSAGES;
export const CHANNEL_MEMBER_DEFAULT = Permission.ADD_REACTIONS | Permission.EMBED_LINKS;

export type PermissionKey = keyof typeof Permission;

export interface PermissionOption {
    key: PermissionKey;
    label: string;
    description: string;
    bit: number;
}

export interface PermissionGroup {
    key: string;
    title: string;
    options: PermissionOption[];
}

export function hasPermission(mask: number | null | undefined, bit: number): boolean {
    return ((mask ?? 0) & bit) === bit;
}

export function hasAnyPermission(mask: number | null | undefined, bits: number): boolean {
    return ((mask ?? 0) & bits) !== 0;
}

export function canSendAny(mask: number | null | undefined): boolean {
    return hasAnyPermission(mask, SEND_CONTENT);
}

export function defaultPermissions(role: string, chatType?: string | null): number {
    if (role === 'owner' || role === 'admin') return ALL_PERMISSIONS;
    return chatType === 'CHANNEL' ? CHANNEL_MEMBER_DEFAULT : MEMBER_DEFAULT;
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
    {
        key: 'messages',
        title: 'edit_permissions.group_messages',
        options: [
            { key: 'SEND_TEXT', bit: Permission.SEND_TEXT, label: 'edit_permissions.perm_send_text', description: 'edit_permissions.perm_send_text_desc' },
            { key: 'SEND_PHOTO', bit: Permission.SEND_PHOTO, label: 'edit_permissions.perm_send_photo', description: 'edit_permissions.perm_send_photo_desc' },
            { key: 'SEND_VIDEO', bit: Permission.SEND_VIDEO, label: 'edit_permissions.perm_send_video', description: 'edit_permissions.perm_send_video_desc' },
            { key: 'SEND_AUDIO', bit: Permission.SEND_AUDIO, label: 'edit_permissions.perm_send_audio', description: 'edit_permissions.perm_send_audio_desc' },
            { key: 'SEND_DOCUMENTS', bit: Permission.SEND_DOCUMENTS, label: 'edit_permissions.perm_send_documents', description: 'edit_permissions.perm_send_documents_desc' },
            { key: 'SEND_STICKERS', bit: Permission.SEND_STICKERS, label: 'edit_permissions.perm_send_stickers', description: 'edit_permissions.perm_send_stickers_desc' },
            { key: 'SEND_GIFS', bit: Permission.SEND_GIFS, label: 'edit_permissions.perm_send_gifs', description: 'edit_permissions.perm_send_gifs_desc' },
            { key: 'SEND_POLLS', bit: Permission.SEND_POLLS, label: 'edit_permissions.perm_send_polls', description: 'edit_permissions.perm_send_polls_desc' },
            { key: 'SEND_GEO', bit: Permission.SEND_GEO, label: 'edit_permissions.perm_send_geo', description: 'edit_permissions.perm_send_geo_desc' },
            { key: 'SEND_CONTACTS', bit: Permission.SEND_CONTACTS, label: 'edit_permissions.perm_send_contacts', description: 'edit_permissions.perm_send_contacts_desc' },
            { key: 'EMBED_LINKS', bit: Permission.EMBED_LINKS, label: 'edit_permissions.perm_embed_links', description: 'edit_permissions.perm_embed_links_desc' },
            { key: 'FORWARD_MESSAGES', bit: Permission.FORWARD_MESSAGES, label: 'edit_permissions.perm_forward', description: 'edit_permissions.perm_forward_desc' },
        ],
    },
    {
        key: 'moderation',
        title: 'edit_permissions.group_moderation',
        options: [
            { key: 'ADD_REACTIONS', bit: Permission.ADD_REACTIONS, label: 'edit_permissions.perm_add_reactions', description: 'edit_permissions.perm_add_reactions_desc' },
            { key: 'PIN_MESSAGES', bit: Permission.PIN_MESSAGES, label: 'edit_permissions.perm_pin', description: 'edit_permissions.perm_pin_desc' },
            { key: 'DELETE_MESSAGES', bit: Permission.DELETE_MESSAGES, label: 'edit_permissions.perm_delete', description: 'edit_permissions.perm_delete_desc' },
            { key: 'CLOSE_POLLS', bit: Permission.CLOSE_POLLS, label: 'edit_permissions.perm_close_polls', description: 'edit_permissions.perm_close_polls_desc' },
        ],
    },
    {
        key: 'members',
        title: 'edit_permissions.group_members',
        options: [
            { key: 'ADD_MEMBERS', bit: Permission.ADD_MEMBERS, label: 'edit_permissions.perm_add_members', description: 'edit_permissions.perm_add_members_desc' },
            { key: 'REMOVE_MEMBERS', bit: Permission.REMOVE_MEMBERS, label: 'edit_permissions.perm_remove_members', description: 'edit_permissions.perm_remove_members_desc' },
            { key: 'BAN_MEMBERS', bit: Permission.BAN_MEMBERS, label: 'edit_permissions.perm_ban', description: 'edit_permissions.perm_ban_desc' },
            { key: 'MANAGE_PERMISSIONS', bit: Permission.MANAGE_PERMISSIONS, label: 'edit_permissions.perm_manage_permissions', description: 'edit_permissions.perm_manage_permissions_desc' },
        ],
    },
    {
        key: 'chat',
        title: 'edit_permissions.group_chat',
        options: [
            { key: 'CHANGE_CHAT_INFO', bit: Permission.CHANGE_CHAT_INFO, label: 'edit_permissions.perm_change_info', description: 'edit_permissions.perm_change_info_desc' },
            { key: 'CHANGE_CHAT_AVATAR', bit: Permission.CHANGE_CHAT_AVATAR, label: 'edit_permissions.perm_change_avatar', description: 'edit_permissions.perm_change_avatar_desc' },
            { key: 'MANAGE_INVITES', bit: Permission.MANAGE_INVITES, label: 'edit_permissions.perm_manage_invites', description: 'edit_permissions.perm_manage_invites_desc' },
        ],
    },
];

export function permissionForMediaType(type: string | null | undefined): number {
    switch (type) {
        case 'Photo':
            return Permission.SEND_PHOTO;
        case 'Video':
            return Permission.SEND_VIDEO;
        case 'Audio':
        case 'Voice':
            return Permission.SEND_AUDIO;
        case 'Sticker':
            return Permission.SEND_STICKERS;
        case 'Gif':
            return Permission.SEND_GIFS;
        default:
            return Permission.SEND_DOCUMENTS;
    }
}

export function permissionForFile(file: File): number {
    const mime = file.type || '';
    if (mime === 'image/gif') return Permission.SEND_GIFS;
    if (mime.startsWith('image/')) return Permission.SEND_PHOTO;
    if (mime.startsWith('video/')) return Permission.SEND_VIDEO;
    if (mime.startsWith('audio/')) return Permission.SEND_AUDIO;
    return Permission.SEND_DOCUMENTS;
}
