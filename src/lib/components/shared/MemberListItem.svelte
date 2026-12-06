<script lang="ts">
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import { useProfile } from '$lib/queries/profile';
    import type { UserPublic } from '$lib/types/models';
    import { createEventDispatcher } from 'svelte';
    import { _ } from 'svelte-i18n';

    // Props
    export let userId: number;
    export let role: string | null = null;
    export let statusText: string | null = null;
    export let isOnline: boolean = false;
    export let clickable = true;
    
    // Event dispatcher
    const dispatch = createEventDispatcher<{
        userClick: { user: UserPublic };
    }>();

    // Queries
    const profileQuery = useProfile(userId, { enabled: Boolean(userId) });

    // State
    let profile: UserPublic | null = null;

    // Computed values
    $: profile = $profileQuery.data || null;
    $: avatarUrl = profile?.avatar_url ?? null;
    $: displayName = profile?.name || profile?.username || `${$_('member_list.user')} #${userId}`;
    $: username = profile?.username ? `@${profile.username}` : null;
    
    // Event handlers
    function handleClick() {
        if (profile) {
            dispatch('userClick', { user: profile });
        }
    }
</script>

<div 
    class="member-item no-text-select" 
    class:clickable
    on:click={handleClick}
    role="button"
    tabindex="0"
    on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick(); } }}
>
    <div class="member-main">
        <div class="avatar-wrapper">
            <Avatar {avatarUrl} size={40} />
            {#if isOnline}
                <span class="online-dot" title={$_('chat_info.online')}></span>
            {/if}
        </div>
        <div class="member-text">
            <div class="name">{displayName}</div>
            <div class="meta">
                {#if username}
                    <span class="username meta-part">{username}</span>
                {/if}
                {#if role}
                    <span class="meta-part role">{role}</span>
                {/if}
                {#if statusText}
                    <span class="meta-part status" class:online={isOnline}>{statusText}</span>
                {/if}
            </div>
        </div>
    </div>
    <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
    <div class="member-actions" on:click|stopPropagation>
        <slot name="actions" />
    </div>
</div>

<style>
    .member-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        box-sizing: border-box;
        gap: 12px;
        width: 100%;
        padding: 8px 12px;
        border-radius: 0;
        background-color: transparent;
        border-bottom: 1px solid var(--color-border);
    }

    .member-item:last-child {
        border-bottom: none;
    }
    
    .member-item.clickable {
        cursor: pointer;
        transition: background-color 0.2s;
    }
    
    .member-item.clickable:hover {
        background-color: var(--surface-glass);
    }

    .member-main {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 1;
        min-width: 0;
    }

    .avatar-wrapper {
        position: relative;
        --online-dot-size: 11px;
    }

    .online-dot {
        position: absolute;
        right: calc(var(--online-dot-size) * -0.2);
        bottom: calc(var(--online-dot-size) * -0.2);
        width: var(--online-dot-size);
        height: var(--online-dot-size);
        border-radius: 50%;
        background: var(--color-online);
        border: var(--online-dot-border, 2px) solid var(--color-bg-elevated);
    }

    .member-text {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .name {
        font-size: 0.95rem;
        font-weight: 600;
        color: var(--color-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .meta {
        display: flex;
        align-items: center;
        gap: 0;
        font-size: 0.8rem;
        line-height: 1.25;
        color: var(--color-text-muted);
        flex-wrap: nowrap;
        white-space: nowrap;
        min-width: 0;
        max-width: 100%;
        overflow: hidden;
    }

    .meta > .meta-part {
        display: inline-flex;
        align-items: center;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .username {
        opacity: 0.8;
    }

    .meta-part + .meta-part::before {
        content: '·';
        margin: 0 4px;
        opacity: 0.5;
        flex-shrink: 0;
    }

    .meta-part.role {
        color: var(--color-text);
        opacity: 0.75;
        flex-shrink: 0;
    }

    .meta-part.status {
        flex-shrink: 0;
    }

    .meta-part.status.online {
        color: var(--color-online);
    }

    @media (max-width: 576px) {
        .member-item {
            padding: 6px 8px;
            gap: 8px;
        }
    }

    .member-actions :global(*) {
        display: inline-flex;
    }

    .member-actions :global(.btn) {
        margin: 0;
    }
</style>
