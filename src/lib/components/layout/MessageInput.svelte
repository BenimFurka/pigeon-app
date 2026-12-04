<script lang="ts">
    import { session } from '$lib/session';
    import { wsService } from '$lib/ws-service';
    import type { Message, MessageMedia, PendingAttachment, ChatMember, UploadedMedia } from '$lib/types/models';
    import { createEventDispatcher } from 'svelte';
    import { Send, Paperclip, ImagePlay, Smile, Maximize2 } from 'lucide-svelte';
    import AttachmentModal from '$lib/components/forms/modals/AttachmentModal.svelte';
    import MobileAttachmentPanel from '$lib/components/media/MobileAttachmentPanel.svelte';
    import GifPicker from '$lib/components/media/GifPicker.svelte';
    import EmojiPicker from '$lib/components/media/EmojiPicker.svelte';
    import type { GifItem } from '$lib/types/models';
    import { _ } from 'svelte-i18n';
    import { config } from '$lib/config';
    import { toAbsoluteMediaUrl } from '$lib/media-cache';
    import { createPendingAttachment, getMediaTypeName, toOutboundMediaList } from '$lib/utils/media';
    import { galleryMockEnabled, isAndroidTauri, readGalleryFile, type GalleryMediaItem } from '$lib/utils/gallery';
    import { sendMessageWithAttachments } from '$lib/services/messageSender';
    import { hotkeys } from '$lib/stores/hotkeys';
    import CodeMirrorEditor from '$lib/components/editor/CodeMirrorEditor.svelte';
    import { renderMarkdownInline } from '$lib/utils/markdown';
    import { ALL_PERMISSIONS, Permission, hasPermission } from '$lib/utils/permissions';

    // Props
    export let chatId: number | null = null;
    export let chatContext: {
        replyToMessage: Message | null;
        isMobile: boolean;
        onClearReply: () => void;
        onUserClick: (event: CustomEvent) => void;
    };
    export let allowFullEditor: boolean = true;
    export let myMembership: ChatMember | undefined = undefined;
    
    // Event dispatcher
    const dispatch = createEventDispatcher();

    // State
    let editorComponent: CodeMirrorEditor;
    let currentMarkdown = '';
    let attachmentModalOpen = false;
    let gifDropdownOpen = false;
    let gifButtonRef: HTMLButtonElement;
    let emojiPickerOpen = false;
    let emojiButtonRef: HTMLButtonElement;
    let isTyping = false;
    let typingTimeout: ReturnType<typeof setTimeout> | null = null;
    let pastedText = '';
    let pastedFiles: File[] = [];
    let composerPending: PendingAttachment[] = [];
    let isSending = false;
    let mobileAttachOpen = false;
    let mobileSelection: { media: GalleryMediaItem[]; files: File[] } = { media: [], files: [] };

    // Computed values
    $: replyToMessage = chatContext.replyToMessage;
    $: isMobile = chatContext.isMobile;
    $: showFullEditor = allowFullEditor && $config.app.experimental.enableFullEditor;
    $: sendKeyBinding = $hotkeys.send_message;
    $: permissionsMask = myMembership?.permissions ?? ALL_PERMISSIONS;
    $: canAttachFiles = hasPermission(permissionsMask, Permission.SEND_PHOTO)
        || hasPermission(permissionsMask, Permission.SEND_VIDEO)
        || hasPermission(permissionsMask, Permission.SEND_AUDIO)
        || hasPermission(permissionsMask, Permission.SEND_DOCUMENTS);
    $: canSendGifs = hasPermission(permissionsMask, Permission.SEND_GIFS);
    $: mobileSelectionCount = mobileSelection.media.length + mobileSelection.files.length;

    $: placeholderKey = replyToMessage
        ? (isMobile ? 'message_input.write_reply_short' : 'message_input.write_reply')
        : (isMobile ? 'message_input.write_message_short' : 'message_input.write_message');
    $: renderedReplyContent = replyToMessage?.content ? renderMarkdownInline(replyToMessage.content, { mathPlaceholder: $_('common.formula') }) : '';

    $: mentionItems = (() => {
        const ctx = chatContext as any;
        const members = ctx?.chat?.members ?? [];
        const fromMembers = members
            .filter((m: any) => m?.username)
            .map((m: any) => ({ userId: m.user_id, username: m.username, name: m.name ?? null, avatarUrl: m.avatar_url ?? null }));
        if (fromMembers.length > 0) return fromMembers;
        const other = ctx?.selectedChat?.other_user;
        return other?.username
            ? [{ userId: other.id, username: other.username, name: other.name ?? null, avatarUrl: other.avatar_url ?? null }]
            : [];
    })();

    function getUrl(path: string): string {
        return toAbsoluteMediaUrl(path);
    }

    function formatSendKeyHint(binding: any): string {
        if (!binding) return $_('message_input.send_enter');
        const parts: string[] = [];
        if (binding.ctrl) parts.push('Ctrl');
        if (binding.alt) parts.push('Alt');
        if (binding.shift) parts.push('Shift');
        if (binding.meta) parts.push('Meta');
        parts.push(binding.key === ' ' ? 'Space' : binding.key);
        const keyStr = parts.join('+');
        return $_('message_input.send_enter').replace('Enter', keyStr);
    }

    export function focus() {
        editorComponent.focusEditor();
    }

    export function getValue(): string {
        return currentMarkdown;
    }
    
    export function setMarkdown(md: string) {
        currentMarkdown = md;
        editorComponent.setEditorMarkdown(md);
    }

    export function openComposerWith(content: string, pending: PendingAttachment[]) {
        if (!content.trim() && pending.length === 0) return;
        pastedText = content;
        pastedFiles = [];
        composerPending = pending;
        attachmentModalOpen = true;
    }

    export async function handleSubmit(_attachmentIds?: number[], media?: MessageMedia[]) {
        const content = currentMarkdown.trim();

        if (mobileAttachOpen && (content || mobileSelectionCount > 0)) {
            if (mobileSelectionCount > 0) {
                await sendMobileSelection(content);
                return;
            }
            mobileAttachOpen = false;
            mobileSelection = { media: [], files: [] };
        }

        if (!chatId) {
            if (!content && !media?.length) return;

            dispatch('ephemeralSend', { content, media });
            editorComponent.clearEditor();
            currentMarkdown = '';
            dispatch('clearReply');
            chatContext.onClearReply();

            queueMicrotask(() => editorComponent.focusEditor());
            return;
        }
        
        if (content.startsWith('ws-custom:')) {
            try {
                const jsonStr = content.substring('ws-custom:'.length).trim();
                const customMessage = JSON.parse(jsonStr);
                
                wsService.send(customMessage);

                editorComponent.clearEditor();
                currentMarkdown = '';
                dispatch('clearReply');
                chatContext.onClearReply();
                
                queueMicrotask(() => editorComponent.focusEditor());
                return;
            } catch (error) {
                console.error('Failed to parse custom WebSocket message:', error);
            }
        }
        
        if (!content && !media?.length) {
            return;
        }

        if (isSending) return;

        if (wsService.getStatus() !== 'connected') {
            console.error('[MessageInput] WebSocket not connected, message not sent');
            alert($_('message_input.send_failed_not_connected'));
            return;
        }

        const replyTo = replyToMessage?.id ?? undefined;

        session.addOptimisticMessage(chatId, content, {
            reply_to: replyTo,
            media: media?.length ? media : undefined,
        });

        const messageData: any = {
            chat_id: chatId,
            content,
            reply_to: replyToMessage?.id,
        };

        if (media?.length) messageData.media = toOutboundMediaList(media);

        try {
            await wsService.send({ type: 'send_message', data: messageData });
        } catch (err) {
            console.error('[MessageInput] Failed to send message:', err);
            alert($_('message_input.send_failed_unknown'));
            return;
        }
        
        editorComponent.clearEditor();
        currentMarkdown = '';
        dispatch('clearReply');
        chatContext.onClearReply();
        
        sendTyping(false);
        queueMicrotask(() => editorComponent.focusEditor());
    }

    function handleEditorChange(event: CustomEvent<{ markdown: string }>) {
        currentMarkdown = event.detail.markdown;
        if (!chatId) return;
        
        if (!isTyping) {
            sendTyping(true);
            isTyping = true;
        }
        
        if (typingTimeout) clearTimeout(typingTimeout);
        
        typingTimeout = setTimeout(() => {
            sendTyping(false);
            isTyping = false;
        }, 2000);
    }

    function handleEditorSubmit() {
        handleSubmit();
    }

    async function handleAttachmentSent(event: CustomEvent<{ content: string; pending: PendingAttachment[] }>) {
        const { content, pending } = event.detail;
        attachmentModalOpen = false;
        pastedText = '';
        pastedFiles = [];
        composerPending = [];

        if (!content && pending.length === 0) return;

        if (!chatId) {
            dispatch('ephemeralSend', { content, pending });
            return;
        }

        if (isSending) return;
        if (wsService.getStatus() !== 'connected') {
            console.error('[MessageInput] WebSocket not connected, attachments not sent');
            alert($_('message_input.send_failed_not_connected'));
            return;
        }

        isSending = true;
        try {
            await sendMessageWithAttachments({
                chatId,
                content,
                replyTo: replyToMessage?.id ?? undefined,
                pending,
            });
            dispatch('clearReply');
            chatContext.onClearReply();
        } catch (err) {
            console.error('[MessageInput] Failed to send message with attachments:', err);
        } finally {
            isSending = false;
        }
        queueMicrotask(() => editorComponent.focusEditor());
    }

    async function sendMobileSelection(content: string) {
        const { media, files } = mobileSelection;
        if ((!content && media.length === 0 && files.length === 0) || isSending) return;

        if (chatId && wsService.getStatus() !== 'connected') {
            console.error('[MessageInput] WebSocket not connected, attachments not sent');
            alert($_('message_input.send_failed_not_connected'));
            return;
        }

        isSending = true;
        try {
            const pending: PendingAttachment[] = [];
            for (const item of media) {
                pending.push(createPendingAttachment(await readGalleryFile(item)));
            }
            for (const file of files) {
                pending.push(createPendingAttachment(file));
            }

            if (!chatId) {
                dispatch('ephemeralSend', { content, pending });
            } else {
                await sendMessageWithAttachments({
                    chatId,
                    content,
                    replyTo: replyToMessage?.id ?? undefined,
                    pending,
                });
                dispatch('clearReply');
                chatContext.onClearReply();
            }

            editorComponent.clearEditor();
            currentMarkdown = '';
            mobileAttachOpen = false;
            mobileSelection = { media: [], files: [] };
            sendTyping(false);
        } catch (err) {
            console.error('[MessageInput] Failed to send mobile attachments:', err);
            alert($_('message_input.send_failed_unknown'));
        } finally {
            isSending = false;
        }
    }

    function handleMobileAttachClose() {
        mobileAttachOpen = false;
        mobileSelection = { media: [], files: [] };
    }

    function handleMobileSelection(event: CustomEvent<{ media: GalleryMediaItem[]; files: File[] }>) {
        mobileSelection = event.detail;
    }

    function handleModalClose() {
        attachmentModalOpen = false;
        pastedText = '';
        pastedFiles = [];
        composerPending = [];
    }

    function handleModalOpenFullEditor(event: CustomEvent<{ content: string; pending: PendingAttachment[] }>) {
        dispatch('openFullEditor', event.detail);
    }

    function handleGifSelected(event: CustomEvent<{ gif: GifItem; media: UploadedMedia | null }>) {
        const { gif, media } = event.detail;
        if (!media) return;
        dispatch('gifSelected', { gif });
        handleSubmit(undefined, [media]);
    }

    function openAttachmentModal() {
        if (isMobile && (isAndroidTauri() || galleryMockEnabled())) {
            mobileAttachOpen = true;
            mobileSelection = { media: [], files: [] };
            return;
        }
        attachmentModalOpen = true;
    }

    function toggleGifDropdown(event: MouseEvent) {
        event.stopPropagation();
        if (chatId) gifDropdownOpen = !gifDropdownOpen;
    }
    
    function toggleEmojiPicker(event: MouseEvent) {
        event.stopPropagation();
        emojiPickerOpen = !emojiPickerOpen;
        if (emojiPickerOpen) gifDropdownOpen = false;
    }

    function handleEmojiSelect(event: CustomEvent<{ emoji: string }>) {
        currentMarkdown += event.detail.emoji;
        editorComponent.setEditorMarkdown(currentMarkdown);
        emojiPickerOpen = false;
        queueMicrotask(() => editorComponent.focusEditor());
    }

    function handlePaste(event: ClipboardEvent) {
        const items = event.clipboardData?.items;
        if (!items) return;

        const files: File[] = [];
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.kind === 'file' && item.type) {
                const file = item.getAsFile();
                if (file) files.push(file);
            }
        }

        if (files.length > 0) {
            event.preventDefault();
            pastedText = currentMarkdown;
            pastedFiles = files;
            currentMarkdown = '';
            editorComponent.setEditorMarkdown('');
            attachmentModalOpen = true;
        }
    }
    
    function sendTyping(isTyping: boolean) {
        if (!chatId) return;
        wsService.send({
            type: 'typing',
            data: { chat_id: chatId, is_typing: isTyping }
        });
    }
    
    function handleCancelReply() {
        chatContext.onClearReply();
    }

    function handleOpenFullEditor() {
        dispatch('openFullEditor', { content: currentMarkdown });
    }
</script>

<div class="message-input-container">
    {#if replyToMessage}
        <div class="reply-preview">
            {#if replyToMessage.media && replyToMessage.media.length > 0 && (replyToMessage.media[0].type === 'Photo' || replyToMessage.media[0].type === 'Video' || replyToMessage.media[0].type === 'Gif')}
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
            <div class="reply-info">
                <span class="reply-label">{$_('message_input.reply_to')}:</span>
                <div class="reply-content-container">
                    <div class="reply-content">
                        {#if replyToMessage.media && replyToMessage.media.length > 0}
                            <em class="attachment-type">{getMediaTypeName(replyToMessage.media[0], $_)}</em>
                        {/if}
                        {#if renderedReplyContent}
                            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                            <span class="reply-text-content markdown-inline">{@html renderedReplyContent}</span>
                        {/if}
                    </div>
                </div>
            </div>
            <button class="cancel-reply" on:click={handleCancelReply} title={$_('message_input.cancel_reply')}>×</button>
        </div>
    {/if}

    {#if mobileAttachOpen}
        <MobileAttachmentPanel
            allowedPermissions={permissionsMask}
            on:close={handleMobileAttachClose}
            on:selection={handleMobileSelection}
        />
    {/if}

    <div class="input-wrapper" on:paste={handlePaste}>
        {#if canAttachFiles}
        <button
            class="icon-button"
            on:click={openAttachmentModal}
            title={$_('message_input.attach_file')}
            aria-label={$_('message_input.attach_file')}
            type="button"
        >
            <Paperclip size={18} />
        </button>
        {/if}
        
        <div class="editor-wrapper">
            
            <CodeMirrorEditor
                hotkeyAction="send_message"
                bind:this={editorComponent}
                placeholder={$_(placeholderKey)}
                mentionCandidatesProp={mentionItems}
                on:change={handleEditorChange}
                on:submit={handleEditorSubmit}
            />
        </div>

        {#if showFullEditor}
            <button
                class="icon-button full-editor-button"
                on:click={handleOpenFullEditor}
                title={$_('message_input.open_full_editor')}
                aria-label={$_('message_input.open_full_editor')}
                type="button"
            >
                <Maximize2 size={18} />
            </button>
        {/if}

        <div class="gif-button-container">
            <button
                bind:this={emojiButtonRef}
                class="icon-button"
                on:click={toggleEmojiPicker}
                title={$_('message_input.select_emoji')}
                aria-label={$_('message_input.select_emoji')}
                type="button"
            >
                <Smile size={18} />
            </button>
            <EmojiPicker
                open={emojiPickerOpen}
                isMobile={isMobile}
                triggerButton={emojiButtonRef}
                on:close={() => (emojiPickerOpen = false)}
                on:select={handleEmojiSelect}
            />
        </div>

        {#if canSendGifs}
        <div class="gif-button-container">
            <button
                bind:this={gifButtonRef}
                class="icon-button"
                on:click={toggleGifDropdown}
                disabled={!chatId}
                title={$_('message_input.select_gif')}
                aria-label={$_('message_input.open_gif_panel')}
                type="button"
            >
                <ImagePlay size={18} />
            </button>
            
            {#if chatId}
                <GifPicker
                    open={gifDropdownOpen}
                    isMobile={isMobile}
                    triggerButton={gifButtonRef}
                    on:close={() => gifDropdownOpen = false}
                    on:selected={handleGifSelected}
                />
            {/if}
        </div>
        {/if}

        <button
            class="send-button"
            on:click={(event) => {
                event.preventDefault();
                if (!(mobileAttachOpen && mobileSelectionCount > 0)) {
                    editorComponent.focusEditor();
                }
                handleSubmit();
            }}
            disabled={isSending || (!currentMarkdown.trim() && mobileSelectionCount === 0)}
            title={formatSendKeyHint(sendKeyBinding)}
            aria-label={$_('message_input.send_message')}
        >
            <Send size={18} />
        </button>
    </div>

    <AttachmentModal
        open={attachmentModalOpen}
        allowedPermissions={permissionsMask}
        {isMobile}
        initialContent={pastedText}
        initialFiles={pastedFiles}
        initialPending={composerPending}
        allowFullEditor={showFullEditor}
        on:close={handleModalClose}
        on:sent={handleAttachmentSent}
        on:openFullEditor={handleModalOpenFullEditor}
    />
</div>

<style lang="scss">
    .message-input-container {
        display: flex;
        flex-direction: column;
        position: relative;
    }

    .input-wrapper {
        display: flex;
        align-items: flex-end;
        position: relative;
        gap: 8px;
        padding: 12px;
    }
    
    .reply-preview {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px;
        background: var(--color-bg-elevated);
        border-bottom: 1px solid var(--color-border);
    }
    
    .reply-info {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-width: 0;
        gap: 4px;
    }
    
    .reply-label {
        font-size: 0.75em;
        opacity: 0.7;
        margin-bottom: 2px;
    }
    
    .reply-attachment-preview {
        display: flex;
        align-items: center;
        margin-inline: 6px;
    }
    
    .reply-thumbnail {
        width: 2.5em;
        height: 2.5em;
        border-radius: var(--radius-sm);
        object-fit: cover;
        flex-shrink: 0;
    }

    .reply-content-container {
        min-width: 0;
    }
    
    .reply-content {
        font-size: 0.85em;
        overflow: hidden;
        white-space: nowrap;
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
    }
    
    .attachment-type { font-style: italic; flex-shrink: 0; }

    .reply-text-content {
        display: block;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    
    .cancel-reply {
        background: none;
        border: none;
        color: var(--color-text);
        cursor: pointer;
        font-size: 20px;
        padding: 0 8px;
        opacity: 0.7;
        transition: opacity var(--transition-fast);
        flex-shrink: 0;
    }

    .cancel-reply:hover { opacity: 1; }
    
    .gif-button-container { position: relative; margin-inline-end: 2px; }

    .full-editor-button {
        opacity: 0;
        transition: opacity var(--transition-fast), filter var(--transition-fast),
            transform var(--transition-fast);
    }

    .full-editor-button,
    .full-editor-button:focus-visible {
        opacity: 0.7;
    }

    .full-editor-button:hover {
        opacity: 1;
    }

    .editor-wrapper {
        flex: 1;
        min-width: 0;
    }

    .gif-button-container { position: relative; }

    .icon-button {
        border: none;
        background: none;
        border-radius: var(--radius-sm);
        padding: 10px;
        width: 40px;
        height: 40px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--color-text);
        cursor: pointer;
        transition: opacity var(--transition-fast), transform var(--transition-fast),
            filter var(--transition-fast);
        flex-shrink: 0;
        opacity: 0.7;
    }

    .icon-button:hover:not(:disabled) {
        filter: var(--hover-filter);
        transform: scale(1.05);
        opacity: 1;
    }

    .icon-button:active:not(:disabled) { transform: scale(0.95); }
    .icon-button:disabled { opacity: 0.4; cursor: not-allowed; transform: none; }
    
    .send-button {
        border: none;
        background: none;
        border-radius: var(--radius-sm);
        padding: 10px;
        width: 40px;
        height: 40px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--color-text);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            opacity var(--transition-fast), transform var(--transition-fast),
            filter var(--transition-fast);
        flex-shrink: 0;
    }
    
    .send-button:hover:not(:disabled) {
        filter: var(--hover-filter);
        transform: scale(1.05);
    }
    
    .send-button:active:not(:disabled) { transform: scale(0.95); }
    .send-button:not(:disabled) { background: var(--color-accent); color: var(--color-button-text); }
    .send-button:disabled { opacity: 0.4; cursor: not-allowed; transform: none; }

    @media (max-width: 576px) {
        .reply-preview { padding: 6px 8px; }
        .input-wrapper { padding: 8px; gap: 4px; }
        .icon-button, .send-button { width: 36px; height: 36px; padding: 8px; }
    }
</style>