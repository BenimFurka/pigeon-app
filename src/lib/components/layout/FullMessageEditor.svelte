<script lang="ts">
    import { createEventDispatcher, onDestroy } from 'svelte';
    import { X, Send, Paperclip, Smile, ImagePlay, Bold, Italic, Strikethrough, Code, Link2, Heading, List, ListOrdered, Quote, Eye, ListChecks, /* , Table, Rows, Minus, Plus, Columns */
    Underline, Minus, Sigma} from 'lucide-svelte';
    import { hotkeys } from '$lib/stores/hotkeys';
    
    import CodeMirrorEditor from '$lib/components/editor/CodeMirrorEditor.svelte';
    import ChatHeader from '$lib/components/layout/ChatHeader.svelte';
    import MessageList from '$lib/components/layout/MessageList.svelte';
    import MessageInput from '$lib/components/layout/MessageInput.svelte';
    import Bar from '$lib/components/layout/Bar.svelte';
    
    import PendingAttachments from '$lib/components/shared/PendingAttachments.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import EmojiPicker from '$lib/components/media/EmojiPicker.svelte';
    import GifPicker from '$lib/components/media/GifPicker.svelte';
    import ComposerToolsPanel from '$lib/components/media/ComposerToolsPanel.svelte';
    import MobileAttachmentPanel from '$lib/components/media/MobileAttachmentPanel.svelte';
    import { isAndroidTauri, galleryMockEnabled, readGalleryFile, type GalleryMediaItem } from '$lib/utils/gallery';
    import { ALL_PERMISSIONS, Permission, hasPermission } from '$lib/utils/permissions';
    import { describeError } from '$lib/errors';

    import { _, format } from 'svelte-i18n';
    import type { Message, MessageMedia, GifItem, PendingAttachment } from '$lib/types/models';
    import {
        createPendingAttachment,
        createPendingAttachmentFromUrl,
        disposePendingAttachments
    } from '$lib/utils/media';

    export let isOpen = false;
    export let chatId: number | null = null;
    export let chatContext: any;
    export let initialDraft = '';
    export let initialPending: PendingAttachment[] = [];
    export let editingMessage: Message | null = null;

    const dispatch = createEventDispatcher<{
        close: { draft: string; pending: PendingAttachment[]; mobileSelection?: { media: GalleryMediaItem[]; files: File[] } };
        send: { content: string; attachmentIds?: number[]; media?: MessageMedia[]; pending?: PendingAttachment[] };
        saveEdit: { messageId: number; content: string };
    }>();

    const MAX_FILE_SIZE = 10 * 1024 * 1024;

    let editorComponent: CodeMirrorEditor | undefined;
    let rightMessageInputComponent: any;
    let currentDraft = initialDraft;

    // Modal states
    let emojiPickerOpen = false;
    let gifDropdownOpen = false;
    let mobileToolsOpen = false;
    let mobileToolsTab: 'emoji' | 'gif' = 'emoji';
    let emojiButtonRef: HTMLButtonElement;
    let gifButtonRef: HTMLButtonElement;
    let fileInput: HTMLInputElement;
    let attachmentError: string | null = null;
    let pendingAttachments: PendingAttachment[] = [];
    let mobileAttachOpen = false;
    let mobileAttachTab: 'media' | 'audio' | 'files' | undefined = undefined;
    let mobileSelection: { media: GalleryMediaItem[]; files: File[] } = { media: [], files: [] };

    // Computed values
    $: isEditMode = editingMessage != null;
    $: galleryAttachCapable = Boolean(chatContext?.isMobile) && (isAndroidTauri() || galleryMockEnabled());
    $: mobileSelectionCount = mobileSelection.media.length + mobileSelection.files.length;
    $: mobilePermissions = chatContext?.myMembership?.permissions ?? ALL_PERMISSIONS;
    $: isMobileFME = Boolean(chatContext?.isMobile);
    $: canSendGifsFME = hasPermission(mobilePermissions, Permission.SEND_GIFS);
    $: if (!isMobileFME && mobileToolsOpen) mobileToolsOpen = false;
    $: sendKeyBinding = $hotkeys.send_message_full_editor;
    $: sendKeyHint = formatSendKeyHint(sendKeyBinding);
    $: placeholderText = chatContext?.isMobile
        ? $_('full_editor.placeholder_short')
        : $_('full_editor.placeholder').replace('Ctrl+Enter', sendKeyHint);

    $: mentionItems = (() => {
        const members = chatContext?.chat?.members ?? [];
        const fromMembers = members
            .filter((m: any) => m?.username)
            .map((m: any) => ({ userId: m.user_id, username: m.username, name: m.name ?? null, avatarUrl: m.avatar_url ?? null }));
        if (fromMembers.length > 0) return fromMembers;
        const other = chatContext?.selectedChat?.other_user;
        return other?.username
            ? [{ userId: other.id, username: other.username, name: other.name ?? null, avatarUrl: other.avatar_url ?? null }]
            : [];
    })();

    function formatSendKeyHint(binding: any): string {
        if (!binding) return 'Ctrl+Enter';
        const parts: string[] = [];
        if (binding.ctrl) parts.push('Ctrl');
        if (binding.alt) parts.push('Alt');
        if (binding.shift) parts.push('Shift');
        if (binding.meta) parts.push('Meta');
        parts.push(binding.key === ' ' ? 'Space' : binding.key);
        return parts.join('+');
    }

    // Toolbar
    function toggleBold() { editorComponent?.insertMarkdownSyntax('**'); }
    function toggleItalic() { editorComponent?.insertMarkdownSyntax('*'); }
    function toggleStrike() { editorComponent?.insertMarkdownSyntax('~~'); }
    function toggleCode() { editorComponent?.insertMarkdownSyntax('`'); }
    function insertLink() { editorComponent?.insertMarkdownSyntax('[', '](url)'); }
    function insertHeading() { editorComponent?.insertBlockPrefix('### '); }
    function insertBulletList() { editorComponent?.insertBlockPrefix('- '); }
    function insertOrderedList() { editorComponent?.insertBlockPrefix('1. '); }
    function insertQuote() { editorComponent?.insertBlockPrefix('> '); }
    function toggleSpoiler() { editorComponent?.insertSpoiler(); }
    function toggleUnderline() { editorComponent?.insertUnderline(); }
    function insertHorizontalRule() { editorComponent?.insertBlockPrefix('\n-----\n'); }
    function insertInlineMath() { editorComponent?.insertMarkdownSyntax('$'); }
    function insertTaskItem() { editorComponent?.insertBlockPrefix('- [ ] '); }
    
    // Tables
    // function insertTableHere() { editorComponent?.insertTableAtCursor(); }
    // function addRow() { editorComponent?.addTableRowAtCursor(); }
    // function removeRow() { editorComponent?.removeTableRowAtCursor(); }
    // function addColumn() { editorComponent?.addTableColumnAtCursor(); }
    // function removeColumn() { editorComponent?.removeTableColumnAtCursor(); }

    // Actions
    function handleClose() {
        const finalDraft = editorComponent?.getEditorMarkdown() ?? currentDraft;
        const hasMobileSelection = mobileSelectionCount > 0;
        dispatch('close', {
            draft: finalDraft,
            pending: pendingAttachments,
            mobileSelection: hasMobileSelection
                ? { media: [...mobileSelection.media], files: [...mobileSelection.files] }
                : undefined,
        });
        pendingAttachments = [];
        mobileSelection = { media: [], files: [] };
        mobileAttachOpen = false;
        mobileAttachTab = undefined;
    }

    async function handleSend() {
        const content = (editorComponent?.getEditorMarkdown() ?? '').trim();

        if (isEditMode) {
            if (!content || !editingMessage) return;
            dispatch('saveEdit', { messageId: editingMessage.id, content });
            editorComponent?.clearEditor();
            currentDraft = '';
            return;
        }

        const allPending = [...pendingAttachments];
        if (galleryAttachCapable && mobileSelectionCount > 0) {
            try {
                for (const item of mobileSelection.media) {
                    allPending.push(createPendingAttachment(await readGalleryFile(item)));
                }
                for (const file of mobileSelection.files) {
                    allPending.push(createPendingAttachment(file));
                }
            } catch (err) {
                console.error('[FullMessageEditor] Failed to read gallery selection:', err);
                attachmentError = describeError(err);
                return;
            }
        }

        if (!content && allPending.length === 0) return;

        dispatch('send', {
            content,
            pending: allPending.length ? allPending : undefined,
        });
        editorComponent?.clearEditor();
        currentDraft = '';
        pendingAttachments = [];
        mobileSelection = { media: [], files: [] };
        mobileAttachOpen = false;
        mobileAttachTab = undefined;
    }

    function handleMobileAttachClose() {
        mobileAttachOpen = false;
        mobileAttachTab = undefined;
    }

    function handleMobileSelection(event: CustomEvent<{ media: GalleryMediaItem[]; files: File[] }>) {
        mobileSelection = event.detail;
    }

    function handleEditorChange(event: CustomEvent<{ markdown: string }>) {
        currentDraft = event.detail.markdown;
    }

    function handleEditorSubmit() {
        void handleSend();
    }

    function handleFileSelect(event: Event) {
        const target = event.target as HTMLInputElement;
        if (target.files?.length) {
            addFiles(Array.from(target.files));
        }
        target.value = '';
    }

    function addFiles(files: File[]) {
        const validFiles = files.filter((file) => {
            if (file.size > MAX_FILE_SIZE) {
                attachmentError = $format('attachments.file_too_large', { values: { fileName: file.name, maxSize: '10MB' } });
                return false;
            }
            return true;
        });

        if (validFiles.length > 0) {
            pendingAttachments = [...pendingAttachments, ...validFiles.map((file) => createPendingAttachment(file))];
            attachmentError = null;
        }
    }

    function handleRemovePending(event: CustomEvent<{ id: string }>) {
        const removed = pendingAttachments.find((a) => a.id === event.detail.id);
        if (removed) disposePendingAttachments([removed]);
        pendingAttachments = pendingAttachments.filter((a) => a.id !== event.detail.id);
    }

    async function handleGifSelected(event: CustomEvent<{ gif: GifItem }>) {
        gifDropdownOpen = false;
        mobileToolsOpen = false;
        const { gif } = event.detail;
        try {
            const attachment = await createPendingAttachmentFromUrl(
                gif.url,
                `gif-${gif.id}.gif`,
                'image/gif'
            );
            if (attachment.file.size > MAX_FILE_SIZE) {
                disposePendingAttachments([attachment]);
                attachmentError = $format('attachments.file_too_large', { values: { fileName: attachment.file.name, maxSize: '10MB' } });
                return;
            }
            pendingAttachments = [...pendingAttachments, attachment];
            attachmentError = null;
        } catch (err) {
            console.error('[FullMessageEditor] Failed to load GIF:', err);
            attachmentError = $_('full_editor.gif_load_error');
        }
    }

    function handleEmojiSelect(event: CustomEvent<{ emoji: string }>) {
        const current = editorComponent?.getEditorMarkdown() ?? '';
        editorComponent?.setEditorMarkdown(current + event.detail.emoji);
        emojiPickerOpen = false;
        editorComponent?.focusEditor();
    }

    function toggleMobileTools() {
        if (mobileToolsOpen) {
            mobileToolsOpen = false;
            return;
        }
        mobileAttachOpen = false;
        mobileToolsOpen = true;
        editorComponent?.blurEditor();
    }

    function handleMobileToolsEmojiSelect(event: CustomEvent<{ emoji: string }>) {
        editorComponent?.insertTextAtCursor(event.detail.emoji);
    }

    function handleMobileToolsGifSelected(event: CustomEvent<{ gif: GifItem }>) {
        mobileToolsOpen = false;
        void handleGifSelected(event);
    }

    // Sync initial draft when opened
    $: if (isOpen && editorComponent && initialDraft) {
        editorComponent.setEditorMarkdown(initialDraft);
    }
    let wasOpen = false;
    $: if (isOpen !== wasOpen) {
        wasOpen = isOpen;
        if (!isOpen) {
            mobileAttachOpen = false;
            mobileToolsOpen = false;
            mobileAttachTab = undefined;
            mobileSelection = { media: [], files: [] };
        }
    }
    $: if (isOpen && initialPending.length > 0) {
        pendingAttachments = [...pendingAttachments, ...initialPending];
        initialPending = [];
    }

    onDestroy(() => {
        if (pendingAttachments.length > 0) {
            disposePendingAttachments(pendingAttachments);
            pendingAttachments = [];
        }
    });
</script>

{#if isOpen}
    <Modal
        open={isOpen}
        variant="bare"
        ariaLabel={$_('full_editor.title')}
        closeOnBackdrop={false}
        on:close={handleClose}
    >
        <div class="full-editor-overlay">
        <div class="full-editor-container">
            <div class="editor-pane">
                <div class="editor-header">
                    <h3>{isEditMode ? $_('full_editor.edit_title') : $_('full_editor.title')}</h3>
                    <div class="editor-actions">
                        <button 
                            class="icon-btn" 
                            on:click={handleClose} 
                            title={$_('full_editor.close')}
                            aria-label={$_('full_editor.close')}
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                <div class="markdown-toolbar">
                    <button class="tool-btn" on:click={toggleBold} title={$_('full_editor.bold')}>
                        <Bold size={16} />
                    </button>
                    <button class="tool-btn" on:click={toggleItalic} title={$_('full_editor.italic')}>
                        <Italic size={16} />
                    </button>
                    <button class="tool-btn" on:click={toggleUnderline} title={$_('full_editor.underline')}>
                        <Underline size={16} />
                    </button>
                    <button class="tool-btn" on:click={toggleStrike} title={$_('full_editor.strikethrough')}>
                        <Strikethrough size={16} />
                    </button>
                    <button class="tool-btn" on:click={toggleSpoiler} title={$_('full_editor.spoiler')}>
                        <Eye size={16} />
                    </button>
                    <button class="tool-btn" on:click={toggleCode} title={$_('full_editor.code')}>
                        <Code size={16} />
                    </button>

                    <span class="toolbar-divider"></span>

                    <button class="tool-btn" on:click={insertHeading} title={$_('full_editor.heading')}>
                        <Heading size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertQuote} title={$_('full_editor.quote')}>
                        <Quote size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertBulletList} title={$_('full_editor.bullet_list')}>
                        <List size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertOrderedList} title={$_('full_editor.ordered_list')}>
                        <ListOrdered size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertTaskItem} title={$_('full_editor.task_list')}>
                        <ListChecks size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertLink} title={$_('full_editor.link')}>
                        <Link2 size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertHorizontalRule} title={$_('full_editor.horizontal_rule')}>
                        <Minus size={16} />
                    </button>
                    <button class="tool-btn" on:click={insertInlineMath} title={$_('full_editor.inline_math')}>
                        <Sigma size={16} />
                    </button>

                    <!-- 
                    <span class="toolbar-divider"></span>
                    <button class="tool-btn" on:click={insertTableHere} title={$_('full_editor.insert_table')}>
                        <Table size={16} />
                    </button>
                    <button class="tool-btn" on:click={addRow} title={$_('full_editor.add_row')}>
                        <Rows size={16} />
                        <Plus size={10} class="sub-icon" />
                    </button>
                    <button class="tool-btn" on:click={removeRow} title={$_('full_editor.remove_row')}>
                        <Rows size={16} />
                        <Minus size={10} class="sub-icon" />
                    </button>
                    <button class="tool-btn" on:click={addColumn} title={$_('full_editor.add_column')}>
                        <Columns size={16} />
                        <Plus size={10} class="sub-icon" />
                    </button>
                    <button class="tool-btn" on:click={removeColumn} title={$_('full_editor.remove_column')}>
                        <Columns size={16} />
                        <Minus size={10} class="sub-icon" />
                    </button>
                    -->
                </div>

                <div class="editor-workspace" on:focusin={() => (mobileToolsOpen = false)}>
                    <CodeMirrorEditor
                        hotkeyAction="send_message_full_editor"
                        bind:this={editorComponent}
                        variant="full"
                        initialValue={initialDraft}
                        placeholder={placeholderText}
                        mentionCandidatesProp={mentionItems}
                        on:change={handleEditorChange}
                        on:submit={handleEditorSubmit}
                    />
                </div>

                {#if !isEditMode}
                <PendingAttachments
                    attachments={pendingAttachments}
                    on:remove={handleRemovePending}
                />
                {/if}

                {#if attachmentError}
                    <div class="attachment-error">{attachmentError}</div>
                {/if}

                {#if !isEditMode && galleryAttachCapable && mobileAttachOpen}
                    <MobileAttachmentPanel
                        allowedPermissions={mobilePermissions}
                        initialMedia={mobileSelection.media}
                        initialFiles={mobileSelection.files}
                        initialTab={mobileAttachTab}
                        collapsible
                        on:close={handleMobileAttachClose}
                        on:selection={handleMobileSelection}
                    />
                {/if}

                <div class="editor-toolbar">
                    <div class="toolbar-left">
                        {#if !isEditMode}
                        {#if galleryAttachCapable}
                            <button
                                class="icon-btn attach-btn"
                                on:click={() => {
                                    mobileAttachTab = undefined;
                                    mobileToolsOpen = false;
                                    mobileAttachOpen = !mobileAttachOpen;
                                }}
                                title={$_('message_input.attach_file')}
                                aria-label={$_('message_input.attach_file')}
                            >
                                <Paperclip size={20} />
                                {#if mobileSelectionCount > 0}
                                    <span class="attach-badge">{mobileSelectionCount}</span>
                                {/if}
                            </button>
                        {:else}
                        <input
                            type="file"
                            multiple
                            class="file-input"
                            bind:this={fileInput}
                            on:change={handleFileSelect}
                        />
                        <button
                            class="icon-btn"
                            on:click={() => fileInput.click()}
                            title={$_('message_input.attach_file')}
                            aria-label={$_('message_input.attach_file')}
                        >
                            <Paperclip size={20} />
                        </button>
                        {/if}
                        {/if}
                        
                        {#if isMobileFME}
                        <button
                            class="icon-btn"
                            class:active-tool={mobileToolsOpen}
                            on:click={toggleMobileTools}
                            aria-expanded={mobileToolsOpen}
                            title={$_('message_input.select_emoji')}
                            aria-label={$_('message_input.select_emoji')}
                        >
                            <Smile size={20} />
                        </button>
                        {:else}
                        <div class="relative-wrapper">
                            <button 
                                class="icon-btn" 
                                bind:this={emojiButtonRef}
                                on:click={() => emojiPickerOpen = !emojiPickerOpen}
                                title={$_('message_input.select_emoji')}
                            >
                                <Smile size={20} />
                            </button>
                            <EmojiPicker
                                open={emojiPickerOpen}
                                isMobile={chatContext?.isMobile ?? false}
                                triggerButton={emojiButtonRef}
                                on:close={() => emojiPickerOpen = false}
                                on:select={handleEmojiSelect}
                            />
                        </div>

                        {#if !isEditMode}
                        <div class="relative-wrapper">
                            <button
                                class="icon-btn"
                                bind:this={gifButtonRef}
                                on:click={() => gifDropdownOpen = !gifDropdownOpen}
                                title={$_('message_input.select_gif')}
                            >
                                <ImagePlay size={20} />
                            </button>
                            {#if chatId}
                                <GifPicker
                                    open={gifDropdownOpen}
                                    triggerButton={gifButtonRef}
                                    mode="attach"
                                    on:close={() => gifDropdownOpen = false}
                                    on:selected={handleGifSelected}
                                />
                            {/if}
                        </div>
                        {/if}
                        {/if}
                    </div>

                    <button
                        class="send-btn"
                        on:click={handleSend}
                        disabled={isEditMode ? !currentDraft.trim() : (!currentDraft.trim() && pendingAttachments.length === 0 && mobileSelectionCount === 0)}
                        title={sendKeyHint}
                    >
                        <Send size={18} />
                        <span>{isEditMode ? $_('full_editor.save') : $_('full_editor.send')}</span>
                    </button>
                </div>

                {#if isMobileFME && mobileToolsOpen}
                    <ComposerToolsPanel
                        bind:activeTab={mobileToolsTab}
                        canSendGifs={canSendGifsFME}
                        gifEnabled={chatId != null && !isEditMode}
                        mode="attach"
                        on:emojiSelect={handleMobileToolsEmojiSelect}
                        on:gifSelected={handleMobileToolsGifSelected}
                    />
                {/if}
            </div>

            <div class="chat-pane">
                <Bar noCenter={true}>
                    <ChatHeader
                        chatContext={chatContext}
                        on:back={handleClose}
                    />
                </Bar>        
                <div class="chat-messages-wrapper">
                    <MessageList
                        chatContext={chatContext}
                        menuContext="full-editor"
                    />
                </div>

                <div class="chat-input-wrapper">
                    <MessageInput 
                        chatContext={chatContext}
                        chatId={chatId}
                        allowFullEditor={false}
                        bind:this={rightMessageInputComponent}
                    />
                </div>
            </div>

        </div>
    </div>
    </Modal>
{/if}

<style>
    .full-editor-overlay {
        width: 100%;
        height: 100%;
        min-width: 0;
        min-height: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        box-sizing: border-box;
        overflow: hidden;
    }

    .full-editor-container {
        width: 100%;
        height: 100%;
        max-width: 100%;
        min-width: 0;
        min-height: 0;
        background: var(--color-bg);
        border-radius: 0;
        display: flex;
        overflow: hidden;
        border: none;
    }

    .editor-pane {
        flex: 7;
        display: flex;
        flex-direction: column;
        border-right: 1px solid var(--color-border);
        min-width: 0;
        min-height: 0;
        background: var(--color-bg-elevated);
    }

    .editor-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 16px;
        border-bottom: 1px solid var(--color-border);
        background: var(--color-bg-elevated);
    }

    .editor-header h3 {
        margin: 0;
        font-size: 1rem;
        font-weight: 600;
        color: var(--color-text);
    }

    .markdown-toolbar {
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 6px 12px;
        border-bottom: 1px solid var(--color-border);
        background: var(--color-bg-elevated);
        flex-wrap: wrap;
    }

    .tool-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        border: none;
        background: transparent;
        color: var(--color-text);
        border-radius: var(--radius-sm);
        cursor: pointer;
        transition: all 0.15s ease;
        opacity: 0.75;
    }

    .tool-btn:hover {
        background: var(--color-bg);
        opacity: 1;
    }

    .tool-btn:active {
        transform: scale(0.95);
    }

    .toolbar-divider {
        width: 1px;
        height: 20px;
        background: var(--color-border);
        margin: 0 6px;
    }

    .editor-workspace {
        flex: 1;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        background: var(--color-bg);
        min-width: 0;
        min-height: 0;
    }

    .editor-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-shrink: 0;
        padding: 10px 16px;
        border-top: 1px solid var(--color-border);
        background: var(--color-bg-elevated);
        gap: 12px;
        min-width: 0;
    }

    .file-input {
        display: none;
    }

    .attachment-error {
        padding: 0 16px 10px 16px;
        font-size: 0.8rem;
        color: var(--color-danger);
    }

    .toolbar-left {
        display: flex;
        gap: 4px;
        min-width: 0;
        flex-wrap: wrap;
    }

    .attach-btn {
        position: relative;
    }

    .attach-badge {
        position: absolute;
        top: 2px;
        right: 2px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 8px;
        background: var(--color-accent);
        color: var(--color-button-text);
        font-size: 10px;
        font-weight: 700;
        line-height: 16px;
        text-align: center;
    }

    .chat-pane {
        flex: 4;
        display: flex;
        flex-direction: column;
        min-width: 480px;
        background: var(--color-bg);
    }

    .chat-messages-wrapper {
        flex: 1;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        min-height: 0;
    }

    .chat-input-wrapper {
        border-top: 1px solid var(--color-border);
    }

    .icon-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border: none;
        background: transparent;
        color: var(--color-text);
        border-radius: var(--radius-sm);
        cursor: pointer;
        transition: all 0.15s ease;
        opacity: 0.7;
    }

    .icon-btn:hover {
        background: var(--color-bg);
        opacity: 1;
    }

    .icon-btn.active-tool {
        color: var(--color-accent);
        opacity: 1;
    }

    .relative-wrapper {
        position: relative;
    }

    .send-btn {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 18px;
        background: var(--color-accent);
        color: var(--color-button-text);
        border: none;
        border-radius: var(--radius-sm);
        font-weight: 600;
        font-size: 14px;
        cursor: pointer;
        transition: all 0.15s ease;
    }

    .send-btn:hover:not(:disabled) {
        filter: var(--hover-filter);
        transform: translateY(-1px);
    }

    .send-btn:active:not(:disabled) {
        transform: translateY(0);
    }

    .send-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
    }

    @media (max-width: 900px) {
        .full-editor-overlay {
            padding: 0;
            background: var(--color-bg);
        }

        .full-editor-container {
            height: 100%;
            max-width: 100%;
            border-radius: 0;
            border: none;
        }

        .chat-pane {
            display: none;
        }

        .editor-pane {
            flex: 1; 
            min-width: unset;
            border-right: none;
        }
    }
</style>