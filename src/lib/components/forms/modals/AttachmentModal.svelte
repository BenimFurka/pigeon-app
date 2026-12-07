<script lang="ts">
    import { createEventDispatcher, tick, onMount } from 'svelte';
    import type { PendingAttachment, AudioMedia } from '$lib/types/models';
    import { X, Upload, Image, Video, Music, FileText, Plus, Maximize2, Images, FolderOpen } from 'lucide-svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import GalleryPicker from '$lib/components/media/GalleryPicker.svelte';
    import { gallerySupported } from '$lib/utils/gallery';
    import { _, format } from 'svelte-i18n';
    import { createPendingAttachment, disposePendingAttachments } from '$lib/utils/media';
    import { extractLocalAudioTags } from '$lib/utils/audioTags';
    import { ALL_PERMISSIONS, hasPermission, permissionForFile } from '$lib/utils/permissions';
    import { hotkeys, matchesHotkey } from '$lib/stores/hotkeys';

    // Props
    export let open: boolean = false;
    export let isMobile: boolean = false;
    export let initialContent: string = '';
    export let initialFiles: File[] = [];
    export let initialPending: PendingAttachment[] = [];
    export let allowFullEditor: boolean = false;
    export let allowedPermissions: number = ALL_PERMISSIONS;

    // Constants
    const MAX_FILE_SIZE = 10 * 1024 * 1024;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: { content: string; pending: PendingAttachment[] };
        sent: { content: string; pending: PendingAttachment[] };
        openFullEditor: { content: string; pending: PendingAttachment[] };
    }>();

    // State
    let pending: PendingAttachment[] = [];
    let messageContent = '';
    let isDragging = false;
    let error: string | null = null;
    let hasInitialized = false;
    let galleryAvailable = false;
    let galleryOpen = false;

    onMount(async () => {
        galleryAvailable = await gallerySupported();
    });

    function handleGalleryFiles(event: CustomEvent<File[]>) {
        addFiles(event.detail);
    }

    const coarsePointer = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(pointer: coarse)').matches;

    $: sendKeyBinding = $hotkeys.send_message;

    function bindingHasModifiers(): boolean {
        return Boolean(
            sendKeyBinding.ctrl || sendKeyBinding.alt || sendKeyBinding.meta || sendKeyBinding.shift
        );
    }

    function handleMessageKeydown(event: KeyboardEvent) {
        if (event.isComposing) return;
        if (coarsePointer && !bindingHasModifiers()) return;
        if (matchesHotkey(event, sendKeyBinding)) {
            event.preventDefault();
            handleSend();
        }
    }

    function isInteractiveTarget(target: EventTarget | null): boolean {
        if (!(target instanceof HTMLElement)) return false;
        return Boolean(
            target.closest(
                'button, a, input, select, textarea, [contenteditable="true"], [role="button"]'
            )
        );
    }

    function handleWindowKeydown(event: KeyboardEvent) {
        if (!open || galleryOpen || event.defaultPrevented || event.isComposing) return;
        if (event.target instanceof HTMLTextAreaElement) return;
        if (isInteractiveTarget(event.target)) return;
        if (pending.length === 0 && !messageContent.trim()) return;
        if (coarsePointer && !bindingHasModifiers()) return;
        if (!matchesHotkey(event, sendKeyBinding)) return;
        event.preventDefault();
        handleSend();
    }

    // DOM refs
    let inputElement: HTMLTextAreaElement | undefined;
    let fileInput: HTMLInputElement;
    let selectFilesButton: HTMLButtonElement;

    // Event handlers
    function handleClose() {
        const closedContent = messageContent;
        const closedPending = [...pending];
        resetState();
        dispatch('close', { content: closedContent, pending: closedPending });
    }

    export function getComposerState(): { content: string; pending: PendingAttachment[] } {
        return { content: messageContent, pending: [...pending] };
    }

    function handleFileSelect(event: Event) {
        const target = event.target as HTMLInputElement;
        if (target.files) {
            addFiles(Array.from(target.files));
        }
        target.value = '';
    }

    function handleDragOver(event: DragEvent) {
        if (!isMobile) {
            event.preventDefault();
            isDragging = true;
        }
    }

    function handleDragLeave(event: DragEvent) {
        if (!isMobile) {
            event.preventDefault();
            isDragging = false;
        }
    }

    function handleDrop(event: DragEvent) {
        if (!isMobile) {
            event.preventDefault();
            isDragging = false;
            
            if (event.dataTransfer?.files) {
                addFiles(Array.from(event.dataTransfer.files));
            }
        }
    }

    function handleSend() {
        if (pending.length === 0 && !messageContent.trim()) {
            error = $_('attachments.add_files_or_message');
            return;
        }

        dispatch('sent', {
            content: messageContent.trim(),
            pending
        });

        pending = [];
        messageContent = '';
        error = null;
        isDragging = false;
        hasInitialized = false;
        dispatch('close', { content: '', pending: [] });
    }

    function handleOpenFullEditor() {
        const attachments = pending;
        dispatch('openFullEditor', {
            content: messageContent.trim(),
            pending: attachments
        });

        pending = [];
        messageContent = '';
        error = null;
        isDragging = false;
        hasInitialized = false;
        dispatch('close', { content: '', pending: [] });
    }

    // Utility functions
    function adjustTextareaHeight() {
        if (!inputElement) return;
        inputElement.style.height = 'auto';
        const maxHeight = 200;
        const newHeight = Math.min(Math.max(inputElement.scrollHeight, 40), maxHeight);
        inputElement.style.height = `${newHeight}px`;
    }

    function addFiles(newFiles: File[]) {
        let rejected = false as boolean;
        const validFiles = newFiles.filter(file => {
            if (file.size > MAX_FILE_SIZE) {
                error = $format('attachments.file_too_large', { values: { fileName: file.name, maxSize: '10MB' } });
                rejected = true;
                return false;
            }
            if (!hasPermission(allowedPermissions, permissionForFile(file))) {
                error = $_('attachments.no_permission');
                rejected = true;
                return false;
            }
            return true;
        });

        if (validFiles.length > 0) {
            const created = validFiles.map((file) => createPendingAttachment(file));
            pending = [...pending, ...created];
            hydrateAudioPreviews(created);
            if (!rejected) error = null;
        }
    }

    function hydrateAudioPreviews(items: PendingAttachment[]) {
        for (const item of items) {
            if (item.localMedia.type !== 'Audio') continue;
            void extractLocalAudioTags(item.file).then((tags) => {
                if (!tags.title && !tags.artist && !tags.cover) return;
                if (!pending.includes(item)) return;
                const localMedia = item.localMedia as AudioMedia;
                if (tags.title) localMedia.title = tags.title;
                if (tags.artist) localMedia.artist = tags.artist;
                if (tags.cover) {
                    const coverUrl = URL.createObjectURL(tags.cover);
                    item.previewUrl = coverUrl;
                    localMedia.thumbnail_url = coverUrl;
                }
                pending = [...pending];
            });
        }
    }

    function removeAttachment(index: number) {
        const removed = pending.at(index);
        if (removed) {
            disposePendingAttachments([removed]);
        }
        pending = pending.filter((_, i) => i !== index);
    }

    function resetState() {
        pending = [];
        messageContent = '';
        error = null;
        isDragging = false;
        hasInitialized = false;
        galleryOpen = false;
    }

    function getFileIcon(attachment: PendingAttachment) {
        switch (attachment.localMedia.type) {
            case 'Photo':
            case 'Gif':
                return Image;
            case 'Video':
                return Video;
            case 'Audio':
            case 'Voice':
                return Music;
            default:
                return FileText;
        }
    }

    function handlePasteInModal(event: ClipboardEvent) {
        const items = event.clipboardData?.items;
        if (!items) return;

        const newFiles: File[] = [];
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.kind === 'file' && item.type) {
                const file = item.getAsFile();
                if (file) {
                    newFiles.push(file);
                }
            }
        }

        if (newFiles.length > 0) {
            event.preventDefault();
            addFiles(newFiles);
        }
    }

    $: if (!open) {
        resetState();
    }

    $: if (open && !hasInitialized) {
        if (initialContent) {
            messageContent = initialContent;
        }
        if (initialFiles.length > 0) {
            addFiles(initialFiles);
        }
        if (initialPending.length > 0) {
            pending = [...pending, ...initialPending];
        }
        hasInitialized = true;
        
        tick().then(() => {
            inputElement?.focus();
        });
    }
</script>

<svelte:window on:keydown={handleWindowKeydown} />

<Modal
    open={open}
    title={$_('attachments.send_attachments')}
    showClose={true}
    maxWidth="600px"
    on:close={handleClose}
>
    <div class="attachment-modal-content" on:paste={handlePasteInModal}>
        {#if error}
            <div class="error-message">{error}</div>
        {/if}

        <input
            type="file"
            bind:this={fileInput}
            on:change={handleFileSelect}
            multiple
            style="display: none;"
        />
        {#if pending.length === 0}
            <div class="attachment-group">
                <div class="group-header">
                    <Upload size={18} />
                    <span>{$_('attachments.file_upload')}</span>
                </div>
                <div 
                    class="file-upload-area" 
                    class:dragging={isDragging}
                    role="button"
                    tabindex="0"
                    on:dragover={handleDragOver}
                    on:dragleave={handleDragLeave}
                    on:drop={handleDrop}
                >
                {#if isMobile && galleryAvailable}
                    <div class="mobile-pick-buttons">
                        <button
                            type="button"
                            class="mobile-pick-button"
                            on:click={() => (galleryOpen = true)}
                        >
                            <Images size={22} />
                            <span>{$_('gallery.media')}</span>
                        </button>
                        <button
                            type="button"
                            class="mobile-pick-button"
                            on:click={() => fileInput.click()}
                        >
                            <FolderOpen size={22} />
                            <span>{$_('gallery.files')}</span>
                        </button>
                    </div>
                    <p class="hint">{$format('attachments.max_file_size', { values: { size: '10MB' } })}</p>
                {:else}
                    <Upload size={32} />
                    <p>{$_('attachments.drag_files_or')}</p>
                    <button
                        type="button"
                        class="select-files-button"
                        bind:this={selectFilesButton}
                        on:click={() => fileInput.click()}
                    >
                        {$_('attachments.select_files')}
                    </button>
                    <p class="hint">{$format('attachments.max_file_size', { values: { size: '10MB' } })}</p>
                {/if}
                </div>
            </div>
        {/if}

        {#if pending.length > 0}
            <div class="attachment-group">
                <div class="group-header">
                    <FileText size={18} />
                    <span>{$format('attachments.attachments_count', { values: { count: pending.length } })}</span>
                </div>
                <div class="attachments-grid">
                    {#each pending as attachment, index (attachment.id)}
                        {@const Icon = getFileIcon(attachment)}
                        <div class="attachment-item">
                            <div class="attachment-preview">
                                {#if attachment.previewUrl}
                                    <img src={attachment.previewUrl} alt={attachment.file.name} />
                                {:else}
                                    <Icon size={24} />
                                {/if}
                            </div>
                            <div class="attachment-info">
                                <div class="attachment-name" title={attachment.file.name}>{attachment.file.name}</div>
                                <div class="attachment-meta">
                                    {#if attachment.localMedia.type === 'Audio' && attachment.localMedia.artist}
                                        {attachment.localMedia.artist}
                                    {:else}
                                        {$_('attachments.will_upload_on_send')}
                                    {/if}
                                </div>
                            </div>
                            <button
                                type="button"
                                class="remove-button"
                                on:click={() => removeAttachment(index)}
                                aria-label={$_('common.remove')}
                            >
                                <X size={16} />
                            </button>
                        </div>
                    {/each}
                    <div 
                        class="attachment-item add-more-card"
                        role="button"
                        tabindex="0"
                        on:click={() => fileInput.click()}
                        on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInput.click()}
                    >
                        <div class="attachment-preview">
                            <Plus size={24} />
                        </div>
                        <div class="attachment-info">
                            <div class="attachment-name">{$_('attachments.add_more_files')}</div>
                        </div>
                    </div>
                </div>

                <div class="message-input-section">
                    <textarea
                        id="message-content"
                        bind:value={messageContent}
                        on:input={adjustTextareaHeight}
                        on:keydown={handleMessageKeydown}
                        bind:this={inputElement}
                        placeholder={$_('attachments.add_message_text')}
                        class="message-textarea"
                        rows="3"
                    ></textarea>
                </div>
            </div>
        {/if}
    </div>

    <GalleryPicker
        bind:open={galleryOpen}
        on:files={handleGalleryFiles}
        on:close={() => (galleryOpen = false)}
    />

    <div slot="footer">
        <ModalActions>
            {#if allowFullEditor}
                <Button
                    variant="ghost"
                    on:click={handleOpenFullEditor}
                    ariaLabel={$_('attachments.open_full_editor')}
                >
                    <Maximize2 size={16} />
                    <span class="expand-label">{$_('attachments.open_full_editor')}</span>
                </Button>
            {/if}
            <Button
                on:click={handleClose}
                variant="outline"
            >
                {$_('common.cancel')}
            </Button>
            <Button
                on:click={handleSend}
                disabled={pending.length === 0 && !messageContent.trim()}
            >
                {$_('attachments.attach')}
            </Button>
        </ModalActions>
    </div>
</Modal>

<style>
    .attachment-modal-content {
        display: flex;
        flex-direction: column;
        gap: 20px;
        color: var(--color-text);
    }

    .attachment-group {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        border-radius: var(--radius-sm);
        background: var(--surface-glass);
    }

    .group-header {
        display: flex;
        align-items: center;
        gap: 8px;
        font-weight: 600;
        margin-bottom: 4px;
    }

    .error-message {
		color: var(--color-danger);
		margin-bottom: 15px;
		background: var(--color-danger-soft);
		padding: 10px;
		border-radius: 4px;
		border-left: 3px solid var(--color-danger);
		transition: opacity 0.5s;
    }

    .file-upload-area {
        border: 2px dashed var(--color-border);
        border-radius: 8px;
        padding: 40px 20px;
        text-align: center;
        transition: all 0.2s;
        cursor: pointer;
        background: var(--color-bg-elevated);
    }

    .file-upload-area p {
        margin: 12px 0 8px;
        color: var(--color-text);
    }

    .file-upload-area .hint {
        font-size: 0.85rem;
        color: var(--color-text-muted);
        margin-top: 8px;
    }

    .select-files-button {
        background: var(--color-accent);
        border: none;
        border-radius: 4px;
        padding: 8px 16px;
        color: var(--color-text);
        cursor: pointer;
        font-size: 0.9rem;
        margin-top: 8px;
        transition: transform 0.2s;
    }

    .select-files-button:hover {
        transform: scale(1.05);
    }

    .mobile-pick-buttons {
        display: flex;
        gap: 12px;
        justify-content: center;
        margin: 8px 0;
    }

    .mobile-pick-button {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: 16px 20px;
        border: 1px solid var(--color-border);
        border-radius: 10px;
        background: var(--color-bg-elevated);
        color: var(--color-text);
        font-size: 14px;
        cursor: pointer;
    }

    .mobile-pick-button:hover {
        border-color: var(--color-accent);
    }

    .attachments-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 12px;
    }

    .attachment-item {
        position: relative;
        background: var(--color-bg-elevated);
        border-radius: 8px;
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        border: 1px solid var(--color-border);
    }

    .attachment-preview {
        width: 100%;
        aspect-ratio: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--overlay-subtle);
        border-radius: 4px;
        overflow: hidden;
    }

    .attachment-preview img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .attachment-info {
        flex: 1;
        min-width: 0;
    }

    .attachment-name {
        font-size: 0.85rem;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .attachment-meta {
        font-size: 0.75rem;
        color: var(--color-text-muted);
        margin-top: 4px;
    }

    .remove-button {
        position: absolute;
        top: 8px;
        right: 8px;
        background: var(--scrim);
        border: none;
        border-radius: 50%;
        width: 24px;
        height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: var(--on-media-text);
        transition: background-color 0.2s;
    }

    .remove-button:hover {
        background: var(--scrim-strong);
    }

    .message-input-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .message-textarea {
        flex: 1;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
        background: var(--color-bg-elevated);
        border: none;
        border-radius: var(--radius-sm);
        padding: 10px 10px;
        color: var(--color-text);
        font-size: 14px;
        outline: none;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            border-color var(--transition-fast), box-shadow var(--transition-fast);
        min-height: 40px;
        max-height: 200px;
        resize: none;
        line-height: 1.4;
        box-sizing: border-box; 
    }

    .message-textarea:focus {
        border-color: var(--color-accent);
    }

    .add-more-card {
        background: var(--color-bg-elevated);
        border: 1px dashed var(--color-border);
        cursor: pointer;
        transition: all 0.2s;
    }

    .add-more-card:hover {
        background: var(--overlay-hover);
        border-color: var(--color-accent);
    }

    .expand-label {
        margin-inline-start: 8px;
    }

    @media (max-width: 480px) {
        .expand-label { display: none; }
    }

    @media (max-width: 576px) {
        .file-upload-area {
            padding: 30px 16px;
        }

        .attachments-grid {
            grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
        }
    }
</style>
