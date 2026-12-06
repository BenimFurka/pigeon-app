<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import Input from '$lib/components/shared/Input.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import { useSearch } from '$lib/queries/search';
    import { presence, type PresenceRecord } from '$lib/stores/presence';
    import { writable } from 'svelte/store';
    import { createDebouncedSearchTerm } from '$lib/stores/searchQuery';
    import { UserMinus, Shield, Ban, Undo2, Check } from 'lucide-svelte';
    import type { Chat, ChatMember } from '$lib/types/models';
    import { useCurrentProfile } from '$lib/queries/profile';
    import { useAddMember, useRemoveMember, useBanMember, useUnbanMember, useChatBans } from '$lib/queries/chats';
    import MemberListItem from '$lib/components/shared/MemberListItem.svelte';
    import EditMemberPermissionsModal from './EditMemberPermissionsModal.svelte';
    import { formatLastSeen } from '$lib/datetime';
    import type { UserPublic } from '$lib/types/models';
    import { _, format } from 'svelte-i18n';
    import { ALL_PERMISSIONS, Permission, hasPermission } from '$lib/utils/permissions';

    import { apiErrorText } from '$lib/errors';
    // Props
    export let chat: Chat;
    export let open: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
        back: void;
        userClick: { user: UserPublic };
    }>();

    // Queries and stores
    const presenceStore = { subscribe: presence.subscribe };
    const currentUserQuery = useCurrentProfile();
    const memberSearchInput = writable('');
    const debouncedMemberSearch = createDebouncedSearchTerm(memberSearchInput);
    const memberSearchQuery = useSearch(debouncedMemberSearch, {
        scope: 'users',
    });

    // Mutations from queries
    const addMemberMutation = useAddMember();
    const removeMemberMutation = useRemoveMember();
    const banMemberMutation = useBanMember();
    const unbanMemberMutation = useUnbanMember();
    const initialMembership = chat.members.find(m => m.user_id === $currentUserQuery.data?.id);
    const bansQuery = useChatBans(chat.id, {
        enabled: Boolean(initialMembership && hasPermission(initialMembership.permissions, Permission.BAN_MEMBERS)),
    });

    // State
    let selectedUsers: any[] = [];
    let isSubmitting = false;
    let error: string | null = null;
    let presenceState: Partial<Record<number, PresenceRecord>> = {};
    let editingMember: ChatMember | null = null;
    let isPermissionsModalOpen = false;
    
    // Reactive statements
    $: members = chat.members;
    $: currentUser = $currentUserQuery.data || null;
    $: myMembership = currentUser ? members.find(m => m.user_id === currentUser.id) : null;
    $: isOwner = chat.owner_id === currentUser?.id;
    $: myPermissions = isOwner ? ALL_PERMISSIONS : (myMembership?.permissions ?? 0);
    $: canAddMembers = isOwner || hasPermission(myPermissions, Permission.ADD_MEMBERS);
    $: canRemoveMembers = isOwner || hasPermission(myPermissions, Permission.REMOVE_MEMBERS);
    $: canBanMembers = isOwner || hasPermission(myPermissions, Permission.BAN_MEMBERS);
    $: canManagePermissions = isOwner || hasPermission(myPermissions, Permission.MANAGE_PERMISSIONS);
    $: bannedUsers = $bansQuery.data ?? [];
    let bansRequested = false;
    $: if (canBanMembers && !bansRequested) {
        bansRequested = true;
        $bansQuery.refetch();
    }
    $: chatType = chat.chat_type;
    $: presenceState = $presenceStore;
    $: filteredSearchResults = ($memberSearchQuery.data?.users || []).filter((user: any) => 
        !members.some((m: any) => m.user_id === user.id)
    );

    // Event handlers
    function handleClose() {
        if (!isSubmitting) {
            memberSearchInput.set('');
            selectedUsers = [];
            error = null;
            dispatch('close');
        }
    }
    
    function handleBack() {
        if (!isSubmitting) {
            memberSearchInput.set('');
            selectedUsers = [];
            error = null;
            dispatch('back');
        }
    }
    
    function handleSelectUser(user: any) {
        const index = selectedUsers.findIndex(u => u.id === user.id);
        if (index === -1) {
            selectedUsers = [...selectedUsers, user];
        } else {
            selectedUsers = selectedUsers.filter(u => u.id !== user.id);
        }
    }
    
    async function handleAddSelected() {
        if (!canAddMembers || selectedUsers.length === 0) return;
        error = null;
        isSubmitting = true;
        try {
            for (const user of selectedUsers) {
                await $addMemberMutation.mutateAsync({ chatId: chat.id, userId: user.id });
            }
            selectedUsers = [];
            memberSearchInput.set('');
        } catch (e: any) {
            error = apiErrorText(e, 'manage_members.add_members_error');
        } finally {
            isSubmitting = false;
        }
    }

    function handleRemoveMember(userId: number) {
        if (!canRemoveMembers || userId === chat.owner_id) return;
        error = null;
        $removeMemberMutation.mutate({ chatId: chat.id, userId });
    }

    function handleBanMember(userId: number) {
        if (!canBanMembers || userId === chat.owner_id) return;
        error = null;
        $banMemberMutation.mutate({ chatId: chat.id, userId });
    }

    function handleUnbanMember(userId: number) {
        if (!canBanMembers) return;
        error = null;
        $unbanMemberMutation.mutate({ chatId: chat.id, userId });
    }

    function handleEditPermissions(member: ChatMember) {
        if (!canManagePermissions || member.user_id === chat.owner_id) return;
        editingMember = member;
        isPermissionsModalOpen = true;
    }

    function handlePermissionsModalClose() {
        isPermissionsModalOpen = false;
        editingMember = null;
    }
    
    function handleUserClick(event: CustomEvent) {
        dispatch('userClick', event.detail);
    }

    // Utility functions
    function getPresenceRecord(userId: number) {
        return presenceState[userId];
    }

    function getStatusText(userId: number) {
        const record = getPresenceRecord(userId);
        if (record?.online) {
            return $_('chat_info.online');
        }
        return formatLastSeen(record?.lastSeenAt, $format) ?? $_('chat_info.offline');
    }
</script>

<Modal
    open={open}
    title={$_('manage_members.manage_members')}
    showBack={true}
    maxWidth="540px"
    disabled={isSubmitting}
    on:close={handleClose}
    on:back={handleBack}
>
    <div class="modal-content">
        <div class="modal-group flat">
            <div class="modal-group-header">
                <span>{$_('manage_members.add_members')}</span>
            </div>
            <div class="search-box">
                <Input
                    type="text"
                    bind:value={$memberSearchInput}
                    placeholder={$_('manage_members.search_users_placeholder')}
                    disabled={isSubmitting}
                />
            </div>
            {#if selectedUsers.length > 0}
                <div class="selected">
                    {#each selectedUsers as user (user.id)}
                        <span class="chip">
                            <Avatar avatarUrl={user.avatar_url} size={20} />
                            {user.name || user.username}
                            <button
                                type="button"
                                on:click={() => handleSelectUser(user)}
                                aria-label={$_('common.remove')}
                            >×</button>
                        </span>
                    {/each}
                </div>
                <Button className="add-selected-btn" on:click={handleAddSelected} disabled={!canAddMembers || isSubmitting}>
                    {$_('manage_members.add_selected')} ({selectedUsers.length})
                </Button>
            {/if}

            {#if $memberSearchQuery.isLoading}
                <div class="loading">{$_('common.searching')}...</div>
            {:else if filteredSearchResults.length > 0}
                <div class="search-results">
                    {#each filteredSearchResults as user (user.id)}
                        {@const isSelected = selectedUsers.some(u => u.id === user.id)}
                        <div
                            class={`search-result-item ${isSelected ? 'selected' : ''}`}
                            role="button"
                            tabindex="0"
                            on:click={() => handleSelectUser(user)}
                            on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && handleSelectUser(user)}
                        >
                            <Avatar avatarUrl={user.avatar_url} size="small" />
                            <div class="user-info">
                                <div class="username">{user.name || user.username}</div>
                                {#if user.username}
                                    <div class="full-name">@{user.username}</div>
                                {/if}
                            </div>
                            {#if isSelected}
                                <Check size={16} class="selected-check" />
                            {/if}
                        </div>
                    {/each}
                </div>
            {:else if $memberSearchInput && !isSubmitting}
                <div class="no-results">
                    {$_('manage_members.no_users_found')}
                </div>
            {/if}
        </div>
        
        <div class="modal-group flat">
            <div class="modal-group-header">
                <span>{$_('manage_members.members')} ({members.length || 0})</span>
            </div>
            
            {#if members.length === 0}
                <div class="no-results">
                    {$_('manage_members.no_members')}
                </div>
            {:else}
                <div class="members-list">
                    {#each members as m (m.user_id)}
                        <MemberListItem
                            userId={m.user_id}
                            role={m.role}
                            isOnline={Boolean(getPresenceRecord(m.user_id)?.online)}
                            statusText={getStatusText(m.user_id)}
                            on:userClick={handleUserClick}
                        >
                        <svelte:fragment slot="actions">
                            {#if m.user_id !== chat.owner_id}
                                <div class="member-actions">
                                    {#if canManagePermissions}
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            on:click={() => handleEditPermissions(m)}
                                            ariaLabel={$_('manage_members.edit_permissions')}
                                        >
                                            <Shield size={16} />
                                        </Button>
                                    {/if}
                                    {#if canBanMembers}
                                        <Button
                                            variant="danger"
                                            size="icon"
                                            on:click={() => handleBanMember(m.user_id)}
                                            ariaLabel={$_('manage_members.ban_member')}
                                        >
                                            <Ban size={16} />
                                        </Button>
                                    {:else if canRemoveMembers}
                                        <Button
                                            variant="danger"
                                            size="icon"
                                            on:click={() => handleRemoveMember(m.user_id)}
                                            ariaLabel={$_('manage_members.remove_member')}
                                        >
                                            <UserMinus size={16} />
                                        </Button>
                                    {/if}
                                </div>
                            {/if}

                                </svelte:fragment>
                        </MemberListItem>
                    {/each}
                </div>
            {/if}
        </div>
        
        {#if canBanMembers && bannedUsers.length > 0}
            <div class="modal-group flat">
                <div class="modal-group-header">
                    <span>{$_('manage_members.banned_members')} ({bannedUsers.length})</span>
                </div>
                <div class="members-list">
                    {#each bannedUsers as ban (ban.user_id)}
                        <div class="banned-row">
                            <Avatar avatarUrl={ban.avatar_url} size={40} />
                            <div class="user-info">
                                <div class="username">{ban.name || ban.username}</div>
                                {#if ban.username}
                                    <div class="full-name">@{ban.username}</div>
                                {/if}
                            </div>
                            <Button
                                variant="ghost"
                                size="small"
                                on:click={() => handleUnbanMember(ban.user_id)}
                                ariaLabel={$_('manage_members.unban_member')}
                            >
                                <Undo2 size={16} />
                            </Button>
                        </div>
                    {/each}
                </div>
            </div>
        {/if}

        {#if error}
            <div class="modal-error">
                {error}
            </div>
        {/if}
    </div>
    
    <div slot="footer">
        <ModalActions align="stretch">
            <Button on:click={handleClose} variant="outline" fullWidth disabled={isSubmitting}>
                {$_('common.done')}
            </Button>
        </ModalActions>
    </div>
</Modal>

{#if editingMember}
    <EditMemberPermissionsModal
        chatId={chat.id}
        member={editingMember}
        open={isPermissionsModalOpen}
        {chatType}
        {isOwner}
        callerPermissions={myPermissions}
        on:close={handlePermissionsModalClose}
    />
{/if}

<style lang="scss">
    .modal-group.flat {
        padding: 0;
        background: transparent;
    }

    .search-section,
    .members-section {
        margin-bottom: 8px;
    }

    .selected {
        margin: 4px 0 8px;
    }

    .flat :global(.add-selected-btn) {
        margin: 0;
        align-self: flex-start;
    }

    :global(.selected-check) {
        flex-shrink: 0;
        color: var(--color-accent);
    }

    .banned-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 12px;
        border-bottom: 1px solid var(--color-border);
    }

    .banned-row:last-child {
        border-bottom: none;
    }

    .banned-row .user-info {
        flex: 1;
        min-width: 0;
    }

    .banned-row :global(.btn) {
        margin: 0;
    }

    @media (max-width: 576px) {
        .banned-row {
            padding: 6px 8px;
        }
    }
</style>
