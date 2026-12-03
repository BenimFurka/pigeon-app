<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { formatLastSeen } from '$lib/datetime';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import { useCurrentProfile } from '$lib/queries/profile';
    import { useRelationship, useBlockActions } from '$lib/queries/relationship';
    import { presence } from '$lib/stores/presence';
    import { getServerUrl } from '$lib/config';
    import { buildUserLink } from '$lib/utils/userLinks';
    import type { UserPublic } from '$lib/types/models';
    import { _, format } from 'svelte-i18n';

    // Props
    export let user: UserPublic;
    export let open: boolean = false;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
        message: void;
    }>();

    // Queries and stores
    const currentUserQuery = useCurrentProfile();
    const presenceStore = presence;
    const relationshipQuery = useRelationship(user.id);
    const { block, unblock } = useBlockActions(user.id);

    // State
    let isOnline = false;
    let lastSeenText: string | null = null;
    let linkCopied = false;
    let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

    // Computed values
    $: currentUser = $currentUserQuery.data || null;
    $: relationship = $relationshipQuery.data || null;
    $: presenceState = $presenceStore;
    $: isCurrentUser = currentUser?.id === user.id;

    // Reactive statements
    $: if (user.id) {
        const record = getPresenceRecord(user.id);
        isOnline = Boolean(record?.online);
        const lastSeenAt = record?.lastSeenAt || user.last_seen_at;
        lastSeenText = isOnline ? $_('chat_info.online') : (lastSeenAt ? formatLastSeen(lastSeenAt, $format) : null);
    } else {
        isOnline = false;
        lastSeenText = null;
    }
    
    // Event handlers
    function handleClose() {
        dispatch('close');
    }
    
    function handleMessageClick() {
        dispatch('message');
    }

    async function handleBlock() {
        if (!confirm($_('profile_modal.block_confirm'))) return;
        try {
            await $block.mutateAsync();
        } catch (e) {
            console.error('Failed to block user:', e);
        }
    }

    async function handleUnblock() {
        try {
            await $unblock.mutateAsync();
        } catch (e) {
            console.error('Failed to unblock user:', e);
        }
    }

    $: profileLink = user.username ? buildUserLink(user.username, `${getServerUrl()}/web`) : '';

    async function handleCopyLink() {
        if (!profileLink) return;
        try {
            await navigator.clipboard.writeText(profileLink);
        } catch {
            const el = document.createElement('textarea');
            el.value = profileLink;
            document.body.appendChild(el);
            el.select();
            document.execCommand('copy');
            el.remove();
        }
        linkCopied = true;
        if (copyResetTimer) clearTimeout(copyResetTimer);
        copyResetTimer = setTimeout(() => { linkCopied = false; }, 2000);
    }

    // Utility functions
    function getPresenceRecord(userId: number) {
        return presenceState[userId];
    }
</script>

<Modal
    open={open}
    title={$_('profile_modal.user_profile')}
    showBack={false}
    maxWidth="500px"
    showFooter={!isCurrentUser}
    on:close={handleClose}
>
    <div class="modal-content">
        <div class="avatar-profile-container">
            <Avatar avatarUrl={user.avatar_url} size="xlarge" />
            {#if isOnline}
                <span class="online-dot" title={$_('chat_info.online')} />
            {/if}
        </div>
        
        <div class="user-info-section">
            <h3 class="user-name">{user.name || user.username}</h3>
            <div class="username">@{user.username}</div>
            
            {#if lastSeenText}
                <div class="status-text" class:online={isOnline}>
                    {lastSeenText}
                </div>
            {/if}
            
            {#if user.bio}
                <div class="bio">
                    <h4>{$_('chat_info.about')}</h4>
                    <p>{user.bio}</p>
                </div>
            {/if}

            {#if relationship?.blocked_me}
                <div class="blocked-hint">{$_('profile_modal.blocked_by_them')}</div>
            {/if}
        </div>
    </div>
    
    <div slot="footer">
        <ModalActions align="stretch">
            {#if !isCurrentUser}
                <Button variant="outline" fullWidth on:click={handleMessageClick}>
                    {$_('profile_modal.send_message')}
                </Button>
                {#if relationship?.is_blocked}
                    <Button variant="outline" fullWidth on:click={handleUnblock} disabled={$unblock.isPending}>
                        {$_('profile_modal.unblock')}
                    </Button>
                {:else}
                    <Button variant="danger" fullWidth on:click={handleBlock} disabled={$block.isPending}>
                        {$_('profile_modal.block')}
                    </Button>
                {/if}
            {/if}
            {#if profileLink}
                <Button variant="outline" fullWidth on:click={handleCopyLink}>
                    {linkCopied ? $_('profile_modal.link_copied') : $_('profile_modal.copy_link')}
                </Button>
            {/if}
        </ModalActions>
    </div>
</Modal>

<style lang="scss">
    .blocked-hint {
        margin-top: 12px;
        color: var(--color-text-muted);
        font-size: 0.9rem;
    }
</style>
