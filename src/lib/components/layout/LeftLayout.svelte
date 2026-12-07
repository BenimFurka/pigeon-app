<script lang="ts">
    import SearchInput from '$lib/components/shared/SearchInput.svelte';
    import Bar from '$lib/components/layout/Bar.svelte';
    import ChatList from '$lib/components/layout/ChatList.svelte';
    import { createEventDispatcher } from 'svelte';
    import { onMount, tick } from 'svelte';
    import { derived, writable } from 'svelte/store';
    import type { ChatPreview, UserPublic } from '$lib/types/models';
    import { ChatType } from '$lib/types/models';
    import { Plus, Link2, Search, X } from 'lucide-svelte';
    import { useSearch } from '$lib/queries/search';
    import { _ } from 'svelte-i18n';
    import ConnectionBanner from '$lib/components/layout/ConnectionBanner.svelte';
    import {
        debouncedSearchTerm,
        resetSearchInput,
        searchChatOnly,
        searchFocusRequest,
        searchInput,
    } from '$lib/stores/searchQuery';
    import { resolveSearchView } from '$lib/utils/searchState';
    import { requestMessageJump, messageJumpTarget } from '$lib/stores/messageJump';
    import { rememberSelectedChat } from '$lib/stores/chatNavigation';
    import { connectionStatus, connectionLabelKey } from '$lib/stores/connection';
    import SearchJumpBar from '$lib/components/layout/SearchJumpBar.svelte';
    import GlobalAudioPlayer from '$lib/components/layout/GlobalAudioPlayer.svelte';
    import {
        leftPanelWidth,
        LEFT_PANEL_MIN,
        LEFT_PANEL_MAX,
        SIDEBAR_WIDTH,
    } from '$lib/stores/leftPanelWidth';
    
    // Props
    export let isMobile: boolean = false;
    export let isVisible: boolean = true;
    export let onOpenCreateChat: (preset?: { chatType?: ChatType; memberIds?: number[] }) => void = () => {};
    export let onOpenJoinByInvite: (code?: string) => void = () => {};
    export let selectedChatId: number | null = null;
    export let swipeDeltaX: number = 0;

    // Event dispatcher
    const dispatch = createEventDispatcher<{ select: { chat: ChatPreview } }>();

    // Resizing
    let resizing: boolean = false;
    let leftPanelElement: HTMLElement | null = null;
    let searchInputComponent: SearchInput;
    let mobileSearchInputComponent: SearchInput;

    let mobileSearchOpen = false;
    $: if (isMobile && isVisible && $searchInput.trim() && !mobileSearchOpen) {
        mobileSearchOpen = true;
    }
    $: connDegraded = isMobile && $connectionStatus !== 'connected';

    // Computed values
    const selectedChatIdStore = writable<number | null>(null);
    $: selectedChatIdStore.set(selectedChatId != null && selectedChatId > 0 ? selectedChatId : null);
    $: chatOnlyActive = Boolean($searchChatOnly && selectedChatId != null && selectedChatId > 0);

    const searchOptions = derived([searchChatOnly, selectedChatIdStore], ([only, chatId]) =>
        only && chatId != null
            ? { scope: 'messages', chatId, limit: 500 }
            : {}
    );
    const searchQueryResult = useSearch(debouncedSearchTerm, searchOptions);

    $: layoutVisibleClass = isMobile ? (isVisible ? 'mobile-visible' : 'mobile-hidden') : '';
    $: swipeTransform = isMobile && swipeDeltaX > 0 ? `translateX(calc(-100% + ${Math.min(swipeDeltaX, window.innerWidth)}px))` : '';
    $: rootStyle = [
        `--left-panel-width: ${$leftPanelWidth}px`,
        swipeTransform ? `transform: ${swipeTransform}; transition: none;` : '',
    ].filter(Boolean).join('; ');
    $: searchView = resolveSearchView({
        inputTerm: $searchInput,
        debouncedTerm: $debouncedSearchTerm,
        query: $searchQueryResult,
        chatOnly: chatOnlyActive,
    });

    $: searchMessages = searchView.results?.messages ?? [];
    $: messagesTotal = searchView.results?.totals?.messages ?? searchMessages.length;

    let jumpIndex = -1;
    let lastResultsRef: unknown = null;
    $: if (searchView.results !== lastResultsRef) {
        lastResultsRef = searchView.results;
        // Don't pre-select/jump to the first result: the jump bar drives
        // navigation explicitly, and an auto-highlight looks like a stale
        // selection on phones.
        jumpIndex = -1;
    }
    $: if (searchMessages.length === 0 || jumpIndex >= searchMessages.length) jumpIndex = -1;
    $: activeJumpMessageId = jumpIndex >= 0 ? searchMessages[jumpIndex]?.message.id ?? null : null;

    $: showChatFilter = !isMobile && searchView.active && selectedChatId != null && selectedChatId > 0;
    $: showJumpBar = !isMobile && searchView.chatOnly && searchView.active && searchMessages.length > 0;

    function jumpToSearchResult(index: number) {
        if (searchMessages.length === 0 || selectedChatId == null) return;
        const normalized = ((index % searchMessages.length) + searchMessages.length) % searchMessages.length;
        jumpIndex = normalized;
        requestMessageJump(Number(selectedChatId), searchMessages[normalized].message.id);
    }

    let lastFocusRequest = 0;
    $: if ($searchFocusRequest !== lastFocusRequest) {
        lastFocusRequest = $searchFocusRequest;
        if (isMobile) {
            mobileSearchOpen = true;
            tick().then(() => mobileSearchInputComponent.focus());
        } else {
            searchInputComponent.focus(true);
        }
    }

    function openMobileSearch() {
        mobileSearchOpen = true;
        tick().then(() => mobileSearchInputComponent.focus());
    }

    function closeMobileSearch() {
        mobileSearchOpen = false;
        resetSearchInput();
    }

    // Event handlers
    function handleChatSelect(event: CustomEvent<{ chat: ChatPreview }>) {
        const { chat } = event.detail;
        dispatch('select', { chat });
    }

    function handleStartDm(event: CustomEvent<{ user: UserPublic }>) {
        const { user } = event.detail;
        if (user.id) {
            const ephemeralChat: ChatPreview = {
                id: -Number(user.id),
                chat_type: ChatType.DM,
                name: null,
                description: null,
                avatar_url: null,
                is_public: false,
                member_count: 2,
                last_message: null,
                last_user: null,
                other_user: user,
            };
            rememberSelectedChat(ephemeralChat);
            dispatch('select', { chat: ephemeralChat });
            resetSearchInput();
        }
    }

    function handleCreateChatClick() {
        onOpenCreateChat();
    }

    function panelLeftEdge(): number {
        if (leftPanelElement) return leftPanelElement.getBoundingClientRect().left;
        return SIDEBAR_WIDTH;
    }

    function handleResizeStart(event: PointerEvent) {
        if (isMobile) return;
        resizing = true;
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'col-resize';
    }

    function handleResizeMove(event: PointerEvent) {
        if (!resizing) return;
        leftPanelWidth.set(event.clientX - panelLeftEdge());
    }

    function handleResizeEnd(event: PointerEvent) {
        if (!resizing) return;
        resizing = false;
        const target = event.currentTarget as HTMLElement;
        if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        leftPanelWidth.commit(event.clientX - panelLeftEdge());
    }

    function handleResizeKeydown(event: KeyboardEvent) {
        const step = event.shiftKey ? 32 : 8;
        let next: number | null = null;
        if (event.key === 'ArrowLeft') next = $leftPanelWidth - step;
        else if (event.key === 'ArrowRight') next = $leftPanelWidth + step;
        else if (event.key === 'Home') next = LEFT_PANEL_MIN;
        else if (event.key === 'End') next = LEFT_PANEL_MAX;
        if (next === null) return;
        event.preventDefault();
        leftPanelWidth.commit(next);
    }

    function handleViewportResize() {
        leftPanelWidth.set($leftPanelWidth);
    }

    onMount(() => {
        window.addEventListener('resize', handleViewportResize);
        const unsubscribeJump = messageJumpTarget.subscribe((req) => {
            if (!req || !chatOnlyActive || selectedChatId == null) return;
            if (Number(req.chatId) !== Number(selectedChatId)) return;
            const idx = searchMessages.findIndex((m) => m.message.id === req.messageId);
            if (idx >= 0) jumpIndex = idx;
        });
        return () => {
            unsubscribeJump();
            window.removeEventListener('resize', handleViewportResize);
            document.body.style.userSelect = '';
            document.body.style.cursor = '';
        };
    });
</script>

<div 
    class={`left-layout ${layoutVisibleClass} ${resizing ? 'resizing' : ''}`} 
    id="left-layout"
    bind:this={leftPanelElement}
    style={rootStyle}
>
    <ConnectionBanner {isMobile} />
    <Bar flat={isMobile}>
        {#if isMobile}
            <div class="bar-layer title-layer" class:active={!mobileSearchOpen}>
                <span class="app-title">
                    Pigeon
                    {#if connDegraded}
                        <span class="conn-status">{$_($connectionLabelKey)}</span>
                    {/if}
                </span>
                <button
                    type="button"
                    class="bar-icon-btn"
                    on:click={openMobileSearch}
                    aria-label={$_('sidebar.search_placeholder')}
                >
                    <Search size={20} />
                </button>
            </div>
            <div class="bar-layer search-layer" class:active={mobileSearchOpen}>
                <div class="search-header">
                    <SearchInput
                        bind:this={mobileSearchInputComponent}
                        placeholder={$_('sidebar.search_placeholder')}
                        loading={searchView.isLoading}
                        bind:value={$searchInput}
                        showClear={false}
                        on:clear={resetSearchInput}
                    />
                </div>
                <button
                    type="button"
                    class="bar-icon-btn"
                    on:click={closeMobileSearch}
                    aria-label={$_('chat_search.close_search')}
                >
                    <X size={18} />
                </button>
            </div>
        {:else}
            <div class="search-header">
                <SearchInput
                    bind:this={searchInputComponent}
                    placeholder={$_('sidebar.search_placeholder')}
                    loading={searchView.isLoading}
                    bind:value={$searchInput}
                    on:clear={resetSearchInput}
                />
            </div>
        {/if}
    </Bar>
    {#if isMobile}
        <div class="audio-player-sticky">
            <GlobalAudioPlayer />
        </div>
    {/if}
    {#if showChatFilter}
        <div class="search-filter" role="tablist">
            <button
                type="button"
                class="search-filter-chip"
                class:active={!$searchChatOnly}
                role="tab"
                aria-selected={!$searchChatOnly}
                on:click={() => searchChatOnly.set(false)}
            >
                {$_('search_filter.all')}
            </button>
            <button
                type="button"
                class="search-filter-chip"
                class:active={$searchChatOnly}
                role="tab"
                aria-selected={$searchChatOnly}
                on:click={() => searchChatOnly.set(true)}
            >
                {$_('search_filter.current')}
            </button>
        </div>
    {/if}
    <ChatList 
        bind:selectedChatId 
        on:select={handleChatSelect}
        on:startDm={handleStartDm}
        searchView={searchView}
        activeMessageId={searchView.chatOnly ? activeJumpMessageId : null}
    />
    {#if showJumpBar}
        <SearchJumpBar
            index={jumpIndex}
            total={messagesTotal}
            itemCount={searchMessages.length}
            on:prev={() => jumpToSearchResult(jumpIndex - 1)}
            on:next={() => jumpToSearchResult(jumpIndex + 1)}
        />
    {/if}
    <button 
        class="floating-create" 
        class:hidden={!isMobile || searchView.active}
        on:click={handleCreateChatClick}
        aria-label={$_('sidebar.create_chat')}
    >
        <Plus size={22} />
    </button>
    <button
        class="floating-join"
        class:hidden={!isMobile || searchView.active}
        on:click={() => onOpenJoinByInvite()}
        title={$_('sidebar.join_by_invite')}
        aria-label={$_('sidebar.join_by_invite')}
    >
        <Link2 size={20} />
    </button>
    <!-- svelte-ignore a11y-no-noninteractive-tabindex a11y-no-noninteractive-element-interactions -->
    <div
        class="resize-handle"
        class:visible={!isMobile}
        role="separator"
        aria-orientation="vertical"
        aria-label={$_('sidebar.resize_panel')}
        aria-valuemin={LEFT_PANEL_MIN}
        aria-valuemax={LEFT_PANEL_MAX}
        aria-valuenow={$leftPanelWidth}
        tabindex="0"
        on:pointerdown={handleResizeStart}
        on:pointermove={handleResizeMove}
        on:pointerup={handleResizeEnd}
        on:pointercancel={handleResizeEnd}
        on:keydown={handleResizeKeydown}
    ></div>
</div>

<style>
    .left-layout {
        display: flex;
        flex-direction: column;
        min-height: 0;
        height: 100%;
        width: 100%;
        max-width: 100%;
        position: relative;
        overflow: hidden;
        background: var(--color-bg);
        transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), background-color var(--transition-base);
    }

    .left-layout.mobile-hidden {
        transform: translateX(-100%);
        pointer-events: none;
    }

    .left-layout.mobile-visible {
        transform: translateX(0);
    }

    .audio-player-sticky {
        position: sticky;
        top: var(--bar-height, 56px);
        z-index: 100;
        flex-shrink: 0;
    }

    .search-header {
        --search-input-height: 44px;
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
    }

    .bar-layer {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px;
        min-width: 0;
        opacity: 0;
        transform: translateX(16px);
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.18s ease;
    }

    .title-layer {
        transform: translateX(-16px);
        justify-content: space-between;
    }

    .bar-layer.active {
        opacity: 1;
        transform: translateX(0);
        pointer-events: auto;
    }

    .app-title {
        padding-left: 16px;
        flex: 1 1 auto;
        min-width: 0;
        font-size: 1.3rem;
        font-weight: 700;
        color: var(--color-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        display: flex;
        align-items: baseline;
        gap: 6px;
    }

    .conn-status {
        font-size: 0.75rem;
        font-weight: 500;
        color: var(--color-warning);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .bar-icon-btn {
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
        flex-shrink: 0;
        padding: 0;
    }

    .bar-icon-btn:hover {
        background: var(--overlay-hover);
    }

    .search-layer {
        gap: 4px;
    }

    .search-layer .search-header {
        flex: 1 1 auto;
        min-width: 0;
    }

    @media (prefers-reduced-motion: reduce) {
        .bar-layer {
            transition: none;
        }
    }

    .search-filter {
        display: flex;
        gap: 4px;
        padding: 4px 12px 8px;
        flex-shrink: 0;
    }

    .search-filter-chip {
        flex: 1;
        padding: 5px 8px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text-muted);
        font-size: 0.8rem;
        font-weight: 500;
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .search-filter-chip:hover {
        background: var(--overlay-hover);
        color: var(--color-text);
    }

    .search-filter-chip.active {
        background: var(--color-accent-soft);
        color: var(--color-accent);
    }

    .settings-button {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border: none;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            opacity var(--transition-fast), filter var(--transition-fast);
        opacity: 0.7;
    }

    .settings-button:hover {
        background: var(--surface-glass);
        filter: var(--hover-filter);
        opacity: 1;
    }

    .settings-button.active {
        background: var(--color-accent);
        color: var(--color-button-text);
    }

    .floating-create {
        position: fixed;
        bottom: 20px;
        right: 20px;
        width: 56px;
        height: 56px;
        border-radius: 50%;
        background-color: var(--color-accent);
        color: var(--color-button-text);
        border: none;
        box-shadow: 0 2px 10px var(--shadow-color);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
        transition: transform var(--transition-base), opacity var(--transition-fast),
            filter var(--transition-fast);
        transform: scale(1);
        opacity: 1;
    }

    .floating-join {
        position: fixed;
        bottom: 88px;
        right: 20px;
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background-color: var(--color-bg-elevated);
        color: var(--color-text);
        border: none;
        box-shadow: 0 2px 10px var(--shadow-color);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
        transition: transform var(--transition-base), opacity var(--transition-fast),
            filter var(--transition-fast);
        transform: scale(1);
        opacity: 1;
    }

    .floating-join.hidden {
        transform: scale(0);
        opacity: 0;
        pointer-events: none;
    }

    .floating-join:hover {
        transform: scale(1.1);
        filter: var(--hover-filter);
    }

    .floating-create.hidden {
        transform: scale(0);
        opacity: 0;
        pointer-events: none;
    }
    
    .floating-create:hover {
        transform: scale(1.1);
        filter: var(--hover-filter);
    }

    @media (max-width: 576px) {
        .left-layout {
            position: absolute;
            top: 0;
            left: 0;
            height: 100%;
            max-width: 100%;
        }

        .floating-create {
            bottom: calc(76px + env(safe-area-inset-bottom, 0px));
        }

        .floating-join {
            bottom: calc(140px + env(safe-area-inset-bottom, 0px));
        }
    }

    @media (min-width: 577px) {
        .left-layout {
            flex: 0 0 auto;
            width: var(--left-panel-width);
            max-width: var(--left-panel-width);
            margin-left: 42px;
            background-image:
                linear-gradient(var(--surface-glass), var(--surface-glass)),
                linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        }
    }

    .resize-handle {
        display: none;
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        width: 10px;
        cursor: col-resize;
        touch-action: none;
        z-index: 6;
    }

    .resize-handle.visible {
        display: block;
    }

    .resize-handle::after {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: 50%;
        width: 2px;
        transform: translateX(-50%);
        background: var(--color-accent);
        opacity: 0;
        transition: opacity 0.15s;
    }

    .resize-handle:hover::after,
    .resize-handle:focus-visible::after {
        opacity: 0.6;
    }

    .resize-handle:focus-visible {
        outline: none;
    }

    .left-layout.resizing {
        transition: none;
    }
</style>