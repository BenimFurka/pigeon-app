<script lang="ts">
    import { onMount } from 'svelte';
    import AuthLayout from '$lib/components/layout/AuthLayout.svelte';
    import LeftLayout from '$lib/components/layout/LeftLayout.svelte';
    import { loggedIn } from '$lib/stores/auth';
    import RightLayout from '$lib/components/layout/RightLayout.svelte';
    import Sidebar from '$lib/components/layout/Sidebar.svelte';
    import BottomNav from '$lib/components/layout/BottomNav.svelte';
    import type { ChatPreview } from '$lib/types/models';
    import { ChatType } from '$lib/types/models';
    import { session } from '$lib/session';
    import '$lib/stores/window';
    import '$lib/stores/connection';
    import CreateChatModal from '$lib/components/forms/modals/CreateChatModal.svelte';
    import SettingsModal from '$lib/components/forms/modals/SettingsModal.svelte';
    import JoinByInviteModal from '$lib/components/forms/modals/JoinByInviteModal.svelte';
    import { softNavigate } from '$lib/utils/softNavigation';
    import { activeChatId } from '$lib/stores/activeChat';
    import { requestChatOpen, rememberSelectedChat } from '$lib/stores/chatNavigation';
    import { joinByInviteTarget } from '$lib/stores/invitePrompt';
    import { takeInviteFromUrl } from '$lib/utils/invites';
    import { extractUsernameParam } from '$lib/utils/userLinks';
    import { requestProfileByUsername } from '$lib/stores/profilePrompt';
    import { hotkeys, matchesHotkey } from '$lib/stores/hotkeys';

    let selectedChat: ChatPreview | null = null;
    let isMobile = false;
    let leftVisible = true;
    let rightVisible = true;
    let isCreateChatOpen = false;
    let createChatPreset: { chatType?: ChatType } = {};
    let swipeDeltaX = 0;

    let showSettingsModal = false;
    let settingsModal: SettingsModal | undefined;

    let isJoinByInviteOpen = false;
    let joinInviteCode = '';
    let lastJoinRequestId = 0;
    let pendingInviteFromUrl = '';
    let pendingUserFromUrl = '';

    let initialized = false;

    initializeApp();

    
    async function initializeApp() {
        try {
            await session.initialize();
        } catch (error) {
            console.error("Error in initialization:", error);
        }
        initialized = true;
    }

    function updateViewportState() {
        if (typeof window !== 'undefined') {
            isMobile = window.innerWidth <= 576;
        }
    }


    onMount(() => {
        updateViewportState();
        const handleResize = () => {
            updateViewportState();
        };
        window.addEventListener('resize', handleResize);

        pendingInviteFromUrl = takeInviteFromUrl();
        pendingUserFromUrl = takeUserFromUrl();

        const unsubscribeJoin = joinByInviteTarget.subscribe((request) => {
            if (!request || request.requestId === lastJoinRequestId) return;
            lastJoinRequestId = request.requestId;
            openJoinByInvite(request.code);
        });

        const handleKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const tag = target?.tagName.toLowerCase();
            const isTypingTarget =
                tag === 'input' || tag === 'textarea' || target?.isContentEditable;

            if (matchesHotkey(event, $hotkeys.toggle_settings)) {
                event.preventDefault();
                if (showSettingsModal) {
                    settingsModal?.requestClose();
                } else {
                    showSettingsModal = true;
                }
                return;
            }

            if (matchesHotkey(event, $hotkeys.focus_search)) {
                event.preventDefault();
                const fields = Array.from(
                    document.querySelectorAll<HTMLInputElement>('.search-input-field')
                );
                const visibleField = fields.find((el) => {
                    if (el.closest('.mobile-hidden')) return false;
                    const layer = el.closest('.bar-layer');
                    if (layer && !layer.classList.contains('active')) return false;
                    return true;
                });
                visibleField?.focus();
                return;
            }

            if (isTypingTarget) return;
        };
        
        window.addEventListener('keydown', handleKeyDown);
        
        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('keydown', handleKeyDown);
            unsubscribeJoin();
        };
    });

    $: leftVisible = isMobile ? !selectedChat : true;
    $: rightVisible = isMobile ? Boolean(selectedChat) : true;
    $: activeChatId.set(selectedChat?.id != null && selectedChat.id > 0 ? selectedChat.id : null);

    function handleChatSelect(event: CustomEvent<{ chat: ChatPreview }>) {
        const { chat } = event.detail;
        rememberSelectedChat(chat);
        selectedChat = chat;
        softNavigate(`/chats/${chat.id}`);
    }

    function handleBackToList() {
        selectedChat = null;
        softNavigate('/');
    }

    function handleSwipeStart(event: CustomEvent<{ deltaX: number }>) {
        swipeDeltaX = event.detail.deltaX;
    }

    function handleSwipeMove(event: CustomEvent<{ deltaX: number }>) {
        swipeDeltaX = event.detail.deltaX;
    }

    function handleSwipeEnd() {
        swipeDeltaX = 0;
    }

    function openSettings() {
        showSettingsModal = true;
    }

    function closeSettingsModal() {
        showSettingsModal = false;
    }

    function openCreateChat(preset?: { chatType?: ChatType }) {
        createChatPreset = preset ? { ...preset } : {};
        isCreateChatOpen = true;
    }

    function closeCreateChat() {
        isCreateChatOpen = false;
    }

    function handleChatCreated(event: CustomEvent<{ chat: ChatPreview }>) {
        const { chat } = event.detail;
        selectedChat = chat;
        isCreateChatOpen = false;
        softNavigate(`/chats/${chat.id}`);
    }

    function takeUserFromUrl(): string {
        if (typeof window === 'undefined') return '';

        const username = extractUsernameParam(window.location.search);
        if (!username) return '';

        const url = new URL(window.location.href);
        url.searchParams.delete('u');
        url.searchParams.delete('user');
        window.history.replaceState({}, '', url.toString());
        return username;
    }

    function openJoinByInvite(code: string = '') {
        joinInviteCode = typeof code === 'string' ? code : '';
        isJoinByInviteOpen = true;
    }

    function closeJoinByInvite() {
        isJoinByInviteOpen = false;
        joinInviteCode = '';
    }

    function handleJoinedViaInvite(event: CustomEvent<{ chatId: number }>) {
        requestChatOpen(event.detail.chatId);
    }

    $: if (initialized && $loggedIn && pendingInviteFromUrl) {
        openJoinByInvite(pendingInviteFromUrl);
        pendingInviteFromUrl = '';
    }

    $: if (initialized && $loggedIn && pendingUserFromUrl) {
        requestProfileByUsername(pendingUserFromUrl);
        pendingUserFromUrl = '';
    }
</script>

{#if initialized && $loggedIn}
    <main class={`app ${isMobile ? 'mobile' : ''}`}>
        {#if !isMobile}
            <Sidebar
                isSettingsOpen={showSettingsModal}
                onOpenSettings={openSettings}
                onOpenCreateChat={openCreateChat}
                onOpenJoinByInvite={openJoinByInvite}
            />
        {/if}
        <LeftLayout
            isMobile={isMobile}
            isVisible={leftVisible}
            selectedChatId={selectedChat?.id ?? null}
            on:select={handleChatSelect}
            onOpenCreateChat={openCreateChat}
            onOpenJoinByInvite={openJoinByInvite}
            {swipeDeltaX}
        />
        <RightLayout
            selectedChat={selectedChat}
            onBack={handleBackToList}
            isMobile={isMobile}
            isVisible={rightVisible}
            on:select={handleChatSelect}
            on:swipeStart={handleSwipeStart}
            on:swipeMove={handleSwipeMove}
            on:swipeEnd={handleSwipeEnd}
        />
        {#if isMobile}
            <BottomNav
                hidden={Boolean(selectedChat)}
                {swipeDeltaX}
                onOpenSettings={openSettings}
                settingsOpen={showSettingsModal}
            />
        {/if}
    </main>

    <CreateChatModal
        open={isCreateChatOpen}
        initialChatType={createChatPreset.chatType ?? ChatType.GROUP}
        on:created={handleChatCreated}
        on:close={closeCreateChat}
    />

    <JoinByInviteModal
        open={isJoinByInviteOpen}
        initialCode={joinInviteCode}
        on:close={closeJoinByInvite}
        on:joined={handleJoinedViaInvite}
    />
{:else}
    <main class="auth">
        <AuthLayout></AuthLayout>
    </main>
{/if}

<SettingsModal
  bind:this={settingsModal}
  open={showSettingsModal}
  on:close={closeSettingsModal}
/>

<style>
	.app {
		display: flex;
		width: 100%;
        max-height: var(--window-height);
        position: relative;
        overflow: hidden;
		scroll-behavior: auto;
		scrollbar-width: none;
        contain: layout style paint;
        backface-visibility: hidden;
        transform: translateZ(0);
	}

	.app::-webkit-scrollbar {
		display: none;
	}

    .app.mobile {
        flex-direction: row;
    }

    @media (min-width: 901px) {
        .app {
            height: 100%;
        }
    }

	.auth {
		display: flex;
		flex-direction: column;
		place-content: center;
		place-items: center;
		width: 100%
	}

</style>
