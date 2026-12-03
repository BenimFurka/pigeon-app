<script lang="ts">
    import { createEventDispatcher, onDestroy } from 'svelte';
    import { ChatType, type ChatPreview, type Chat, type ChatMember } from '$lib/types/models';
    import { subscribeToPresence } from '$lib/presence';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import { ArrowLeft, MoreVertical, Search, Bookmark } from 'lucide-svelte';
    import { formatLastSeen } from '$lib/datetime';
    import { _, format } from 'svelte-i18n';
    import { typing } from '$lib/stores/typing';
    import { useCurrentProfile, resolveProfileName } from '$lib/queries/profile';
    import { queryClient } from '$lib/query';
    import { profileKeys, type Profile } from '$lib/queries/profile';
    import CreatePollModal from '$lib/components/forms/modals/CreatePollModal.svelte';
    import Portal from '$lib/components/shared/Portal.svelte';
    import { onMount } from 'svelte';
    
    // Profile query
    const profileQuery = useCurrentProfile();
    
    // Props
    export let chatContext: {
        selectedChat: ChatPreview | null;
        chat: Chat | null;
        isCreator: boolean;
        myMembership: ChatMember | undefined;
        isMobile: boolean;
        onUserClick: (event: CustomEvent) => void;
    };

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        back: void;
        menu: void;
        userClick: { user: any };
        openChatInfo: void;
        createPoll: { poll: any };
        search: void;
    }>();

    // State
    let isOnline = false;
    let chatStatus: string | null = null;
    let unsubscribePresence: (() => void) | null = null;
    let typingUsers: number[] = [];
    let typingUserNames: Map<number, string> = new Map();
    let unsubscribeTyping: (() => void) | null = null;
    let showDropdown = false;
    let showPollCreator = false;

    // Computed values
    $: chatPreview = chatContext.selectedChat;
    $: isMobile = chatContext.isMobile;
    $: avatarUrl = chatPreview?.chat_type === ChatType.DM 
        ? chatPreview.other_user?.avatar_url 
        : chatPreview?.avatar_url;
    $: isSaved = chatPreview?.chat_type === ChatType.SAVED;
    $: displayName = isSaved
        ? $_('chat.saved')
        : chatPreview?.chat_type === ChatType.DM
            ? chatPreview.other_user?.name
            : chatPreview?.name;
    $: chatId = chatPreview?.id && chatPreview.id > 0 ? Number(chatPreview.id) : null;
    $: typingStatus = getTypingStatus(typingUsers, chatPreview?.chat_type);

    // Reactive statements
    $: {
        isOnline = false;
        chatStatus = null;
        
        if (unsubscribePresence) {
            unsubscribePresence();
            unsubscribePresence = null;
        }
        
        if (unsubscribeTyping) {
            unsubscribeTyping();
            unsubscribeTyping = null;
        }

        typingUserNames = new Map();
        
        if (chatPreview?.chat_type === ChatType.DM && chatPreview.other_user?.id) {
            unsubscribePresence = subscribeToPresence(
                chatPreview.other_user.id,
                (online, lastSeenAt) => {
                    isOnline = online;
                    if (online) {
                        chatStatus = $_('presence.online');
                    } else if (lastSeenAt) {
                        chatStatus = formatLastSeen(lastSeenAt, $format) || $_('presence.offline');
                    } else {
                        chatStatus = $_('presence.offline');
                    }
                }
            );
        } else if (chatPreview && !isSaved) {
            chatStatus = chatPreview.chat_type === ChatType.GROUP
                ? $format('chat_header.members', { values: { count: chatPreview.member_count } })
                : $format('chat_header.subscribers', { values: { count: chatPreview.member_count } });
        }
        
        if (chatId) {
            unsubscribeTyping = typing.subscribe(($typing) => {
                const chatState = $typing[chatId];
                if (chatState) {
                    const now = Date.now();
                    const allTypingUsers = Object.entries(chatState)
                        .filter(([_, timestamp]) => now - timestamp < 15000)
                        .map(([userId, _]) => Number(userId));

                    typingUsers = allTypingUsers.filter(userId => userId !== $profileQuery.data?.id);
                } else {
                    typingUsers = [];
                }

                refreshTypingNames(typingUsers);
            });
        }
    }

    function refreshTypingNames(userIds: number[]) {
        const next = new Map<number, string>();
        const missing: number[] = [];

        for (const userId of userIds) {
            const cached = queryClient.getQueryData<Profile>(profileKeys.detail(userId));
            if (cached?.name) {
                next.set(userId, cached.name);
            } else {
                missing.push(userId);
            }
        }

        typingUserNames = next;
        if (missing.length === 0) return;

        void Promise.all(missing.map((id) => resolveProfileName(id))).then((names) => {
            const stillTyping = new Set(typingUsers);
            let changed = false as boolean;
            const updated = new Map(typingUserNames);
            names.forEach((name, i) => {
                const userId = missing[i];
                if (name && stillTyping.has(userId) && updated.get(userId) !== name) {
                    updated.set(userId, name);
                    changed = true;
                }
            });
            if (changed) typingUserNames = updated;
        });
    }

    // Lifecycle hooks
    onMount(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.dropdown-container')) {
                showDropdown = false;
            }
        };
        
        document.addEventListener('click', handleClickOutside);
        
        return () => {
            document.removeEventListener('click', handleClickOutside);
        };
    });

    onDestroy(() => {
        if (unsubscribePresence) {
            unsubscribePresence();
        }
        if (unsubscribeTyping) {
            unsubscribeTyping();
        }
    });

    // Utility functions
    function getTypingStatus(users: number[], chatType?: string): string | null {
        if (users.length === 0) return null;

        const names = users.map(userId => typingUserNames.get(userId)).filter(Boolean) as string[];
        const nameList = names.length > 0 ? names.join(', ') : null;

        if (chatType === ChatType.DM) {
            return users.length === 1
                ? (nameList ? $format('typing.user_is_typing', { values: { name: nameList } }) : $_('typing.is_typing'))
                : (nameList ? $format('typing.users_are_typing', { values: { name: nameList } }) : $_('typing.are_typing'));
        } else {
            if (users.length === 1) {
                return nameList
                    ? $format('typing.user_is_typing', { values: { name: nameList } })
                    : $_('typing.one_user_typing');
            } else if (users.length === 2) {
                return nameList
                    ? $format('typing.users_are_typing', { values: { name: nameList } })
                    : $_('typing.two_users_typing');
            } else {
                return nameList
                    ? $format('typing.many_users_named_typing', { values: { names: nameList, count: users.length - names.length } })
                    : $format('typing.many_users_typing', { values: { count: users.length } });
            }
        }
    }

    // Event handlers
    function handleOpenChatInfo() {
        if (isSaved) return;
        dispatch('openChatInfo');
    }

    function toggleDropdown() {
        showDropdown = !showDropdown;
    }

    function openPollCreator() {
        showDropdown = false;
        showPollCreator = true;
    }

    function handleCreatePoll(event: CustomEvent<{ poll: unknown }>) {
        dispatch('createPoll', { poll: event.detail.poll });
    }

    function handleClosePollCreator() {
        showPollCreator = false;
    }
</script>

<div class="chat-header">
    <div class="header-left">
        {#if isMobile}
            <button class="back-button" on:click={() => dispatch('back')} aria-label={$_('chat_header.back_to_chat_list')}>
                <ArrowLeft size={18} />
            </button>
        {/if}
        {#if chatPreview}
        <div class="chat-info" role="button" tabindex="0" on:click={handleOpenChatInfo} on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleOpenChatInfo(); } }}>
            <div class="avatar-container">
                {#if isSaved}
                    <div class="saved-avatar"><Bookmark size={20} /></div>
                {:else}
                    <Avatar {avatarUrl} />
                {/if}
                {#if chatPreview.chat_type === ChatType.DM && isOnline}
                    <span class="online-dot" title={$_('chat_info.online')} />
                {/if}
            </div> 
            <div class="chat-details">
                <span class="chat-name">{displayName}</span>
                {#if typingStatus}
                    <div class="chat-status typing">
                        <span class="typing-dots">{typingStatus}</span>
                    </div>
                {:else if chatStatus}
                    <div class="chat-status" class:online={isOnline}>
                        {chatStatus}
                    </div>
                {/if}
            </div>
        </div>
        {/if}
    </div>
    {#if chatPreview}
    <div class="header-right">
        <button
            class="menu-button"
            on:click={() => dispatch('search')}
            title={$_('chat_header.search_in_chat')}
            aria-label={$_('chat_header.search_in_chat')}
            type="button"
        >
            <Search size={20} />
        </button>
        <div class="dropdown-container" on:click={toggleDropdown} on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleDropdown(); } }} tabindex="0" role="button" aria-label={$_('chat_header.more_options')}>
            <button class="menu-button" aria-label={$_('chat_header.more_options')}>
                <MoreVertical size={20} />
            </button>
            
            {#if showDropdown}
            <div class="dropdown-menu" role="menu" tabindex="-1" on:click|stopPropagation on:keydown|stopPropagation>
                <button class="dropdown-item" role="menuitem" on:click={openPollCreator} on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPollCreator(); } }}>
                    {$_('poll.create_poll')}
                </button>
            </div>
            {/if}
        </div>
    </div>
    {/if}
</div>

<Portal>
    <CreatePollModal
        open={showPollCreator}
        on:close={handleClosePollCreator}
        on:create={handleCreatePoll}
    />
</Portal>

<style>
    .chat-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
    }
    
    .header-left {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 1;
        min-width: 0;
        overflow: hidden;
    }
    
    .header-right {
        display: flex;
        align-items: center;
        flex-shrink: 0;
    }
    
    .dropdown-container {
        position: relative;
        display: inline-block;
    }
    
    .menu-button {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
        padding: 0;
    }

    .menu-button:hover {
        background: var(--surface-glass);
        color: var(--color-text);
    }
    
    .dropdown-menu {
        position: absolute;
        top: 100%;
        right: 0;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        min-width: 180px;
        z-index: 1000;
        overflow: hidden;
        margin-top: 4px;
    }
    
    .dropdown-item {
        width: 100%;
        padding: 10px 16px;
        border: none;
        background: transparent;
        color: var(--color-text);
        text-align: left;
        cursor: pointer;
        font-size: 14px;
        transition: background-color 0.2s;
        display: flex;
        align-items: center;
        gap: 8px;
    }
    
    .dropdown-item:hover {
        background: var(--surface-glass);
    }
    
    .dropdown-item:focus {
        outline: 2px solid var(--color-accent);
        outline-offset: -2px;
    }
    
    .chat-info {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 4px 8px;
        border-radius: 6px;
        cursor: pointer;
        transition: background-color 0.2s;
        min-width: 0;
        flex: 1;
        overflow: hidden;
    }
    
    .saved-avatar {
        --avatar-radius: var(--radius-squircle, 22.7%);
        width: 40px;
        height: 40px;
        border-radius: var(--avatar-radius);
        background: var(--color-accent-soft);
        color: var(--color-accent);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }

    .avatar-container {
        position: relative;
        --online-dot-size: 11px;
    }
    
    .online-dot {
        position: absolute;
        bottom: calc(var(--online-dot-size) * -0.2);
        right: calc(var(--online-dot-size) * -0.2);
        width: var(--online-dot-size);
        height: var(--online-dot-size);
        border-radius: 50%;
        background: var(--color-online);
        border: var(--online-dot-border, 2px) solid var(--color-bg-elevated);
    }
    
    .chat-details {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
        overflow: hidden;
    }
    
    .chat-name {
        font-weight: 600;
        font-size: 1rem;
        line-height: 1.4;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
    }
    
    .chat-status {
        font-size: 0.8rem;
        color: var(--color-text-muted);
        line-height: 1.3;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    
    .chat-status.typing {
        color: var(--color-accent);
        font-style: italic;
        font-size: 0.75rem;
        opacity: 0.8;
        animation: fadeInOut 1.5s ease-in-out infinite;
    }
    
    .typing-dots::after {
        content: '';
        animation: dots 1.5s steps(4, end) infinite;
    }
    
    @keyframes fadeInOut {
        0%, 100% { opacity: 0.6; }
        50% { opacity: 1; }
    }
    
    @keyframes dots {
        0% { content: ''; }
        25% { content: '.'; }
        50% { content: '..'; }
        75% { content: '...'; }
        100% { content: ''; }
    }
    
    .chat-status.online {
        color: var(--color-online);
    }
    
    .back-button {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
    }

    .back-button:hover {
        background: var(--surface-glass);
        color: var(--color-text);
    }

    @media (min-width: 768px) {
        .back-button {
            display: none;
        }
    }
</style>
