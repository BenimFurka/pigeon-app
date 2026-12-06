export interface ApiError {
    code: number;
    message: string;
    key?: string;
    values?: Record<string, string | number>;
}

export interface ApiResponse<T = unknown> {
    data?: T;
    error?: ApiError;
    success?: boolean;
    status?: number;
    message?: string;
}

export interface User {
    id: number;
    username: string;
    name: string;
    email: string | null;
    is_bot: boolean;
    bio: string | null;
    avatar_url: string | null;
    is_verified: boolean;
    is_active: boolean;
    last_seen_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface UserPublic {
    id: number;
    username: string;
    name: string;
    is_bot: boolean;
    bio: string | null;
    avatar_url: string | null;
    is_verified: boolean;
    last_seen_at: string | null;
}

export interface AuthResponse {
    user: UserPublic;
    access_token: string;
    refresh_token: string;
}

export type PrivacyAction = 'avatar' | 'bio' | 'last_seen' | 'send_message' | 'add_to_group';

export type PrivacyMode = 'everyone' | 'nobody' | 'contacts';
export type PrivacyDecision = 'allow' | 'deny';

export interface PrivacyException {
    user: UserPublic;
    decision: PrivacyDecision;
}

export interface PrivacySettings {
    rules: Partial<Record<PrivacyAction, PrivacyMode>>;
    exceptions: Partial<Record<PrivacyAction, PrivacyException[]>>;
    block_settings: {
        avatar?: boolean;
        bio?: boolean;
        last_seen?: boolean;
    };
}

export interface BlockedUserEntry {
    user: UserPublic;
    created_at: string;
}

export interface RelationshipInfo {
    is_blocked: boolean;
    blocked_me: boolean;
    can_send_message: boolean;
}

export enum ChatType {
    DM = 'DM',
    GROUP = 'GROUP',
    CHANNEL = 'CHANNEL',
    SAVED = 'SAVED'
}

export interface Chat {
    id: number;
    chat_type: string;
    name: string | null;
    description: string | null;
    avatar_url: string | null;
    owner_id: number | null;
    is_public: boolean;
    created_at: string;
    updated_at: string;
    members: ChatMember[];
    member_count: number;
    pinned_message?: Message | null;
}

export interface ChatPreview {
    id: number;
    chat_type: string;
    name: string | null;
    description: string | null;
    avatar_url: string | null;
    is_public: boolean;
    member_count: number;
    last_message: Message | null;
    last_user: UserPublic | null;
    other_user: UserPublic | null;
    last_read_message_id?: number | null;
    unread_count?: number;
    pinned_message?: Message | null;
}

export interface MessageDraft {
    chat_id: number;
    content: string;
    reply_to_message_id: number | null;
    updated_at: string;
}
 
export interface ChatMember {
    chat_id: number;
    user_id: number;
    role: string;
    custom_nickname: string | null;
    permissions: number;
    can_send_messages: boolean;
    can_manage_messages: boolean;
    can_manage_members: boolean;
    can_manage_chat: boolean;
    joined_at: string;
    last_read_message_id: number | null;
    username?: string | null;
    name?: string | null;
    avatar_url?: string | null;
}

export interface ChatBan {
    chat_id: number;
    user_id: number;
    banned_by: number;
    reason: string | null;
    expires_at: string | null;
    created_at: string;
    username: string;
    name: string;
    avatar_url: string | null;
}

export interface PhotoMedia {
    type: 'Photo';
    file_id: string;
    file_url: string;
    width: number;
    height: number;
    file_size: number;
    thumbnail_url?: string | null;
    spoiler: boolean;
}

export interface DocumentMedia {
    type: 'Document';
    file_id: string;
    file_url: string;
    file_name: string;
    mime_type: string;
    file_size: number;
    thumbnail_url?: string | null;
}

export interface VideoMedia {
    type: 'Video';
    file_id: string;
    file_url: string;
    width: number;
    height: number;
    duration?: number | null;
    file_size: number;
    thumbnail_url?: string | null;
    supports_streaming: boolean;
}

export interface AudioMedia {
    type: 'Audio';
    file_id: string;
    file_url: string;
    duration?: number | null;
    file_name?: string | null;
    mime_type: string;
    file_size: number;
    thumbnail_url?: string | null;
    title?: string | null;
    artist?: string | null;
}

export interface VoiceMedia {
    type: 'Voice';
    file_id: string;
    file_url: string;
    duration?: number | null;
    file_size: number;
    waveform?: number[] | null;
}

export interface PollMedia {
    type: 'Poll';
    id?: number;
    question: string;
    options: PollOption[];
    allows_multiple: boolean;
    anonymous: boolean;
    is_quiz: boolean;
    explanation?: string | null;
    close_period?: number | null;
    correct_option_indexes?: number[] | null;
    has_voted?: boolean;
    user_voted_options?: number[];
    allow_revote: boolean;
    is_closed?: boolean;
    total_voters?: number | null;
}

export interface GeoMedia {
    type: 'Geo';
    latitude: number;
    longitude: number;
    title?: string | null;
    address?: string | null;
}

export interface ContactMedia {
    type: 'Contact';
    phone_number: string;
    first_name: string;
    last_name?: string | null;
    vcard?: string | null;
}

export interface StickerMedia {
    type: 'Sticker';
    file_id: string;
    file_url: string;
    width: number;
    height: number;
    emoji?: string | null;
    set_name?: string | null;
}

export interface GifMedia {
    type: 'Gif';
    file_id: string;
    file_url: string;
    width: number;
    height: number;
    duration?: number | null;
    file_size: number;
    preview_url?: string | null;
}

export type MessageMedia =
    | PhotoMedia
    | DocumentMedia
    | VideoMedia
    | AudioMedia
    | VoiceMedia
    | PollMedia
    | GeoMedia
    | ContactMedia
    | StickerMedia
    | GifMedia;

export type UploadedMedia = MessageMedia & { upload_id: string };

export interface MediaRef {
    type: 'Photo' | 'Video' | 'Document' | 'Audio' | 'Voice' | 'Gif' | 'Sticker';
    upload_id: string;
    spoiler?: boolean;
}

export type OutboundMedia = MediaRef | PollMedia | GeoMedia | ContactMedia;

export type VisualMedia = PhotoMedia | VideoMedia | GifMedia | StickerMedia;

export interface PendingAttachment {
    id: string;
    file: File;
    previewUrl: string | null;
    localMedia: MessageMedia;
}

export interface GifSearchResult {
    id: string;
    title: string;
    url: string;
    preview_url: string;
    width: number;
    height: number;
    size: number;
    source: string;
    search_query?: string;
}

export type GifItem = GifSearchResult;

export interface GifAttachmentPayload extends GifSearchResult {}

export interface RecentGif {
    id: number;
    user_id: number;
    gif_id: string;
    title: string;
    url: string;
    preview_url: string;
    width: number;
    height: number;
    size: number;
    source: string;
    search_query?: string;
    created_at: string;
}

export interface GifListPagination {
    total: number;
    count: number;
    offset: number;
    limit: number;
    has_more: boolean;
}

export interface GifListResponse {
    gifs: GifItem[];
    pagination: GifListPagination;
}

export interface RecentGifsResponse {
    gifs: RecentGif[];
    pagination: GifListPagination;
}

export interface MessageReaction {
    id: number;
    message_id: number;
    user_id: number;
    emoji: string;
    created_at: string;
}

export interface LinkPreview {
    url: string;
    title?: string;
    description?: string;
    site_name?: string;
    image_url?: string;
    favicon_url?: string;
}

export type MessageStatus = 'sending' | 'sent' | 'read' | 'failed';

export interface Message {
    id: number;
    chat_id: number;
    sender_id: number;
    reply_to_message_id: number | null;
    reply_to_message?: Message | null;
    content: string;
    is_edited: boolean;
    created_at: string;
    edited_at: string | null;
    media: MessageMedia[] | null;
    reactions: MessageReaction[] | null;
    status?: MessageStatus;
    status_error?: string;
    clientId?: string;
    new_chat_members?: UserPublic[] | null;
    left_chat_member?: UserPublic | null;
    new_chat_title?: string | null;
    delete_chat_photo?: boolean | null;
    chat_created_type?: string | null;
    migrate_to_chat_id?: number | null;
    migrate_from_chat_id?: number | null;
    pinned_message?: Message | null;
    pinned_message_removed?: boolean | null;
    views_count?: number | null;
}

export interface Poll {
    id: number;
    chat_id: number;
    message_id: number | null;
    question: string;
    allows_multiple: boolean;
    anonymous: boolean;
    is_quiz: boolean;
    explanation: string | null;
    is_closed: boolean;
    allow_revote: boolean;
    created_at: string;
    total_voters?: number | null;
}

export interface PollOption {
    id?: number;
    poll_id?: number;
    text: string;
    votes_count?: number;
    is_correct?: boolean | null;
    voters?: User[] | null;
    voters_count?: number;
}

export interface PaginatedResponse<T> {
    data: T[];
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
}

export interface InviteCode {
    code: string;
    chat_id: number;
    created_by: number;
    max_uses: number | null;
    uses_count: number;
    expires_at: string | null;
    is_active: boolean;
    created_at: string;
}

export interface InvitePreviewChat {
    id: number;
    chat_type: string;
    name: string | null;
    description: string | null;
    avatar_url: string | null;
    is_public: boolean;
    member_count: number;
}

export type InvitePreviewStatus = 'ok' | 'expired' | 'max_uses_reached' | 'inactive' | 'banned';

export interface InvitePreview {
    chat: InvitePreviewChat;
    invite: InviteCode;
    already_member: boolean;
    status: InvitePreviewStatus;
}


export interface News {
    id: number;
    title: string;
    content: string;
    media?: MessageMedia[];
    is_active: boolean;
    created_at: string;
    updated_at: string;
}

export interface NewsResponse {
    news: News;
    is_read: boolean;
}

export interface Bot {
    id: number;
    username: string;
    name: string;
    bio: string | null;
    avatar_url: string | null;
    owner_id: number;
    created_at: string;
}

export interface BotToken {
    id: number;
    bot_id: number;
    name: string;
    permissions: string[];
    created_at: string;
    last_used_at: string | null;
    is_active: boolean;
}

export interface BotWebhook {
    id: number;
    bot_id: number;
    url: string;
    secret: string | null;
    events: string[];
    is_active: boolean;
    created_at: string;
}

export interface CreateBotRequest {
    username: string;
    name: string;
    bio?: string | null;
}

export interface CreateBotTokenRequest {
    name: string;
    permissions?: string[];
}

export interface CreateBotTokenResponse {
    token: string;
    token_info: BotToken;
}

export interface CreateWebhookRequest {
    url: string;
    secret?: string | null;
    events?: string[];
}
