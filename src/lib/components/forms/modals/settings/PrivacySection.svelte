<script lang="ts">
    import { onMount } from 'svelte';
    import { t } from 'svelte-i18n';
    import { writable } from 'svelte/store';
    import { ArrowLeft, ChevronRight } from 'lucide-svelte';
    import {
        getPrivacySettings,
        setPrivacyRule,
        setPrivacyException,
        setBlockSettings,
        getBlockedUsers,
        unblockUser,
    } from '$lib/api';
    import { createDebouncedSearchTerm } from '$lib/stores/searchQuery';
    import { useSearch } from '$lib/queries/search';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import type {
        BlockedUserEntry,
        PrivacyAction,
        PrivacyDecision,
        PrivacyMode,
        PrivacySettings,
        UserPublic,
    } from '$lib/types/models';
    import { apiErrorText } from '$lib/errors';

    const ACTIONS: { id: PrivacyAction; titleKey: string; hintKey: string }[] = [
        { id: 'avatar', titleKey: 'settings.privacy.actions.avatar.title', hintKey: 'settings.privacy.actions.avatar.hint' },
        { id: 'bio', titleKey: 'settings.privacy.actions.bio.title', hintKey: 'settings.privacy.actions.bio.hint' },
        { id: 'last_seen', titleKey: 'settings.privacy.actions.last_seen.title', hintKey: 'settings.privacy.actions.last_seen.hint' },
        { id: 'send_message', titleKey: 'settings.privacy.actions.send_message.title', hintKey: 'settings.privacy.actions.send_message.hint' },
        { id: 'add_to_group', titleKey: 'settings.privacy.actions.add_to_group.title', hintKey: 'settings.privacy.actions.add_to_group.hint' },
    ];

    const MODES: PrivacyMode[] = ['everyone', 'nobody'];

    const BLOCK_FIELDS: { id: 'avatar' | 'bio' | 'last_seen'; labelKey: string }[] = [
        { id: 'avatar', labelKey: 'settings.privacy.blockedSettings.avatar' },
        { id: 'bio', labelKey: 'settings.privacy.blockedSettings.bio' },
        { id: 'last_seen', labelKey: 'settings.privacy.blockedSettings.last_seen' },
    ];

    // State
    let settings: PrivacySettings | null = null;
    let blocked: BlockedUserEntry[] = [];
    let loading = true;
    let loadError: string | null = null;
    let actionError: string | null = null;
    let activeAction: PrivacyAction | null = null;
    let ruleModes: Record<string, PrivacyMode> = {};
    let blockDraft: Record<'avatar' | 'bio' | 'last_seen', boolean> = {
        avatar: false,
        bio: false,
        last_seen: false,
    };
    let excDecision: PrivacyDecision = 'allow';
    let excUser: UserPublic | null = null;
    const excSearch = writable('');
    const excSearchDebounced = createDebouncedSearchTerm(excSearch);
    const excSearchQuery = useSearch(excSearchDebounced, { scope: 'users', limit: 6 });

    // Computed values
    $: activeActionMeta = ACTIONS.find((a) => a.id === activeAction) ?? null;
    $: activeExceptions =
        settings && activeAction ? settings.exceptions[activeAction] ?? [] : [];
    $: activeMode = activeAction ? ruleModes[activeAction] ?? 'everyone' : 'everyone';

    $: if (settings) {
        const modes: Record<string, PrivacyMode> = {};
        for (const a of ACTIONS) {
            modes[a.id] = (settings.rules[a.id] as PrivacyMode | undefined) ?? 'everyone';
        }
        ruleModes = modes;

        const bs = settings.block_settings;
        blockDraft = {
            avatar: bs.avatar ?? false,
            bio: bs.bio ?? false,
            last_seen: bs.last_seen ?? false,
        };
    }

    // Lifecycle
    onMount(refresh);

    // Event handlers
    async function refresh() {
        loading = true;
        loadError = null;
        try {
            const [privacyRes, blocksRes] = await Promise.all([
                getPrivacySettings(),
                getBlockedUsers(),
            ]);
            settings = privacyRes.data ?? null;
            blocked = blocksRes.data ?? [];
        } catch (e) {
            loadError = apiErrorText(e);
        } finally {
            loading = false;
        }
    }

    function errorText(e: unknown): string {
        return apiErrorText(e);
    }

    function selectMode(mode: PrivacyMode) {
        if (activeAction) {
            void changeRule(activeAction, mode);
        }
    }

    async function changeRule(action: PrivacyAction, mode: PrivacyMode) {
        ruleModes[action] = mode;
        actionError = null;
        try {
            const res = await setPrivacyRule(action, mode);
            if (res.data) settings = res.data;
        } catch (e) {
            actionError = errorText(e);
            if (settings) {
                ruleModes[action] = (settings.rules[action] as PrivacyMode | undefined) ?? 'everyone';
            }
        }
    }

    async function changeBlockSetting(field: 'avatar' | 'bio' | 'last_seen', ev: Event) {
        const value = (ev.currentTarget as HTMLInputElement).checked;
        blockDraft[field] = value;
        actionError = null;
        try {
            const res = await setBlockSettings({ [field]: value });
            if (res.data) settings = res.data;
        } catch (e) {
            actionError = errorText(e);
            if (settings) {
                const bs = settings.block_settings;
                blockDraft[field] = bs[field] ?? false;
            }
        }
    }

    function pickExceptionUser(user: UserPublic) {
        excUser = user;
        excSearch.set('');
    }

    async function addException() {
        if (!excUser || !settings || !activeAction) return;
        actionError = null;
        try {
            const res = await setPrivacyException(activeAction, excUser.id, excDecision);
            if (res.data) settings = res.data;
            excUser = null;
        } catch (e) {
            actionError = errorText(e);
        }
    }

    async function removeException(userId: number) {
        if (!activeAction) return;
        actionError = null;
        try {
            const res = await setPrivacyException(activeAction, userId, null);
            if (res.data) settings = res.data;
        } catch (e) {
            actionError = errorText(e);
        }
    }

    async function unblock(userId: number) {
        actionError = null;
        try {
            await unblockUser(userId);
            blocked = blocked.filter((b) => b.user.id !== userId);
        } catch (e) {
            actionError = errorText(e);
        }
    }
</script>

<section class="settings-section">
    {#if activeAction && activeActionMeta}
        <button type="button" class="privacy-back" on:click={() => (activeAction = null)}>
            <ArrowLeft size={18} />
            <span>{$t('modal.back')}</span>
        </button>
        <div class="privacy-detail-head">
            <div class="settings-row-title privacy-detail-title">{$t(activeActionMeta.titleKey)}</div>
            <div class="settings-row-hint">{$t(activeActionMeta.hintKey)}</div>
        </div>

        {#if actionError}
            <div class="settings-error">{actionError}</div>
        {/if}

        <div class="settings-rows" role="radiogroup" aria-label={$t(activeActionMeta.titleKey)}>
            {#each MODES as mode (mode)}
                <label class="settings-row privacy-mode-row">
                    <input
                        type="radio"
                        name="privacy-mode-{activeAction}"
                        checked={activeMode === mode}
                        on:change={() => selectMode(mode)}
                    />
                    <span>{$t(mode === 'everyone' ? 'settings.privacy.modeEveryone' : 'settings.privacy.modeNobody')}</span>
                </label>
            {/each}
        </div>

        <div class="settings-group">
            <div class="settings-group-header">{$t('settings.privacy.exceptions.title')}</div>

            <div class="privacy-exc-form">
                <select
                    class="settings-select"
                    bind:value={excDecision}
                    aria-label={$t('settings.privacy.exceptions.title')}
                >
                    <option value="allow">{$t('settings.privacy.exceptions.decisionAllow')}</option>
                    <option value="deny">{$t('settings.privacy.exceptions.decisionDeny')}</option>
                </select>
                <div class="privacy-exc-user">
                    {#if excUser}
                        <span class="privacy-exc-chip">
                            {excUser.name || excUser.username}
                            <button type="button" on:click={() => (excUser = null)} aria-label={$t('common.remove')}>×</button>
                        </span>
                    {:else}
                        <input
                            type="text"
                            class="settings-input"
                            placeholder={$t('settings.privacy.exceptions.searchPlaceholder')}
                            bind:value={$excSearch}
                        />
                        {#if $excSearchQuery.isFetching}
                            <div class="settings-hint">{$t('common.searching')}...</div>
                        {:else if $excSearchQuery.data?.users.length}
                            <div class="privacy-exc-results">
                                {#each $excSearchQuery.data.users as user (user.id)}
                                    <button type="button" class="privacy-exc-result" on:click={() => pickExceptionUser(user)}>
                                        <span class="name">{user.name || user.username}</span>
                                        <span class="username">@{user.username}</span>
                                    </button>
                                {/each}
                            </div>
                        {:else if $excSearchDebounced.trim().length >= 2}
                            <div class="settings-hint">{$t('common.not_found')}</div>
                        {/if}
                    {/if}
                </div>
                <button
                    type="button"
                    class="btn primary"
                    disabled={!excUser}
                    on:click={addException}
                >
                    {$t('settings.privacy.exceptions.add')}
                </button>
            </div>

            {#if activeExceptions.length === 0}
                <div class="settings-hint">{$t('settings.privacy.exceptions.empty')}</div>
            {:else}
                <div class="privacy-exc-list">
                    {#each activeExceptions as ex (ex.user.id)}
                        <div class="privacy-exc-item">
                            <Avatar avatarUrl={ex.user.avatar_url} size={28} />
                            <div class="privacy-exc-item-info">
                                <span class="privacy-exc-item-name">{ex.user.name || ex.user.username}</span>
                                <span class="privacy-exc-item-meta">
                                    {ex.decision === 'allow'
                                        ? $t('settings.privacy.exceptions.decisionAllow')
                                        : $t('settings.privacy.exceptions.decisionDeny')}
                                </span>
                            </div>
                            <button
                                type="button"
                                class="btn text"
                                on:click={() => removeException(ex.user.id)}
                                aria-label={$t('settings.privacy.exceptions.remove')}
                            >
                                {$t('settings.privacy.exceptions.remove')}
                            </button>
                        </div>
                    {/each}
                </div>
            {/if}
        </div>
    {:else}
        <h3 class="settings-section-title">{$t('settings.privacy.sectionTitle')}</h3>

        {#if loading}
            <div class="settings-hint">{$t('settings.privacy.loading')}</div>
        {:else if loadError}
            <div class="settings-error">{$t('settings.privacy.loadError')}: {loadError}</div>
        {:else if settings}
            {#if actionError}
                <div class="settings-error">{actionError}</div>
            {/if}

            <div class="settings-rows">
                {#each ACTIONS as action (action.id)}
                    <button
                        type="button"
                        class="settings-row privacy-action"
                        on:click={() => (activeAction = action.id)}
                    >
                        <span class="privacy-action-text">
                            <span class="settings-row-title">{$t(action.titleKey)}</span>
                            <span class="settings-row-hint">{$t(action.hintKey)}</span>
                        </span>
                        <span class="privacy-action-value">
                            <span>{$t((ruleModes[action.id] ?? 'everyone') === 'everyone' ? 'settings.privacy.modeEveryone' : 'settings.privacy.modeNobody')}</span>
                            <ChevronRight size={16} />
                        </span>
                    </button>
                {/each}
            </div>

            <div class="settings-group">
                <div class="settings-group-header">{$t('settings.privacy.blockedSettings.title')}</div>
                <div class="settings-hint privacy-group-hint">{$t('settings.privacy.blockedSettings.hint')}</div>
                <div class="settings-rows">
                    {#each BLOCK_FIELDS as field (field.id)}
                        <div class="settings-row">
                            <div class="settings-row-title">{$t(field.labelKey)}</div>
                            <label class="settings-switch">
                                <input
                                    type="checkbox"
                                    checked={blockDraft[field.id]}
                                    on:change={(e) => changeBlockSetting(field.id, e)}
                                />
                                <span class="settings-switch-slider"></span>
                            </label>
                        </div>
                    {/each}
                </div>
            </div>

            <div class="settings-group">
                <div class="settings-group-header">{$t('settings.privacy.blockedTitle')}</div>
                {#if blocked.length === 0}
                    <div class="settings-hint">{$t('settings.privacy.blockedEmpty')}</div>
                {:else}
                    <div class="privacy-exc-list">
                        {#each blocked as entry (entry.user.id)}
                            <div class="privacy-exc-item">
                                <Avatar avatarUrl={entry.user.avatar_url} size={28} />
                                <div class="privacy-exc-item-info">
                                    <span class="privacy-exc-item-name">{entry.user.name || entry.user.username}</span>
                                    <span class="privacy-exc-item-meta">@{entry.user.username}</span>
                                </div>
                                <button
                                    type="button"
                                    class="btn outline"
                                    on:click={() => unblock(entry.user.id)}
                                >
                                    {$t('settings.privacy.unblock')}
                                </button>
                            </div>
                        {/each}
                    </div>
                {/if}
            </div>
        {/if}
    {/if}
</section>

<style lang="scss">
    .privacy-back {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        align-self: flex-start;
        padding: 6px 10px;
        margin: -6px 0 0 -10px;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-accent);
        font: inherit;
        font-size: 0.95rem;
        cursor: pointer;
        transition: background-color var(--transition-fast);
    }

    .privacy-back:hover {
        background: var(--overlay-hover);
    }

    .privacy-detail-head {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .privacy-detail-title {
        font-size: 1.15rem;
    }

    .privacy-action {
        width: 100%;
        border: none;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
        transition: background-color var(--transition-fast);
    }

    .privacy-action:hover {
        background: var(--overlay-hover);
    }

    .privacy-action-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .privacy-action-value {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        color: var(--color-text-muted);
        font-size: 0.9rem;
    }

    .privacy-mode-row {
        cursor: pointer;
        justify-content: flex-start;
        gap: 10px;
    }

    .privacy-mode-row input[type='radio'] {
        accent-color: var(--color-accent);
        width: 16px;
        height: 16px;
        flex-shrink: 0;
        margin: 0;
    }

    .privacy-group-hint {
        margin-top: -4px;
    }

    .privacy-exc-form {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: flex-start;
    }

    .privacy-exc-form .settings-select {
        width: auto;
        flex-shrink: 0;
    }

    .privacy-exc-user {
        flex: 1;
        min-width: 160px;
        position: relative;
    }

    .privacy-exc-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 10px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
        font-size: 0.9rem;

        button {
            background: none;
            border: none;
            color: var(--color-text-muted);
            cursor: pointer;
            font-size: 1rem;
            line-height: 1;
            padding: 0 2px;

            &:hover {
                color: var(--color-danger);
            }
        }
    }

    .privacy-exc-results {
        position: absolute;
        z-index: 10;
        top: 100%;
        left: 0;
        right: 0;
        margin-top: 4px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 6px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
        box-shadow: 0 4px 16px var(--shadow-color);
    }

    .privacy-exc-result {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-text);
        cursor: pointer;
        text-align: left;
        font-size: 0.9rem;

        &:hover {
            background: var(--color-accent);
            color: var(--color-button-text);
        }

        .username {
            opacity: 0.7;
            font-size: 0.9em;
        }
    }

    .privacy-exc-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .privacy-exc-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
    }

    .privacy-exc-item-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
    }

    .privacy-exc-item-name {
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .privacy-exc-item-meta {
        color: var(--color-text-muted);
        font-size: 0.85rem;
    }
</style>
