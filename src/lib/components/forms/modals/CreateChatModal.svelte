<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { _ } from 'svelte-i18n';
    import { writable } from 'svelte/store';
    import { Users } from 'lucide-svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import Input from '$lib/components/shared/Input.svelte';
    import Textarea from '$lib/components/shared/Textarea.svelte';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import { ChatType, type ChatPreview, type UserPublic } from '$lib/types/models';
    import { useCreateChat } from '$lib/queries/chats';
    import { createDebouncedSearchTerm } from '$lib/stores/searchQuery';
    import { useSearch } from '$lib/queries/search';

    import { apiErrorText } from '$lib/errors';
    // Props
    export let open: boolean = false;
    export let initialChatType: ChatType = ChatType.GROUP;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        created: { chat: ChatPreview };
        close: void;
    }>();

    // Queries and stores
    const createChat = useCreateChat();
    const memberSearch = writable('');
    const debouncedMemberSearch = createDebouncedSearchTerm(memberSearch);
    const memberSearchQuery = useSearch(debouncedMemberSearch, { scope: 'users', limit: 8 });

    // State
    let chatType: ChatType = ChatType.GROUP;
    let name = '';
    let description = '';
    let isPublic = true;
    let selectedUsers: UserPublic[] = [];
    let error: string | null = null;
    let initialized = false;

    $: if (open && !initialized) {
        initialized = true;
        chatType = initialChatType === ChatType.CHANNEL ? ChatType.CHANNEL : ChatType.GROUP;
        name = '';
        description = '';
        isPublic = true;
        selectedUsers = [];
        memberSearch.set('');
        error = null;
    }
    $: if (!open) {
        initialized = false;
    }

    // Computed values
    $: isSubmitting = $createChat.isPending;
    $: searchResults = ($memberSearchQuery.data?.users ?? []).filter(
        (user) => !selectedUsers.some((selected) => selected.id === user.id)
    );

    // Event handlers
    function handleTypeChange(type: ChatType) {
        if (isSubmitting) return;
        chatType = type;
    }

    function addUser(user: UserPublic) {
        if (!user.id || selectedUsers.some((u) => u.id === user.id)) return;
        selectedUsers = [...selectedUsers, user];
        memberSearch.set('');
    }

    function removeUser(id: number) {
        selectedUsers = selectedUsers.filter((u) => u.id !== id);
    }

    function handleSubmit(event: SubmitEvent) {
        event.preventDefault();
        submitForm();
    }

    async function submitForm() {
        if (isSubmitting) return;

        error = null;
        const trimmedName = name.trim();
        if (!trimmedName) {
            error = $_('create_chat.enter_chat_name');
            return;
        }

        try {
            const result = await $createChat.mutateAsync({
                chat_type: chatType,
                name: trimmedName,
                description: description.trim() || undefined,
                is_public: isPublic,
                member_ids: selectedUsers.map((user) => user.id),
            });
            dispatch('created', { chat: result });
            dispatch('close');
        } catch (err) {
            error = apiErrorText(err, 'create_chat.create_error');
        }
    }
</script>

<Modal {open} title={$_('create_chat.create_chat')} on:close={() => !isSubmitting && dispatch('close')}>
    <form class="modal-content" on:submit={handleSubmit}>
        <div class="type-switch" role="tablist">
            <button
                type="button"
                class="type-chip"
                class:active={chatType === ChatType.GROUP}
                role="tab"
                aria-selected={chatType === ChatType.GROUP}
                on:click={() => handleTypeChange(ChatType.GROUP)}
            >
                {$_('create_chat.type_group')}
            </button>
            <button
                type="button"
                class="type-chip"
                class:active={chatType === ChatType.CHANNEL}
                role="tab"
                aria-selected={chatType === ChatType.CHANNEL}
                on:click={() => handleTypeChange(ChatType.CHANNEL)}
            >
                {$_('create_chat.type_channel')}
            </button>
        </div>

        <div class="form-group">
            <label for="chat-name">{$_('create_chat.name')}</label>
            <Input
                id="chat-name"
                type="text"
                bind:value={name}
                placeholder={$_('create_chat.name_placeholder')}
                disabled={isSubmitting}
                required
            />
        </div>

        <div class="form-group">
            <label for="chat-description">{$_('create_chat.description')}</label>
            <Textarea
                id="chat-description"
                bind:value={description}
                placeholder={$_('create_chat.description_placeholder')}
                disabled={isSubmitting}
                rows={2}
            />
        </div>

        <label class="checkbox-label">
            <input type="checkbox" bind:checked={isPublic} disabled={isSubmitting} />
            <span>{$_('create_chat.public')}</span>
        </label>

        <div class="modal-group">
            <div class="modal-group-header">
                <Users size={18} />
                <span>{$_('create_chat.member_selection')}</span>
            </div>
            <div class="member-select">
                <label for="member-search" class="member-search-label">{$_('create_chat.add_member')}</label>
                <Input
                    id="member-search"
                    type="text"
                    bind:value={$memberSearch}
                    placeholder={$_('create_chat.search_user_placeholder')}
                    disabled={isSubmitting}
                />
                {#if $memberSearchQuery.isLoading}
                    <div class="hint">{$_('common.searching')}...</div>
                {:else if searchResults.length > 0}
                    <div class="search-results">
                        {#each searchResults as user (user.id)}
                            <div
                                class="search-result-item"
                                role="button"
                                tabindex="0"
                                on:click={() => addUser(user)}
                                on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && addUser(user)}
                            >
                                <Avatar avatarUrl={user.avatar_url} size="small" />
                                <div class="user-info">
                                    <div class="username">{user.name || user.username}</div>
                                    <div class="full-name">@{user.username}</div>
                                </div>
                            </div>
                        {/each}
                    </div>
                {:else if $memberSearch.trim().length >= 2}
                    <div class="hint muted">{$_('common.not_found')}</div>
                {/if}

                {#if selectedUsers.length}
                    <div class="selected">
                        {#each selectedUsers as user (user.id)}
                            <span class="chip">
                                <Avatar avatarUrl={user.avatar_url} size={20} />
                                {user.name || user.username}
                                <button type="button" on:click={() => removeUser(user.id)} aria-label={$_('common.remove')}>×</button>
                            </span>
                        {/each}
                    </div>
                {/if}
            </div>
        </div>

        {#if error}
            <div class="modal-error">{error}</div>
        {/if}
    </form>

    <div slot="footer">
        <ModalActions align="stretch">
            <Button variant="ghost" on:click={() => dispatch('close')} disabled={isSubmitting}>
                {$_('common.cancel')}
            </Button>
            <Button on:click={submitForm} fullWidth disabled={isSubmitting}>
                {isSubmitting ? $_('create_chat.creating') : $_('create_chat.create_chat')}
            </Button>
        </ModalActions>
    </div>
</Modal>

<style lang="scss">
    .type-switch {
        display: flex;
        gap: 4px;
        padding: 4px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
    }

    .type-chip {
        flex: 1;
        padding: 7px 10px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text-muted);
        font-size: 0.9rem;
        font-weight: 500;
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .type-chip:hover {
        background: var(--overlay-hover);
        color: var(--color-text);
    }

    .type-chip.active {
        background: var(--color-accent-soft);
        color: var(--color-accent);
    }

    .member-select {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .member-search-label {
        display: block;
        margin: 0 0 2px 6px;
        font-size: 0.8rem;
        color: var(--color-accent);
    }

    .search-results {
        margin-top: 4px;
    }

    .search-result-item {
        border-bottom: none;
        border-radius: var(--radius-sm);

        &:last-child {
            border-bottom: none;
        }
    }

    .selected {
        margin-top: 4px;
    }
</style>
