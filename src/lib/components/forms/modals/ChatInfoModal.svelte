<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { type Chat, type ChatPreview, type ChatMember, ChatType } from '$lib/types/models';
    import { presence, type PresenceRecord } from '$lib/stores/presence';
    import { formatLastSeen } from '$lib/datetime';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import { useCurrentProfile } from '$lib/queries/profile';
    import MemberListItem from '$lib/components/shared/MemberListItem.svelte';
    import { createMutation, useQueryClient } from '@tanstack/svelte-query';
    import { chatKeys } from '$lib/queries/chats';
    import { _, format } from 'svelte-i18n';
    import { Link2 } from 'lucide-svelte';
    import { Permission, hasPermission, hasAnyPermission } from '$lib/utils/permissions';

    // Props
    export let chat: Chat;
    export let chatPreview: ChatPreview;
    export let open: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
        edit: { chat: any };
        back: void;
        manageMembers: void;
        invite: void;
        userClick: { user: any };
    }>();

    // Queries and stores
    const presenceStore = presence;
    const currentUserQuery = useCurrentProfile();
    const queryClient = useQueryClient();

    // Mutations
    const leaveChatMutation = createMutation({
        mutationFn: async () => {
            const { makeRequest, ApiRequestError } = await import('$lib/api');
            const res = await makeRequest(`/chats/${chat.id}/members/${currentUser?.id}`, null, true, 'DELETE');
            if ((res as any).error) { const e = (res as any).error; throw new ApiRequestError(e?.message || $_('chat_info.leave_chat_error'), 'http', e?.code, e?.key); }
            return true;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: chatKeys.detail(chat.id) });
            queryClient.invalidateQueries({ queryKey: chatKeys.previews() });
            dispatch('close');
        },
        onError: (e: any) => {
            console.error('Failed to leave chat:', e);
        }
    });

    // State
    let isOnline = false;
    let lastSeenText: string | null = null;
    let members: ChatMember[] = [];
    let onlineCount = 0;
    let memberCountDisplay = 0;
    let myMembership: ChatMember | undefined;
    let presenceState: Partial<Record<number, PresenceRecord>> = {}; 

    // Reactive statements
    $: currentUser = $currentUserQuery.data || null;
    $: avatarUrl = chatPreview.chat_type === ChatType.DM 
        ? chatPreview.other_user?.avatar_url 
        : chatPreview.avatar_url;
    $: displayName = chatPreview.chat_type === ChatType.DM
        ? chatPreview.other_user?.name
        : chatPreview.name;
    $: presenceState = $presenceStore;
    $: members = chat.members;
    $: myMembership = currentUser ? members.find((member) => member.user_id === currentUser.id) : undefined;
    $: canEditChat = Boolean(chat.owner_id === currentUser?.id || (myMembership && hasPermission(myMembership.permissions, Permission.CHANGE_CHAT_INFO)));
    $: canManageMembers = Boolean(chat.owner_id === currentUser?.id || (myMembership && hasAnyPermission(myMembership.permissions, Permission.ADD_MEMBERS | Permission.REMOVE_MEMBERS | Permission.BAN_MEMBERS | Permission.MANAGE_PERMISSIONS)));
    $: canInvite = Boolean(chat.owner_id === currentUser?.id || (myMembership && hasPermission(myMembership.permissions, Permission.MANAGE_INVITES)));
    $: showMembersSectionForChannel = chat.chat_type === ChatType.CHANNEL && canManageMembers;
    $: onlineCount = members.reduce((count, member) => {
        return count + (isMemberOnline(member.user_id) ? 1 : 0);
    }, 0);
    $: memberCountDisplay = members.length || chat.member_count || 0;
    $: modalTitle = chat.chat_type === ChatType.DM 
        ? $_('chat_info.user_info')
        : chat.chat_type === ChatType.GROUP 
        ? $_('chat_info.group_info')
        : $_('chat_info.channel_info');
    
    $: if (chat.chat_type === ChatType.DM && chatPreview.other_user?.id) {
        const record = getPresenceRecord(chatPreview.other_user.id);
        isOnline = Boolean(record?.online);
        const lastSeenAt = record?.lastSeenAt || chatPreview.other_user.last_seen_at;
        lastSeenText = isOnline ? $_('chat_info.online') : (lastSeenAt ? formatLastSeen(lastSeenAt, $format) : null);
    } else {
        isOnline = false;
        lastSeenText = null;
    }

    // Event handlers
    function handleClose() {
        dispatch('close');
    }
    
    function handleEdit() {
        dispatch('edit', { chat });
    }
    
    function handleManageMembers() {
        dispatch('manageMembers');
    }

    function handleInvite() {
        dispatch('invite');
    }
    
    function handleUserClick(event: CustomEvent) {
        dispatch('userClick', event.detail);
    }
    
    function handleLeaveChat() {
        if (confirm($_('chat_info.leave_chat_confirm'))) {
            $leaveChatMutation.mutate();
        }
    }

    // Utility functions
    function getPresenceRecord(userId: number) {
        return presenceState[userId];
    }

    function getMemberStatus(userId: number) {
        const record = getPresenceRecord(userId);
        if (record?.online) {
            return $_('chat_info.online');
        }
        return formatLastSeen(record?.lastSeenAt, $format) ?? $_('chat_info.offline');
    }

    function isMemberOnline(userId: number) {
        return Boolean(getPresenceRecord(userId)?.online);
    }
</script>

<Modal
    open={open}
    title={modalTitle}
    showBack={false}
    showEdit={canEditChat}
    maxWidth="480px"
    on:close={handleClose}
    on:edit={handleEdit}
>
    <div class="modal-content">
        <div class="avatar-profile-container">
            <Avatar avatarUrl={avatarUrl} size={96} />
            {#if chat.chat_type === ChatType.DM && isOnline}
                <span class="online-dot" title={$_('chat_info.online')} />
            {/if}
        </div>
        <div class="user-info-section">
            <h3 class="user-name">{displayName}</h3>
            {#if chat.chat_type === ChatType.DM}
                {#if lastSeenText}
                    <div class="status-text" class:online={isOnline}>
                        {lastSeenText}
                    </div>
                {/if}
                
                {#if chatPreview.other_user?.bio}
                    <div class="bio">
                        <h4>{$_('chat_info.about')}</h4>
                        <p>{chatPreview.other_user.bio}</p>
                    </div>
                {/if}
            
            {:else if chat.chat_type === ChatType.GROUP}
                <div class="member-count">
                    {$format('chat_info.members', { values: { count: memberCountDisplay } })} • {onlineCount} {$_('chat_info.online_lower')}
                </div>
                
                {#if chat.description}
                    <div class="bio">
                        <h4>{$_('chat_info.description')}</h4>
                        <p>{chat.description}</p>
                    </div>
                {/if}
            
            <div class="modal-group chat-info-group flat">
                <div class="modal-group-header group-header">
                    <span>{$_('chat_info.members_title')}</span>
                    <div class="group-header-actions">
                        {#if canInvite}
                            <button class="btn text small" on:click={handleInvite}>
                                <Link2 size={14} />
                                {$_('chat_info.invite_link')}
                            </button>
                        {/if}
                        {#if canManageMembers}
                            <button class="btn text small" on:click={handleManageMembers}>
                                {$_('chat_info.add_member')}
                            </button>
                        {/if}
                    </div>
                </div>
                
                <div class="members-list">
                    {#each members as member (member.user_id)}
                        <MemberListItem
                            userId={member.user_id}
                            role={member.role}
                            isOnline={isMemberOnline(member.user_id)}
                            statusText={getMemberStatus(member.user_id)}
                            on:userClick={handleUserClick}
                        />
                    {/each}
                </div>
            </div>
            
            {#if myMembership && chat.owner_id !== currentUser?.id}
                <button
                    type="button"
                    class="modal-action-row leave-chat-action danger"
                    on:click={handleLeaveChat}
                    disabled={$leaveChatMutation.isPending}
                >
                    {$_('chat_info.leave_group')}
                </button>
            {/if}
            
        {:else if chat.chat_type === ChatType.CHANNEL}
            <div class="subscriber-count">
                {$format('chat_info.subscribers', { values: { count: chat.member_count || 0 } })}
            </div>
            
            {#if chat.description}
                <div class="bio">
                    <h4>{$_('chat_info.description')}</h4>
                    <p>{chat.description}</p>
                </div>
            {/if}

            {#if showMembersSectionForChannel}
            <div class="modal-group chat-info-group flat">
                <div class="modal-group-header group-header">
                    <span>{$_('chat_info.members_title')}</span>
                    <div class="group-header-actions">
                        {#if canInvite}
                            <button class="btn text small" on:click={handleInvite}>
                                <Link2 size={14} />
                                {$_('chat_info.invite_link')}
                            </button>
                        {/if}
                        <button class="btn text small" on:click={handleManageMembers}>
                            {$_('chat_info.manage_members')}
                        </button>
                    </div>
                </div>
                    
                    <div class="members-list">
                        {#each members as member (member.user_id)}
                            <MemberListItem
                                userId={member.user_id}
                                role={member.role}
                                isOnline={isMemberOnline(member.user_id)}
                                statusText={getMemberStatus(member.user_id)}
                                on:userClick={handleUserClick}
                            />
                        {/each}
                    </div>
                </div>
            {/if}

            {#if myMembership && chat.owner_id !== currentUser?.id}
                <button
                    type="button"
                    class="modal-action-row leave-chat-action danger"
                    on:click={handleLeaveChat}
                    disabled={$leaveChatMutation.isPending}
                >
                    {$_('chat_info.leave_channel')}
                </button>
            {/if}
        {/if}
    </div>
    </div>
</Modal>

<style lang="scss">
    .avatar-profile-container {
        --avatar-size-profile: 96px;
        --online-dot-size: 14px;
    }

    .chat-info-group {
        text-align: left;
    }

    .chat-info-group.flat {
        padding: 0;
        background: transparent;
    }

    .group-header {
        justify-content: space-between;
    }

    .group-header-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
    }

    .group-header-actions :global(.btn.text) {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
    }

    .group-header-actions .btn {
        margin: 0;
        min-width: 0;
        min-height: 0;
        padding: 4px 8px;
    }

    .leave-chat-action {
        margin-top: 8px;
        color: var(--color-danger);
    }

    .member-count,
    .subscriber-count {
        color: var(--color-text-muted);
        margin-bottom: 8px;
        font-size: 0.9rem;
    }
</style>
