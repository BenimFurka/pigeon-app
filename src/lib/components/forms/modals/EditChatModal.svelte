<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { ChatType, type ChatPreview } from '$lib/types/models';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import Input from '$lib/components/shared/Input.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import AvatarEditorModal from '$lib/components/forms/modals/AvatarEditorModal.svelte';
    import { createMutation, useQueryClient } from '@tanstack/svelte-query';
    import { makeRequest } from '$lib/api';
    import { chatKeys, useUploadChatAvatar } from '$lib/queries/chats';
    import type { ChatMember } from '$lib/types/models';
    import { _ } from 'svelte-i18n';
    import { Camera } from 'lucide-svelte';
    import Textarea from '$lib/components/shared/Textarea.svelte';
    import { Permission, hasPermission } from '$lib/utils/permissions';
    import { apiErrorText } from '$lib/errors';

    // Props
    export let chat: ChatPreview;
    export let open: boolean = false;
    export let isCreator = false;
    export let myMembership: ChatMember | undefined;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
        save: { chat: any };
        back: void;
    }>();

    // Queries and stores
    const queryClient = useQueryClient();
    const avatarUploadMutation = useUploadChatAvatar();

    // Mutations
    const updateChatMutation = createMutation({
        mutationFn: async (data: { name?: string; description?: string }) => {
            const response = await makeRequest(`/chats/${chat.id}`, { data }, true, 'PUT');
            if (!response.data) {
                throw new Error('Failed to update chat');
            }
            return response.data;
        },
        onSuccess: (updatedChat: any) => {
            queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
            queryClient.setQueryData(chatKeys.detail(chat.id), updatedChat);
            name = updatedChat.name || '';
            description = updatedChat.description || '';
            dispatch('save', { chat: updatedChat });
        },
        onError: (err: any) => {
            error = apiErrorText(err, 'edit_chat.update_error');
        },
        onSettled: () => {
            isSubmitting = false;
        }
    });

    // State
    let name = '';
    let description = '';
    let isSubmitting = false;
    let error: string | null = null;
    let avatarError: string | null = null;
    let isInitialized = false;
    let showAvatarEditor = false;
    let avatarEditFile: File | null = null;

    // DOM refs
    let avatarInput: HTMLInputElement | null = null;
    let formEl: HTMLFormElement | null = null;
    
    // Reactive statements
    $: canEditChat = Boolean(isCreator || (myMembership && hasPermission(myMembership.permissions, Permission.CHANGE_CHAT_INFO)));
    $: modalTitle = chat.chat_type === ChatType.GROUP ? $_('edit_chat.edit_group') : $_('edit_chat.edit_channel');
    
    $: if (open && !isInitialized && !isSubmitting) {
        name = chat.name || '';
        description = chat.description || '';
        isInitialized = true;
    }
    
    $: if (!open) {
        isInitialized = false;
    }

    // Event handlers
    function handleClose() {
        if (!isSubmitting) {
            dispatch('close');
        }
    }
    
    function handleBack() {
        if (!isSubmitting) {
            dispatch('back');
        }
    }
    
    function handleSubmit(e: Event) {
        e.preventDefault();
        submitForm();
    }

    function submitForm() {
        if (isSubmitting || !canEditChat) return;
        
        error = null;
        isSubmitting = true;
        
        const updates: { name?: string; description?: string } = {};
        
        if (name !== chat.name) {
            updates.name = name;
        }
        
        if (description !== chat.description) {
            updates.description = description;
        }
        
        if (Object.keys(updates).length > 0) {
            $updateChatMutation.mutate(updates);
        } else {
            dispatch('close');
        }
    }
    
    function handleDelete() {
        // TODO: Implement delete functionality
    }
    
    function openAvatarPicker() {
        avatarInput?.click();
    }
    
    function handleAvatarChange(event: Event) {
        const target = event.currentTarget as HTMLInputElement;
        const file = target.files?.[0];
        if (!file) return;

        avatarError = null;
        avatarEditFile = file;
        showAvatarEditor = true;
        target.value = '';
    }

    async function handleAvatarEdited(event: CustomEvent<{ file: File }>) {
        avatarError = null;
        try {
            const updatedChat = await $avatarUploadMutation.mutateAsync({
                chatId: chat.id,
                file: event.detail.file
            });
            dispatch('save', { chat: updatedChat });
        } catch (error) {
            avatarError = apiErrorText(error, 'edit_chat.avatar_upload_error');
        } finally {
            showAvatarEditor = false;
            avatarEditFile = null;
        }
    }
</script>

<Modal
    open={open}
    title={modalTitle}
    showBack={true}
    maxWidth="480px"
    disabled={isSubmitting}
    on:close={handleClose}
    on:back={handleBack}
>
    <form bind:this={formEl} on:submit={handleSubmit}>
        <div class="modal-content">
                <div class="avatar-upload">
                    <div class="avatar-profile-container">
                        <Avatar avatarUrl={chat.avatar_url} size={96} />
                        <button
                            type="button"
                            class="change-avatar"
                            disabled={isSubmitting || !canEditChat}
                            on:click={openAvatarPicker}
                            aria-label={$_('edit_chat.change_avatar')}
                            title={$_('edit_chat.change_avatar')}
                        >
                            <Camera size={15} />
                        </button>
                        <input
                            class="file-input"
                            type="file"
                            accept="image/*"
                            bind:this={avatarInput}
                            on:change={handleAvatarChange}
                        />
                    </div>
                    {#if avatarError}
                        <div class="avatar-error">
                            {avatarError}
                        </div>
                    {/if}
                </div>

            <div class="form-group compact">
                <label for="chat-name">
                    {chat.chat_type === ChatType.GROUP ? $_('edit_chat.group_name') : $_('edit_chat.channel_name')}
                </label>
                <Input
                    id="chat-name"
                    bind:value={name}
                    placeholder={chat.chat_type === ChatType.GROUP ? $_('edit_chat.group_name_placeholder') : $_('edit_chat.channel_name_placeholder')}
                    disabled={isSubmitting || !canEditChat}
                    required
                />
            </div>

            <div class="form-group compact">
                <label for="chat-description">
                    {chat.chat_type === ChatType.GROUP ? $_('edit_chat.group_description') : $_('edit_chat.channel_description')}
                </label>
                <Textarea
                    id="chat-description"
                    bind:value={description}
                    placeholder={chat.chat_type === ChatType.GROUP ? $_('edit_chat.group_description_placeholder') : $_('edit_chat.channel_description_placeholder')}
                    disabled={isSubmitting || !canEditChat}
                    rows={3}
                />
            </div>

            {#if error}
                <div class="modal-error">
                    {error}
                </div>
            {/if}
        </div>

        {#if chat.chat_type !== ChatType.DM && isCreator}
            <button
                type="button"
                class="modal-action-row delete-chat-action danger"
                on:click={handleDelete}
                disabled={isSubmitting}
            >
                {$_('edit_chat.delete')} {chat.chat_type === ChatType.GROUP ? $_('edit_chat.group') : $_('edit_chat.channel')}
            </button>
        {/if}
    </form>

    <div slot="footer">
        <ModalActions>
            <Button variant="outline" on:click={handleClose} disabled={isSubmitting}>
                {$_('common.cancel')}
            </Button>
            <Button on:click={submitForm} disabled={isSubmitting || !canEditChat}>
                {isSubmitting ? $_('edit_chat.saving') : $_('edit_chat.save_changes')}
            </Button>
        </ModalActions>
    </div>
</Modal>

{#if showAvatarEditor && avatarEditFile}
    <AvatarEditorModal
        open={showAvatarEditor}
        file={avatarEditFile}
        on:close={() => {
            showAvatarEditor = false;
            avatarEditFile = null;
        }}
        on:save={handleAvatarEdited}
    />
{/if}

<style lang="scss">
    .avatar-upload {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
    }

    .avatar-profile-container {
        --avatar-size-profile: 96px;
    }

    .change-avatar {
        position: absolute;
        right: 2px;
        bottom: 2px;
        z-index: 1;
        width: 30px;
        height: 30px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: 50%;
        color: var(--color-text);
        cursor: pointer;
        transition: background-color 0.2s, border-color 0.2s, color 0.2s;
    }

    .change-avatar:hover:not(:disabled) {
        border-color: var(--color-accent);
        color: var(--color-accent);
    }

    .change-avatar:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }

    .avatar-error {
        color: var(--color-danger);
        font-size: 0.85rem;
        text-align: center;
    }

    .delete-chat-action {
        margin-top: 8px;
        color: var(--color-danger);
    }

    button {
        cursor: pointer;
    }

    button:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }
</style>
