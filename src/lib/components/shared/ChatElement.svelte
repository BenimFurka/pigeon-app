<script lang="ts">
    import type { ChatPreview } from '$lib/types/models';
    import { useQueryClient } from '@tanstack/svelte-query';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import { createEventDispatcher, onDestroy } from 'svelte';
    import { presence } from '$lib/stores/presence';
    import { get } from 'svelte/store';
    import { isOlderThan, formatChatListTime } from '$lib/datetime';
    import { ChatType } from '$lib/types/models';
    import { _, format } from 'svelte-i18n';
    import { getServerUrl } from '$lib/config';
    import { getMediaTypeName } from '$lib/utils/media';
    import { renderMarkdownInline } from '$lib/utils/markdown';
    import { formatCount } from '$lib/utils/count';
    import { Eye, Bookmark } from 'lucide-svelte';
    import { draftsMap } from '$lib/stores/drafts';

    // Props
    export let chat: ChatPreview;
    export let selected: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher<{ select: { chat: ChatPreview } }>();

    // Stores
    const queryClient = useQueryClient();
    const presenceStore = { subscribe: presence.subscribe };

    // State
    let isOnline = false;
    let lastMessageTime = '';
    let unsubscribePresence = () => {};

    // Computed values
    $: counterpartId = chat.chat_type === ChatType.DM ? chat.other_user?.id ?? null : null;
    $: isSaved = chat.chat_type === ChatType.SAVED;
    $: draft = $draftsMap[Number(chat.id)];
    $: renderedDraftContent = draft?.content ? renderMarkdownInline(draft.content, { mathPlaceholder: $_('common.formula') }) : '';
    $: renderedLastMessageContent = chat.last_message?.content ? renderMarkdownInline(chat.last_message.content, { mathPlaceholder: $_('common.formula') }) : '';

    $: lastMessageViews = chat.chat_type === ChatType.CHANNEL ? chat.last_message?.views_count ?? 0 : 0;
    $: lastMessageViewsLabel = lastMessageViews <= 0 ? '' : formatCount(lastMessageViews);

    $: {
        if (chat.chat_type === ChatType.DM && counterpartId) {
            const presenceData = get(presenceStore)[counterpartId];
            if (!presenceData || isOlderThan(presenceData.updatedAt, { minutes: 5 })) {
                queryClient.invalidateQueries({ 
                    queryKey: ['presence', counterpartId] 
                });
            }
        }
        
        if (chat.last_message?.created_at) {
            lastMessageTime = formatChatListTime(chat.last_message.created_at, $format);
        } else {
            lastMessageTime = '';
        }
    }

    $: if (chat.chat_type === ChatType.DM) {
        const counterpartId = chat.other_user?.id ?? null;
        if (typeof counterpartId === 'number') {
            unsubscribePresence();
            
            unsubscribePresence = presence.subscribe(($presence) => {
                const record = counterpartId ? $presence[counterpartId] : undefined;
                isOnline = Boolean(record?.online);
            });
            
            const record = get(presenceStore)[counterpartId];
            isOnline = Boolean(record?.online);
        } else {
            unsubscribePresence();
            isOnline = false;
        }
    }

    // Lifecycle hooks
    onDestroy(() => {
        unsubscribePresence();
    });

    // Event handlers
    function handleClick() {
        dispatch('select', { chat });
    }

    function handleKeydown(event: KeyboardEvent) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            dispatch('select', { chat });
        }
    }

    // Utility functions
    function getUrl(path: string): string {
        const baseUrl = getServerUrl();
        const cleanPath = path.startsWith('/') ? path.slice(1) : path;
        return `${baseUrl}/${cleanPath}`;
    }
</script>

<div 
    class="chat-element no-text-select {selected ? 'selected' : ''}" 
    role="button" 
    tabindex="0"
    on:click={handleClick}
    on:keydown={handleKeydown}
>
    <div class="avatar-wrapper">
        {#if isSaved}
            <div class="saved-avatar" aria-hidden="true"><Bookmark size={22} /></div>
        {:else}
            <Avatar avatarUrl={chat.other_user && chat.chat_type === "DM" ? chat.other_user.avatar_url : chat.avatar_url} size={48} />
        {/if}
        {#if chat.chat_type === ChatType.DM && isOnline}
            <span class="online-dot" aria-hidden="true"></span>
        {/if}
    </div>
    <div class="chat-info">
        <div class="chat-header">
            <span class="chat-name">{isSaved ? $_('chat.saved') : chat.other_user && chat.chat_type === "DM" ? chat.other_user.name : chat.name}</span>
            <span class="header-right">
                {#if typeof chat.unread_count === 'number' && chat.unread_count > 0}
                    <span class="unread-badge" aria-label="{chat.unread_count} {$_('chat_element.unread_count')}">{chat.unread_count > 99 ? '99+' : chat.unread_count}</span>
                {/if}
                {#if lastMessageTime}
                    <span class="timestamp">{lastMessageTime}</span>
                {/if}
            </span>
        </div>
        <div class="last-message">
            {#if draft}
                <span class="last-message-content draft-preview">
                    <span class="draft-label">{$_('chat_element.draft')}:</span>
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                    <span class="message-text-preview markdown-inline">{@html renderedDraftContent}</span>
                </span>
            {:else if chat.last_message}
                {#if chat.last_user && !isSaved}
                    <span class="sender-name">{chat.last_user.name}: </span>
                {/if}
                {#if chat.last_message.media && chat.last_message.media.length > 0}
                    <span class="last-message-content">
                        {#if chat.last_message.media[0].type === 'Photo' || chat.last_message.media[0].type === 'Video' || chat.last_message.media[0].type === 'Gif'}
                            <img 
                                src={getUrl(chat.last_message.media[0].type === 'Gif' 
                                    ? (chat.last_message.media[0].preview_url || chat.last_message.media[0].file_url)
                                    : (chat.last_message.media[0].thumbnail_url || chat.last_message.media[0].file_url)
                                )} 
                                alt="" 
                                class="mini-thumbnail"
                            />
                        {/if}
                        <em class="attachment-type">{getMediaTypeName(chat.last_message.media[0], $_)}</em>
                        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                        {#if chat.last_message.content} <span class="message-text-preview markdown-inline">{@html renderedLastMessageContent}</span>{/if}
                    </span>
                {:else}
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                    <span class="last-message-content"><span class="message-text-preview markdown-inline">{@html renderedLastMessageContent}</span></span>
                {/if}
                {#if lastMessageViewsLabel}
                    <span class="views-count">
                        <Eye size={12} />
                        <span>{lastMessageViewsLabel}</span>
                    </span>
                {/if}
            {:else}
                <span class="last-message empty">{$_('chat_element.no_messages')}</span>
            {/if}
        </div>  
    </div>
</div>

<style lang="scss">
    .chat-element {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 14px;
        cursor: pointer;
        border-radius: 0;
        transition: background-color var(--transition-fast);
        min-height: 64px;
        max-height: 64px;
        height: auto;
        box-sizing: border-box;
        width: 100%;
        outline: none;
    }

    .avatar-wrapper {
        position: relative;
        display: inline-flex;
        --online-dot-size: 14px;
    }

    .saved-avatar {
        --avatar-radius: var(--radius-squircle, 22.7%);
        width: 48px;
        height: 48px;
        border-radius: var(--avatar-radius);
        background: var(--color-accent-soft);
        color: var(--color-accent);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .online-dot {
        position: absolute;
        bottom: calc(var(--online-dot-size) * -0.2);
        right: calc(var(--online-dot-size) * -0.2);
        width: var(--online-dot-size);
        height: var(--online-dot-size);
        border-radius: 50%;
        background: var(--color-online);
        border: var(--online-dot-border, 2px) solid var(--color-bg);
    }

    .chat-element .sender-name {
        font-weight: 500;
    }

    .chat-element:hover {
        background: var(--overlay-hover);
    }

    .chat-element.selected {
        background: var(--color-accent-soft);
    }

    .chat-info {
        display: flex;
        flex-direction: column;
        white-space: nowrap;
        overflow: hidden;
        flex: 1;
        min-width: 0;
        position: relative;
    }
    
    .chat-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        width: 100%;
        min-width: 0;
    }

    .header-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
    }

    .unread-badge {
        min-width: 10px;
        height: 18px;
        padding: 0 5px;
        border-radius: 9px;
        background: var(--color-accent);
        color: var(--color-button-text);
        font-size: 0.7em;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }
        
    .chat-name {
        color: var(--color-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-weight: 500;
        flex: 1;
        min-width: 0;
    }
    
    .timestamp {
        color: var(--color-text-muted);
        opacity: 0.7;
        font-size: 0.75em;
        white-space: nowrap;
        margin-left: 8px;
        flex-shrink: 0;
        transition: color var(--transition-fast), opacity var(--transition-fast);
    }
    
    .last-message {
        color: var(--color-text-muted);
        opacity: 0.7;
        font-size: 0.8em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
        box-sizing: border-box;
        margin-top: 2px;
        display: flex;
        align-items: center;
        gap: 4px;
        transition: color var(--transition-fast), opacity var(--transition-fast);
    }
    
    .last-message-content {
        display: flex;
        align-items: center;
        gap: 4px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        flex: 1;
        min-width: 0;
    }
    
    .chat-element.selected .last-message,
    .chat-element.selected .sender-name,
    .chat-element.selected .chat-name,
    .chat-element.selected .timestamp {
        opacity: 1;
    }
    
    .mini-thumbnail {
        width: 1.2em;
        height: 1.2em;
        border-radius: 2px;
        object-fit: cover;
        filter: blur(0.5px);
        flex-shrink: 0;
    }
    
    .attachment-type {
        font-style: italic;
        opacity: 0.8;
    }
    
    .last-message.empty {
        font-style: italic;
        opacity: 0.5;
    }

    .draft-label {
        color: var(--color-accent);
        font-weight: 500;
        flex-shrink: 0;
    }

    .draft-preview .message-text-preview {
        color: var(--color-text);
    }

    .views-count {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        margin-left: auto;
        padding-left: 6px;
    }
    
    .message-text-preview {
        display: inline;
    }

</style>
