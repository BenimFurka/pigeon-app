<script lang="ts">
    import type { Message, ChatMember, MessageMedia } from '$lib/types/models';
    import { ChatType } from '$lib/types/models';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import MessageMenu from '$lib/components/menus/MessageMenu.svelte';
    import MediaList from '$lib/components/media/MediaList.svelte';
    import ReactionList from '$lib/components/shared/ReactionList.svelte';
    import LinkPreviewCard from '$lib/components/shared/LinkPreviewCard.svelte';
    import CodeMirrorEditor from '$lib/components/editor/CodeMirrorEditor.svelte';
    import { formatMessageTime } from '$lib/datetime';
    import { useProfile, useCurrentProfile } from '$lib/queries/profile';
    import { reactions } from '$lib/stores/reactions';
    import { readReceipts } from '$lib/stores/readReceipts';
    import { bubbles } from '$lib/stores/bubbles';
    import { menuStore, menuActions } from '$lib/stores/menu';
    import { polls } from '$lib/stores/polls';
    import { pendingEditMessageId } from '$lib/stores/hotkeys';
    import { requestFullEdit } from '$lib/stores/fullEdit';
    import { createEventDispatcher, tick } from 'svelte';
    import type { UserPublic } from '$lib/types/models';
    import { wsService } from '$lib/ws-service';
    import { _, format } from 'svelte-i18n';
    import { getServerUrl } from '$lib/config';
    import { getMediaTypeName } from '$lib/utils/media';
    import { formatCount } from '$lib/utils/count';
    import { Check, CheckCheck, CircleAlert, Eye, Link2, Maximize2 } from 'lucide-svelte';
    import Clock from '$lib/components/icons/Clock.svelte';
    import { renderMarkdown, renderMarkdownInline } from '$lib/utils/markdown';
    import { findInviteCodeInText } from '$lib/utils/invites';
    import { extractFirstLink } from '$lib/utils/linkPreview';
    import { supportsReadReceipts, isMessageRead } from '$lib/utils/readReceipts';
    import { requestJoinByInvite } from '$lib/stores/invitePrompt';
    import { requestProfileByUsername } from '$lib/stores/profilePrompt';
    import { retryFailedMessage, discardFailedMessage, sendQueuedMessage } from '$lib/services/messageSender';
    import { saveMessageToSaved } from '$lib/queries/messages';
    import { Permission, hasPermission, canSendAny } from '$lib/utils/permissions';
    
    // Props
    export let message: Message;
    export let showSender: boolean = true;
    export let groupPosition: string | 'single' | 'start' | 'middle' | 'end' = 'single';
    export let currentUserId: number | null = null;
    export let myMembership: ChatMember | undefined;
    export let replyToMessage: Message | null = null;
    export let chatId: number | null = null;
    export let chatType: string | null = null;
    export let pinnedMessageId: number | null = null;
    export let menuContext: string = 'main';

    // Event dispatcher
    const dispatch = createEventDispatcher();

    // State
    let sender: UserPublic | null = null;
    const profileQuery = useCurrentProfile();
    let replyToUser: UserPublic | null = null;
    let isEditing = false;
    let editContent = '';
    let editEditor: CodeMirrorEditor;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let touchDuration = 0;
    let isScrolling = false;
    let hasTouchEnded = false;
    let menuJustClosed = false;
    
    // Queries
    $: senderQuery = message.sender_id ? useProfile(message.sender_id, { enabled: !!message.sender_id && !isOwn }) : null;
    $: replyToUserQuery = replyToMessage?.sender_id ? useProfile(replyToMessage.sender_id, { enabled: !!replyToMessage.sender_id }) : null;

    // Computed values
    $: isOwn = message.sender_id == currentUserId;
    $: isAccentBubble = isOwn ? $bubbles.own === 'accent' : $bubbles.other === 'accent';
    $: isDeleted = false;
    $: isDm = chatType === ChatType.DM;
    $: isChannel = chatType === ChatType.CHANNEL;
    $: viewsCount = message.views_count ?? 0;
    $: showViews = isChannel && viewsCount > 0;
    $: viewsLabel = showViews ? formatCount(viewsCount) : '';
    $: viewsTitle = showViews
        ? $format('message.views_title', { values: { views: viewsCount } })
        : '';
    $: showReadReceipts = supportsReadReceipts(chatType);
    $: readersWatermark = showReadReceipts && chatId != null ? $readReceipts[chatId] ?? null : null;
    $: isRead = isOwn && isMessageRead(message.id, readersWatermark);
    $: messageStatus = (message as any).status as string | undefined;
    $: statusIcon = !isOwn
        ? null
        : messageStatus === 'failed'
          ? 'failed'
          : messageStatus === 'queued'
            ? 'queued'
            : messageStatus === 'sending'
              ? 'sending'
              : isRead
                ? 'read'
                : 'sent';
    $: canRetrySend = isOwn && messageStatus === 'failed' && Boolean(message.clientId);
    $: canSendQueued = isOwn && messageStatus === 'queued' && Boolean(message.clientId);
    $: sendError = statusIcon === 'failed' ? message.status_error ?? null : null;
    $: failedSendTitle = sendError
        ? `${$_('message.send_failed_retry')}: ${sendError}`
        : $_('message.send_failed_retry');
    $: isMenuOpen = $menuStore.openMenu?.messageId === message.id && $menuStore.openMenu.contextId === menuContext;
    $: messageReactions = $reactions[message.id] || message.reactions || [];
    $: canReply = Boolean(myMembership && canSendAny(myMembership.permissions));
    $: canEdit = isOwn;
    $: canDelete = isOwn || Boolean(myMembership && hasPermission(myMembership.permissions, Permission.DELETE_MESSAGES));
    $: canPin = isDm
        ? Boolean(myMembership)
        : Boolean(myMembership && hasPermission(myMembership.permissions, Permission.PIN_MESSAGES));
    $: canReact = Boolean(myMembership && hasPermission(myMembership.permissions, Permission.ADD_REACTIONS));
    $: canSave = chatType !== ChatType.SAVED && chatId != null && chatId > 0 && message.id > 0;
    $: isPinned = pinnedMessageId != null && pinnedMessageId === message.id;
    $: timeStr = formatMessageTime(message.created_at, $format);
    $: hasVisualMedia = hasMediaFiles(message.media || undefined);
    $: pollMedia = message.media?.find(m => m.type === 'Poll') as any;
    $: allowRevote = pollMedia?.allow_revote ?? false;
    $: hasVoted = currentUserId && $polls[message.id]?.hasVoted[currentUserId] || false;
    $: inviteCode = myMembership ? null : findInviteCodeInText(message.content);
    
    $: renderedContent = message.content ? renderMarkdown(message.content) : '';
    $: linkPreviewUrl = !isServiceMessage && !isEditing ? extractFirstLink(message.content) : null;
    
    $: renderedReplyContent = replyToMessage?.content ? renderMarkdownInline(replyToMessage.content, { mathPlaceholder: $_('common.formula') }) : '';

    $: isServiceMessage = Boolean(
        message.new_chat_members ||
        message.left_chat_member ||
        message.new_chat_title ||
        message.delete_chat_photo ||
        message.chat_created_type ||
        message.migrate_to_chat_id ||
        message.migrate_from_chat_id ||
        message.pinned_message
    );
    $: serviceMessageText = getServiceMessageText();

    // Reactive statements
    $: if (senderQuery && $senderQuery?.data) {
        sender = $senderQuery.data;
    }
    $: if (isOwn && $profileQuery.data) {
        sender = $profileQuery.data;
    }
    $: if (replyToUserQuery && $replyToUserQuery?.data) {
        replyToUser = $replyToUserQuery.data;
    }

    $: if ($pendingEditMessageId === message.id && canEdit && !isEditing) {
        handleEdit();
        pendingEditMessageId.set(null);
    }

    function hasMediaFiles(media: MessageMedia[] | undefined): boolean {
        if (!media || media.length === 0) return false;
        
        return media.some(item => {
            return item.type === 'Photo' || item.type === 'Video' || item.type === 'Gif';
        });
    }

    function isMobileDevice(): boolean {
        return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    }

    function getUrl(path: string): string {
        const baseUrl = getServerUrl();
        const cleanPath = path.startsWith('/') ? path.slice(1) : path;
        return `${baseUrl}/${cleanPath}`;
    }

    function getServiceMessageText(): string {
        if (message.new_chat_members && message.new_chat_members.length > 0) {
            const names = message.new_chat_members.map(m => m.name || m.username).join(', ');
            return `${names} ${message.new_chat_members.length === 1 ? $_('message.joined') : $_('message.joined_plural')}`;
        }
        if (message.left_chat_member) {
            const name = message.left_chat_member.name || message.left_chat_member.username;
            return `${name} ${$_('message.left')}`;
        }
        if (message.new_chat_title) {
            return `${$_('message.chat_renamed')} "${message.new_chat_title}"`;
        }
        if (message.delete_chat_photo) {
            return $_('message.photo_removed');
        }
        if (message.chat_created_type) {
            return message.chat_created_type === 'group' ? $_('message.group_created') : $_('message.channel_created');
        }
        if (message.pinned_message) {
            const pinnedText = message.pinned_message.content.trim()
                || (message.pinned_message.media && message.pinned_message.media.length > 0 ? $_('message.pinned_media') : '');
            const actorName = isOwn
                ? $_('message.you')
                : (sender?.name || sender?.username || '');
            const actorPrefix = actorName ? `${actorName} ` : '';
            const actionText = message.pinned_message_removed ? $_('message.unpinned_by') : $_('message.pinned_by');
            return pinnedText
                ? `${actorPrefix}${actionText}: ${pinnedText}`
                : `${actorPrefix}${actionText}`.trim();
        }
        return message.content || '';
    }

    function fallbackCopy(text: string) {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        
        try {
            document.execCommand('copy');
        } catch (err) {
            console.error('Failed to copy text:', err);
        }
        
        document.body.removeChild(textArea);
    }

    // Event handlers
    function handleReplyClick() {
        dispatch('reply', { messageId: message.id, senderId: message.sender_id });
    }

    function handleReplyPreviewClick() {
        if (message.reply_to_message_id != null) {
            dispatch('scrollTo', { messageId: message.reply_to_message_id });
        }
    }

    function handleAddReaction(emoji: string) {
        wsService.send({
            type: 'add_reaction',
            data: { message_id: message.id, emoji }
        });
    }

    function handleRemoveReaction(emoji: string) {
        if (currentUserId) {
            wsService.send({
                type: 'remove_reaction',
                data: { message_id: message.id, emoji }
            });
        }
    }

    function handleEdit() {
        isEditing = true;
        editContent = message.content || '';
        tick().then(() => editEditor.focusEditor());
    }

    function handleEditKeyDown(event: KeyboardEvent) {
        if (event.key === 'Escape') handleCancelEdit();
    }

    function handleEditEditorChange(event: CustomEvent<{ markdown: string }>) {
        editContent = event.detail.markdown;
    }

    function handleSaveEdit() {
        if (editContent.trim()) {
            wsService.send({
                type: 'edit_message',
                data: {
                    message_id: message.id,
                    content: editContent.trim()
                }
            });
            isEditing = false;
        }
    }

    function handleCancelEdit() {
        isEditing = false;
        editContent = '';
    }

    function handleExpandEdit() {
        const draft = editContent;
        isEditing = false;
        editContent = '';
        requestFullEdit(message, draft);
    }

    function handleDelete() {
        if (confirm($_('message.delete_confirm'))) {
            if ((messageStatus === 'failed' || messageStatus === 'queued') && message.clientId) {
                discardFailedMessage(message.clientId);
                return;
            }
            wsService.send({
                type: 'delete_message',
                data: { message_id: message.id }
            });
        }
    }

    function handleInviteClick() {
        if (inviteCode) requestJoinByInvite(inviteCode);
    }

    function handleRetrySend() {
        if (message.clientId) {
            void retryFailedMessage(message.clientId);
        }
    }

    function handleSendNow() {
        if (message.clientId) {
            void sendQueuedMessage(message.clientId);
        }
    }

    function handleUnvote() {
        wsService.unvotePoll(message.id);
    }

    function handlePin() {
        if (chatId != null && message.id > 0) {
            void wsService.pinMessage(chatId, message.id).catch((error) =>
                console.warn('[Message] Failed to pin', error)
            );
        }
    }

    function handleUnpin() {
        if (chatId != null && message.id > 0) {
            void wsService.unpinMessage(chatId, message.id).catch((error) =>
                console.warn('[Message] Failed to unpin', error)
            );
        }
    }

    function handleCopy() {
        const text = message.content || '';
        if (!text) return;
        
        navigator.clipboard.writeText(text).catch(() => {
            fallbackCopy(text);
        });
    }

    async function handleSave() {
        if (chatId == null || message.id <= 0) return;
        try {
            await saveMessageToSaved(chatId, message.id);
        } catch (e) {
            console.error('Failed to save message:', e);
        }
    }

    function handleSpoilerClick(e: MouseEvent | KeyboardEvent) {
        const target = e.target as HTMLElement;
        const mention = target.closest('.mention');
        if (mention) {
            const username = mention.getAttribute('data-username');
            if (username) {
                e.preventDefault();
                e.stopPropagation();
                requestProfileByUsername(username);
            }
            return;
        }
        const spoiler = target.closest('.spoiler');
        if (spoiler) {
            e.preventDefault();
            e.stopPropagation();
            spoiler.classList.toggle('revealed');
        }
    }

    function openMenu(e: MouseEvent | TouchEvent) {
        e.preventDefault();
        
        if (isScrolling) {
            return;
        }
        
        const mediaViewer = document.querySelector('.media-viewer-backdrop');
        if (mediaViewer) {
            return;
        }
        
        if (e.type === 'contextmenu' && hasTouchEnded && touchDuration > 300) {
            return;
        }
        
        const target = e.target as Element;
        const preventMenuElement = target.closest('[data-prevent-menu]');
        if (preventMenuElement) {
            return;
        }
        
        let clientX: number, clientY: number;
        
        if ('touches' in e && e.touches.length > 0) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        } else if ('changedTouches' in e && e.changedTouches.length > 0) {
            clientX = e.changedTouches[0].clientX;
            clientY = e.changedTouches[0].clientY;
        } else {
            clientX = (e as MouseEvent).clientX;
            clientY = (e as MouseEvent).clientY;
        }
        
        menuActions.openMenu(message.id, clientX, clientY, menuContext);
    }

    function handleClick(_e: MouseEvent | TouchEvent) {
        if (isMobileDevice()) {
            return;
        }
        
        return;
    }

    function handleTouchStart(e: TouchEvent) {
        if (!isMobileDevice()) return;
        
        const touch = e.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        touchStartTime = Date.now();
        isScrolling = false;
        hasTouchEnded = false;
        menuJustClosed = false;
    }

    function handleTouchMove(e: TouchEvent) {
        if (!isMobileDevice()) return;
        
        const touch = e.touches[0];
        const deltaX = Math.abs(touch.clientX - touchStartX);
        const deltaY = Math.abs(touch.clientY - touchStartY);
        
        if (deltaX > 15 || deltaY > 15) {
            isScrolling = true;
        }
    }

    function handleTouchEnd(e: TouchEvent) {
        if (!isMobileDevice()) return;
        
        hasTouchEnded = true;
        
        const touchEndTime = Date.now();
        touchDuration = touchEndTime - touchStartTime;
        
        const globalMenuJustClosed = (window as any).__menuJustClosed;
        
        if (menuJustClosed || globalMenuJustClosed) {
            return;
        }
        
        if (isScrolling) {
            return;
        }
        
        const mediaViewer = document.querySelector('.media-viewer-backdrop');
        if (mediaViewer) {
            return;
        }
        
        if (touchDuration > 300) {
            return;
        }
        
        const touch = e.changedTouches[0];
        const target = touch.target as Element;
        
        const currentMessage = e.currentTarget as Element;
        if (!currentMessage.contains(target)) {
            return;
        }
        
        const preventMenuElement = target.closest('[data-prevent-menu]');
        if (preventMenuElement) {
            return;
        }

        const interactiveElement = target.closest('.spoiler, a, .mention, button, input, textarea, select, [contenteditable="true"]');
        if (interactiveElement) {
            return;
        }

        menuActions.openMenu(message.id, touch.clientX, touch.clientY, menuContext);
    }
</script>

<svg width="0" height="0" style="position:absolute; width:0; height:0; overflow:hidden" aria-hidden="true" focusable="false">
    <symbol id="message-tail-filled" viewBox="0 0 11 20">
        <g transform="translate(9 -14)" fill="inherit" fill-rule="evenodd">
            <path d="M-6 16h6v17c-.193-2.84-.876-5.767-2.05-8.782-.904-2.325-2.446-4.485-4.625-6.48A1 1 0 01-6 16z" transform="matrix(1 0 0 -1 0 49)" id="corner-fill" fill="inherit"></path>
        </g>
    </symbol>
</svg>

<div class="message {isOwn ? 'own' : 'other'} {groupPosition} {isAccentBubble ? 'accent-bubble' : ''} {isDeleted ? 'deleted' : ''} {isServiceMessage ? 'service' : ''}"
     data-message-id={message.id}
     data-sender-id={message.sender_id}
     data-timestamp={message.created_at}
     on:contextmenu={openMenu}
     on:click={handleClick}
     on:touchstart={handleTouchStart}
     on:touchmove={handleTouchMove}
     on:touchend={handleTouchEnd}
     role="presentation">

    {#if isServiceMessage}
        <div class="service-message">
            <span class="service-text">{serviceMessageText}</span>
        </div>
    {:else}
        {#if (groupPosition === 'single' || groupPosition === 'end') && sender}
            <div class="avatar-wrapper">
                <Avatar
                    avatarUrl={sender.avatar_url}
                    size="small"
                    className="message-avatar"
                />
            </div>
        {/if}

        <div class="message-content">
            {#if showSender}
                <div class="sender">
                    {sender?.name || sender?.username || ''}
                </div>
            {/if}

            {#if isEditing}
                <div class="edit-container" data-prevent-menu>
                    {#if message.media && message.media.length > 0}
                        <div class="edit-media">
                            <MediaList media={message.media} {currentUserId} {message} />
                        </div>
                    {/if}
                    <!-- svelte-ignore a11y-no-static-element-interactions -->
                    <div class="edit-editor" on:keydown={handleEditKeyDown}>
                        <CodeMirrorEditor
                            bind:this={editEditor}
                            initialValue={editContent}
                            placeholder={$_('message.edit_placeholder')}
                            hotkeyAction="send_message"
                            on:change={handleEditEditorChange}
                            on:submit={handleSaveEdit}
                        />
                    </div>
                    <div class="edit-actions">
                        <button class="edit-btn save" data-prevent-menu on:click|stopPropagation={handleSaveEdit}>{$_('message.save')}</button>
                        <button class="edit-btn cancel" data-prevent-menu on:click|stopPropagation={handleCancelEdit}>{$_('message.cancel')}</button>
                        <button
                            class="edit-btn expand"
                            data-prevent-menu
                            title={$_('message_input.open_full_editor')}
                            aria-label={$_('message_input.open_full_editor')}
                            on:click|stopPropagation={handleExpandEdit}
                        >
                            <Maximize2 size={14} />
                        </button>
                    </div>
                </div>
            {:else if isDeleted}
                <div class="content deleted">
                    <em>{$_('message.deleted')}</em>
                </div>
            {:else}
                <div class="content bubble {hasVisualMedia ? 'has-media' : ''}">
                {#if message.reply_to_message_id}
                    <button
                        class="reply-preview"
                        data-prevent-menu
                        on:click|stopPropagation={handleReplyPreviewClick}
                        on:keydown={(e) => e.key === 'Enter' && handleReplyPreviewClick()}
                        type="button"
                    >
                        {#if replyToMessage && replyToMessage.media && replyToMessage.media.length > 0 && (replyToMessage.media[0].type === 'Photo' || replyToMessage.media[0].type === 'Video' || replyToMessage.media[0].type === 'Gif')}
                            <div class="reply-attachment-preview">
                                <img
                                    src={getUrl(replyToMessage.media[0].type === 'Gif'
                                        ? (replyToMessage.media[0].preview_url || replyToMessage.media[0].file_url)
                                        : (replyToMessage.media[0].thumbnail_url || replyToMessage.media[0].file_url)
                                    )}
                                    alt=""
                                    class="reply-thumbnail"
                                />
                            </div>
                        {/if}
                        <div class="reply-content-container">
                            {#if replyToMessage}
                                <div class="reply-indicator">
                                    {replyToMessage.sender_id === currentUserId ? $_('message.you') : (replyToUser?.name || replyToUser?.username || $_('member_list.user'))}
                                </div>
                                <div class="reply-content">
                                    {#if replyToMessage.media && replyToMessage.media.length > 0}
                                        <em class="attachment-type">{getMediaTypeName(replyToMessage.media[0], $_)}</em>
                                        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                                        {#if replyToMessage.content} <span class="reply-text-content markdown-inline">{@html renderedReplyContent}</span>{/if}
                                    {:else}
                                        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                                        <span class="reply-text-content markdown-inline">{@html renderedReplyContent}</span>
                                    {/if}
                                </div>
                            {:else}
                                <div class="reply-indicator">{$_('message.reply_not_loaded')}</div>
                            {/if}
                        </div>
                    </button>
                {/if}
                
                {#if message.media && message.media.length > 0}
                    <MediaList media={message.media} {currentUserId} {message} />
                {/if}
                
                
                <div class="message-row">
                    {#if message.content}
                        <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                        <div class="markdown-content" role="button" tabindex="0" on:click|stopPropagation={handleSpoilerClick} on:keydown={(e) => e.key === 'Enter' && handleSpoilerClick(e)}>{@html renderedContent}</div>
                    {/if}

                    {#if linkPreviewUrl}
                        <LinkPreviewCard url={linkPreviewUrl} />
                    {/if}

                    {#if sendError}
                        <div class="send-error">{sendError}</div>
                    {/if}

                    {#if messageReactions.length === 0}
                        <div class="bubble-footer">
                            {#if message.edited_at}
                                <span class="edited-time" title={$format('message.edited_at', { values: { date: new Date(message.edited_at).toLocaleString() } })}>
                                    {$_('message.edited')}
                                </span>
                            {/if}
                            {#if showViews}
                                <span class="views-count" title={viewsTitle}>
                                    <Eye size={13} />
                                    <span>{viewsLabel}</span>
                                </span>
                            {/if}
                            <span class="time">{timeStr}</span>
                            {#if statusIcon === 'queued'}
                                <span class="status-icon" title={$_('message.queued')}><Clock size={14} /></span>
                            {:else if statusIcon === 'sending'}
                                <span class="status-icon" title={$_('message.sending')}><Clock infinite={true} size={14} /></span>
                            {:else if statusIcon === 'failed'}
                                <button
                                    type="button"
                                    class="status-icon failed"
                                    title={failedSendTitle}
                                    aria-label={failedSendTitle}
                                    data-prevent-menu
                                    on:click|stopPropagation={handleRetrySend}
                                >
                                    <CircleAlert size={14} />
                                </button>
                            {:else if statusIcon === 'sent'}
                                <span class="status-icon" title={$_('message.sent')}><Check size={14} /></span>
                            {:else if statusIcon === 'read'}
                                <span class="status-icon read" title={$_('message.read')}><CheckCheck size={14} /></span>
                            {/if}
                        </div>
                    {/if}
                </div>

                {#if inviteCode}
                    <button
                        type="button"
                        class="invite-chip"
                        data-prevent-menu
                        on:click|stopPropagation={handleInviteClick}
                    >
                        <Link2 size={14} />
                        <span>{$_('invites.chip_join')}</span>
                    </button>
                {/if}

                {#if messageReactions.length > 0}
                    <div class="reactions-footer-row">
                        <ReactionList 
                            reactions={messageReactions} 
                            {currentUserId} 
                            messageId={message.id}
                            on:addReaction={(e) => { handleAddReaction(e.detail.emoji); }}
                            on:removeReaction={(e) => { handleRemoveReaction(e.detail.emoji); }}
                        />
                        
                        <div class="bubble-footer">
                            {#if message.edited_at}
                                <span class="edited-time" title={$format('message.edited_at', { values: { date: new Date(message.edited_at).toLocaleString() } })}>
                                    {$_('message.edited')}
                                </span>
                            {/if}
                            {#if showViews}
                                <span class="views-count" title={viewsTitle}>
                                    <Eye size={13} />
                                    <span>{viewsLabel}</span>
                                </span>
                            {/if}
                            <span class="time">{timeStr}</span>
                            {#if statusIcon === 'queued'}
                                <span class="status-icon" title={$_('message.queued')}><Clock size={14} /></span>
                            {:else if statusIcon === 'sending'}
                                <span class="status-icon" title={$_('message.sending')}><Clock infinite={true} size={14} /></span>
                            {:else if statusIcon === 'failed'}
                                <button
                                    type="button"
                                    class="status-icon failed"
                                    title={failedSendTitle}
                                    aria-label={failedSendTitle}
                                    data-prevent-menu
                                    on:click|stopPropagation={handleRetrySend}
                                >
                                    <CircleAlert size={14} />
                                </button>
                            {:else if statusIcon === 'sent'}
                                <span class="status-icon" title={$_('message.sent')}><Check size={14} /></span>
                            {:else if statusIcon === 'read'}
                                <span class="status-icon read" title={$_('message.read')}><CheckCheck size={14} /></span>
                            {/if}
                        </div>
                    </div>
                {/if}
                

                {#if groupPosition === 'single' || groupPosition === 'end'}
                    <svg class="bubble-tail" viewBox="0 0 11 20" width="11" height="20" aria-hidden="true" focusable="false">
                        <use href="#message-tail-filled" />
                    </svg>
                {/if}
            </div>
        {/if}

        </div>
    {/if}
</div>

{#if isMenuOpen && !isDeleted}
    <MessageMenu
        x={$menuStore.openMenu?.x || 0}
        y={$menuStore.openMenu?.y || 0}
        isOpen={true}
        canReply={canReply}
        canEdit={canEdit}
        canDelete={canDelete}
        canPin={canPin}
        canSave={canSave}
        canReact={canReact}
        isPinned={isPinned}
        messageId={message.id}
        {currentUserId}
        existingReactions={messageReactions}
        {allowRevote}
        {hasVoted}
        canRetry={canRetrySend}
        canSendNow={canSendQueued}
        on:close={menuActions.closeMenu}
        on:retry={() => { menuActions.closeMenu(); handleRetrySend(); }}
        on:send_now={() => { menuActions.closeMenu(); handleSendNow(); }}
        on:reply={() => { menuActions.closeMenu(); handleReplyClick(); }}
        on:edit={() => { menuActions.closeMenu(); handleEdit(); }}
        on:copy={() => { menuActions.closeMenu(); handleCopy(); }}
        on:save={() => { menuActions.closeMenu(); void handleSave(); }}
        on:delete={() => { menuActions.closeMenu(); handleDelete(); }}
        on:unvote={() => { menuActions.closeMenu(); handleUnvote(); }}
        on:pin={() => { menuActions.closeMenu(); handlePin(); }}
        on:unpin={() => { menuActions.closeMenu(); handleUnpin(); }}
        on:addReaction={(e) => { handleAddReaction(e.detail.emoji); }}
        on:removeReaction={(e) => { handleRemoveReaction(e.detail.emoji); }}
    />
{/if}

<style lang="scss">
    @use '../../../styles/markdown/markdown';

    .message {
        display: flex;
        align-items: flex-end;
        gap: 8px;
        position: relative;
    }

    .message.other {
        padding-left: 44px;
    }

    .message.own {
        padding-right: 44px;
    }

    .message.other:has(.avatar-wrapper) {
        padding-left: 4px;
    }

    .message.own:has(.avatar-wrapper) {
        padding-right: 4px;
    }

    .message:hover {
        background: var(--overlay-subtle);
    }

    .message.own { flex-direction: row-reverse; }

    .message:is(.middle, .end) .sender {
        display: none;
    }

    .message.service {
        padding: 8px 0 8px 0;
        justify-content: center;
    }

    .message.service:hover {
        background: transparent;
    }

    .service-message {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 4px 12px;
        background: var(--color-bg-elevated);
        border-radius: 12px;
        font-size: 0.85em;
        font-weight: 500;
        color: var(--color-text);
        opacity: 0.8;
        box-shadow: 0 1px 3px var(--shadow-color);
        width: fit-content;
        max-width: min(480px, 100%);
        min-width: 0;
        overflow: hidden;
    }

    .service-text {
        font-weight: 500;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        text-overflow: ellipsis;
        overflow-wrap: anywhere;
        text-align: center;
        line-height: 1.4;
    }

    .message-content { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    
    .sender {
        font-weight: 600;
        font-size: 0.85em;
        color: var(--color-text);
        margin-bottom: 4px;
        max-width: 60%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    
    .own .sender {
        margin-left: auto;
        margin-right: 8px;
    }
    
    .other .sender {
        margin-right: auto;
        margin-left: 8px;
    }

    .invite-chip {
        display: inline-flex;
        align-self: flex-start;
        align-items: center;
        gap: 6px;
        margin-top: 6px;
        padding: 5px 10px;
        border: none;
        border-radius: var(--radius-squircle);
        background: var(--bubble-accent-soft-bg, var(--color-accent-soft));
        color: var(--bubble-accent-fg, var(--color-accent));
        font-family: inherit;
        font-size: 0.85em;
        font-weight: 500;
        cursor: pointer;
        max-width: 100%;
        transition: background-color var(--transition-fast), filter var(--transition-fast);
    }

    .invite-chip:hover {
        filter: var(--hover-filter);
    }

    .invite-chip span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .reply-preview {
        border: none;
        padding: 4px 8px;
        margin-bottom: 6px;
        backdrop-filter: blur(2px);
        background-color: var(--bubble-chip-bg, var(--overlay-hover));
        border-left: 3px solid var(--bubble-chip-border, var(--overlay-border));
        border-radius: 6px;
        cursor: pointer;
        font-size: 0.8em;
        text-align: left;
        width: 100%;
        box-sizing: border-box;
        height: 3.0em;
        display: flex;
        align-items: center;
        gap: 8px;
        overflow: hidden;
        transition: background-color 0.2s;
    }

    .reply-preview:hover {
        background-color: var(--bubble-chip-bg-hover, var(--overlay-active));
    }
    
    .reply-attachment-preview {
        flex-shrink: 0;
        width: 2.5em;
        height: 2.5em;
        border-radius: 4px;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    
    .reply-thumbnail {
        width: 100%;
        height: 100%;
        object-fit: cover;
        filter: blur(1px);
    }
    
    .reply-content-container {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: center;
        height: 100%;
    }
    
    .reply-indicator {
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.2em;
    }
    
    .reply-content {
        white-space: nowrap;
        overflow: hidden;
        line-height: 1.2em;
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
    }
    
    .attachment-type {
        color: var(--bubble-fg-muted, var(--color-text-muted));
        font-style: italic;
        flex-shrink: 0;
    }
    
    .reply-text-content {
        display: block;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .content {
        white-space: pre-line;
        word-wrap: break-word;
        overflow-wrap: break-word;
        line-height: 1.4; 
    }

    .bubble {
        display: flex;
        flex-wrap: wrap;
        flex-direction: column;
        align-items: flex-end;
        justify-content: flex-end;
        position: relative;
        max-width: min(100%, 480px);
        padding: 6px 10px 4px 10px;
        line-height: 1.2;
        background: var(--bubble-bg, var(--overlay-subtle));
        min-width: 0;
        word-wrap: break-word;
        overflow-wrap: break-word;
    }

    .message-row {
        flex: 1 0 auto;
    }

    .bubble.has-media {
        padding: 0;
    }

    .bubble.has-media .markdown-content {
        padding: 6px 10px 4px 10px;
    }

    .bubble.has-media :global(.media-list) {
        width: 100%;
        min-width: 0;
        margin-bottom: 0;
        gap: 0;
    }

    .bubble.has-media :global(.visual-media-group) {
        width: 100%;
        border-radius: 0;
    }

    .bubble.has-media :global(.other-media-group) {
        width: 100%;
        gap: 0;
    }

    .bubble.has-media :global(.poll-container) {
        border-radius: 0;
    }

    .bubble.has-media :global(.reply-preview) {
        padding: 4px 8px;
        margin: 6px;
        margin-bottom: 6px;
    }

    .bubble.has-media .markdown-content {
        padding: 4px 10px;
    }

    .bubble.has-media :global(.bubble-footer) {
        padding: 0 10px 4px 10px;
        margin-top: 2px;
    }

    .bubble.has-media :global(.reactions-footer-row) {
        padding: 0;
    }

    .bubble.has-media :global(.reactions-footer-row) :global(.reactions) {
        padding: 0 10px 4px 10px;
        margin-top: 2px;
    }
    
    .message.own .bubble {
        max-width: min(calc(100% - 20px), 480px);
    }
    
    .message.other .bubble {
        max-width: min(calc(100% - 20px), 480px);
    }
    
    .message.own:has(.avatar-wrapper) .bubble {
        max-width: min(calc(100% - 20px), 480px);
    }
    
    .message.other:has(.avatar-wrapper) .bubble {
        max-width: min(calc(100% - 20px), 720px);
    }
    
    .bubble.has-media {
        max-width: min(calc(100% - 20px), 720px);
        min-width: 100px;
        width: fit-content;
    }
    
    .message.own:has(.avatar-wrapper) .bubble.has-media {
        max-width: min(calc(100% - 12px), 480px);
    }

    .message.other:has(.avatar-wrapper) .bubble.has-media {
        max-width: min(calc(100% - 12px), 480px);
    }
 
    .other .bubble { --bubble-bg: var(--bubble-other-bg); --bubble-fg: var(--bubble-other-fg); }
    .own .bubble { --bubble-bg: var(--bubble-own-bg); --bubble-fg: var(--bubble-own-fg); }

    .accent-bubble .bubble {
        --bubble-bg: var(--color-accent);
        --bubble-fg: var(--color-on-accent);
    }

    .other .bubble,
    .own .bubble {
        --bubble-chip-bg: var(--overlay-muted);
        --bubble-chip-bg-hover: var(--overlay-strong);
        --bubble-chip-border: var(--overlay-border);
        --bubble-card-bg: var(--surface-glass);
        --bubble-card-bg-hover: var(--color-bg-elevated);
        --bubble-card-border: transparent;
        --bubble-card-border-hover: var(--color-border);
        --bubble-reaction-own-bg: var(--color-accent);
        --bubble-reaction-own-border: var(--color-accent);
        --bubble-reaction-own-fg: var(--bubble-fg);
        --bubble-fg-muted: var(--color-text-muted);
        --bubble-control-bg: var(--color-accent);
        --bubble-control-border: var(--color-accent);
        --bubble-control-fg: var(--color-button-text);
        --bubble-spoiler-bg: var(--overlay-strong);
        --bubble-spoiler-bg-hover: var(--overlay-active);
        --bubble-accent-soft-bg: var(--color-accent-soft);
        --bubble-accent-fg: var(--color-accent);
    }

    .accent-bubble .bubble {
        --bubble-chip-bg: color-mix(in srgb, var(--bubble-fg) 16%, transparent);
        --bubble-chip-bg-hover: color-mix(in srgb, var(--bubble-fg) 26%, transparent);
        --bubble-chip-border: color-mix(in srgb, var(--bubble-fg) 24%, transparent);
        --bubble-card-bg: color-mix(in srgb, var(--bubble-fg) 10%, transparent);
        --bubble-card-bg-hover: color-mix(in srgb, var(--bubble-fg) 14%, transparent);
        --bubble-card-border: color-mix(in srgb, var(--bubble-fg) 18%, transparent);
        --bubble-card-border-hover: color-mix(in srgb, var(--bubble-fg) 22%, transparent);
        --bubble-reaction-own-bg: color-mix(in srgb, var(--bubble-fg) 88%, transparent);
        --bubble-reaction-own-border: color-mix(in srgb, var(--bubble-fg) 88%, transparent);
        --bubble-reaction-own-fg: var(--color-accent);
        --bubble-fg-muted: color-mix(in srgb, var(--bubble-fg) 62%, transparent);
        --bubble-control-bg: color-mix(in srgb, var(--bubble-fg) 88%, transparent);
        --bubble-control-border: color-mix(in srgb, var(--bubble-fg) 70%, transparent);
        --bubble-control-fg: var(--color-accent);
        --bubble-spoiler-bg: color-mix(in srgb, var(--bubble-fg) 20%, transparent);
        --bubble-spoiler-bg-hover: color-mix(in srgb, var(--bubble-fg) 30%, transparent);
        --bubble-accent-soft-bg: color-mix(in srgb, var(--bubble-fg) 16%, transparent);
        --bubble-accent-fg: var(--bubble-fg);
        --mention-fg: var(--bubble-fg);
        --mention-hover-bg: color-mix(in srgb, var(--bubble-fg) 22%, transparent);
    }

    .accent-bubble .bubble :global(.mention) {
        text-decoration: underline;
        text-decoration-color: var(--bubble-fg);
        text-underline-offset: 2px;
    }
    
    .other .bubble { margin-right: auto; }
    .own .bubble { margin-left: auto; }

    .message.other:is(.single) .bubble {  border-radius: 15px 15px 15px 0px;}
    .message.own:is(.single) .bubble { border-radius: 15px 15px 0px 15px; }
    
    .message.other:is(.end) .bubble {  border-radius: 5px 15px 15px 0px;}
    .message.own:is(.end) .bubble { border-radius: 15px 5px 0px 15px; }

    .message.own:is(.start) .bubble {  border-radius: 15px 15px 5px 15px;}
    .message.other:is(.start) .bubble {  border-radius: 15px 15px 15px 5px;}

    .message.other:is(.middle) .bubble {  border-radius: 5px 15px 15px 5px;}
    .message.own:is(.middle) .bubble {  border-radius: 15px 5px 5px 15px;}

    .bubble-footer {
        flex: 0 0 auto;
        margin-left: auto;
        margin-top: auto;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 0.7em;
        opacity: 0.7;
    }

    .views-count {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        margin-right: 2px;
    }

    .status-icon {
        display: inline-flex;
        opacity: 0.85;
    }
    .status-icon.read {
        opacity: 1;
    }

    button.status-icon.failed {
        background: none;
        border: none;
        padding: 0;
        cursor: pointer;
        color: var(--color-danger);
        opacity: 1;
        font: inherit;
    }

    .edited-time {
        margin-top: auto;
    }

    .send-error {
        color: var(--color-danger);
        font-size: 0.75em;
        opacity: 0.9;
        margin-top: 2px;
    }

    .message-row {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        width: 100%;
        gap: 6px;
    }

    .reactions-footer-row {
        align-items: center;
        display: flex;
        width: 100%;
        justify-content: space-between;
        gap: 8px;
        margin-top: auto;
    }

    .bubble-tail {
        position: absolute;
        width: 11px;
        height: 20px;
        bottom: -1px;
        pointer-events: none;
        fill: var(--bubble-bg, var(--overlay-subtle));
        shape-rendering: geometricPrecision;
    }

    .message.own:is(.single, .end) .bubble-tail {
        right: -8px;
        transform: scaleX(-1);
    }

    .message.other:is(.single, .end) .bubble-tail {
        left: -8px;
    }

    .edit-container {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-width: min(100%, 480px);
        padding: 8px;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-accent);
        border-radius: var(--radius-sm);
        width: fit-content;
    }

    .own .edit-container { margin-left: auto; color: var(--color-text); }
    .other .edit-container { margin-right: auto; }

    .own .edit-container :global(.cm-content),
    .own .edit-container :global(.cm-line) {
        color: var(--color-text) !important;
    }

    .own .edit-container :global(.cm-wrapper) {
        background: var(--color-bg) !important;
        border-color: var(--color-border) !important;
    }

    .own .edit-container .edit-btn.save { color: var(--color-button-text) !important; }
    .own .edit-container .edit-btn.cancel { color: var(--color-text) !important; border-color: var(--color-border) !important; }

    .edit-media {
        max-width: 100%;
        overflow: hidden;
        border-radius: var(--radius-sm);
        opacity: 0.95;
    }

    .edit-media :global(.media-list) {
        pointer-events: none;
    }
    
    .edit-editor {
        width: 100%;
        min-width: 0;
    }

    .edit-editor :global(.cm-wrapper) {
        background: var(--color-bg);
        border-color: var(--color-border);
    }
    
    .edit-input {
        background: var(--color-bg);
        border: none;
        border-radius: 4px;
        padding: 9px 8px;
        color: var(--color-text);
        font-size: 14px;
        width: 100%;
        box-sizing: border-box;
    }
    
    .edit-actions {
        display: flex;
        gap: 8px;
    }
    
    .edit-btn {
        padding: 4px 12px;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        font-size: 12px;
    }
    
    .edit-btn.save {
        background: var(--color-accent);
        color: var(--color-text);
    }
    
    .edit-btn.cancel {
        background: transparent;
        color: var(--color-text);
        border: 1px solid var(--color-border);
    }

    .edit-btn.expand {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: transparent;
        color: var(--color-text);
        border: 1px solid var(--color-border);
        padding: 4px 8px;
    }

    .own .bubble *:not(.code-block, .code-block *) {
        color: var(--bubble-fg);
    }

    .own .markdown-content :global(a),
    .own .markdown-content :global(a:visited) {
        color: var(--bubble-fg);
        text-decoration: underline;
    }

    .own .markdown-content :global(a:hover),
    .own .markdown-content :global(a:focus) {
        color: var(--bubble-fg);
        opacity: 0.9;
    }

    .own .markdown-content :global(hr) {
        border-top-color: var(--bubble-fg);
    }

    .own .markdown-content :global(table),
    .own .markdown-content :global(th),
    .own .markdown-content :global(td) {
        border-color: var(--bubble-fg);
    }

    .other .bubble *:not(.code-block, .code-block *) {
        color: var(--bubble-fg);
    }
    
    .avatar-wrapper {
        flex-shrink: 0;
    }
    
    .avatar-spacer {
        width: 32px;
        flex-shrink: 0;
    }
    
    .message-avatar {
        width: 32px !important;
        height: 32px !important;
    }
    
    @media (max-width: 768px) {
        .bubble.has-media {
            max-width: min(98%, 600px);
            min-width: 80px;
            width: fit-content;
        }
    }

    @media (max-width: 480px) {
        .bubble.has-media {
            max-width: min(100%, 500px);
            min-width: 60px;
            width: fit-content;
        }
    }
</style>
