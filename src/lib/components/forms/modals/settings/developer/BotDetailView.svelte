<script lang="ts">
    import { onMount } from 'svelte';
    import { get } from 'svelte/store';
    import { t } from 'svelte-i18n';
    import {
        ArrowLeft, ImagePlus, Key, Trash2, Copy, Check, Plus, Loader2,
        // TODO(webhooks): Webhook
        // Webhook,
    } from 'lucide-svelte';
    import {
        getBotTokens, createBotToken,
        // TODO(webhooks): Webhook
        // getBotWebhooks, createBotWebhook,
        deleteBot, uploadBotAvatar,
    } from '$lib/api';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    // TODO(webhooks): Webhook
    // import type { Bot, BotToken, BotWebhook } from '$lib/types/models';
    import type { Bot, BotToken } from '$lib/types/models';

    import { apiErrorText } from '$lib/errors';
    export let bot: Bot;
    export let onBack: () => void = () => {};
    export let onDeleted: () => void = () => {};
    export let onUpdated: (bot: Bot) => void = () => {};

    const MAX_AVATAR_SIZE = 5 * 1024 * 1024;

    let tokens: BotToken[] = [];
    // TODO(webhooks): Webhook
    // let webhooks: BotWebhook[] = [];
    let loading = true;
    let loadError: string | null = null;
    let actionError: string | null = null;

    // Tokens
    let showTokenForm = false;
    let newTokenName = '';
    let creatingToken = false;
    let newToken: string | null = null;
    let copiedToken = false;

    // TODO(webhooks): Webhook
    // let showWebhookForm = false;
    // let newWebhookUrl = '';
    // let newWebhookSecret = '';
    // let creatingWebhook = false;

    let avatarInput: HTMLInputElement | null = null;
    let uploadingAvatar = false;
    let avatarError: string | null = null;
    let deleting = false;

    $: avatarUrl = bot.avatar_url;

    onMount(async () => {
        loading = true;
        loadError = null;
        try {
            // TODO(webhooks): Webhooks
            const tokensRes = await getBotTokens(bot.id);
            tokens = tokensRes.data ?? [];
            // webhooks = webhooksRes.data ?? [];
        } catch (e) {
            loadError = apiErrorText(e);
        } finally {
            loading = false;
        }
    });

    function errorText(e: unknown): string {
        return apiErrorText(e);
    }

    async function refreshTokens() {
        const res = await getBotTokens(bot.id);
        tokens = res.data ?? [];
    }

    // TODO(webhooks): Webhook
    // async function refreshWebhooks() {
    //     const res = await getBotWebhooks(bot.id);
    //     webhooks = res.data ?? [];
    // }

    async function handleCreateToken() {
        if (!newTokenName.trim()) {
            actionError = get(t)('settings.developer.bots.tokenNameRequired');
            return;
        }
        try {
            creatingToken = true;
            actionError = null;
            const res = await createBotToken(bot.id, { name: newTokenName.trim() });
            if (res.data) {
                newToken = res.data.token;
                newTokenName = '';
                showTokenForm = false;
                await refreshTokens();
            }
        } catch (e) {
            actionError = errorText(e);
        } finally {
            creatingToken = false;
        }
    }

    // TODO(webhooks): Webhook
    // async function handleCreateWebhook() {
    //     if (!newWebhookUrl.trim()) {
    //         actionError = get(t)('settings.developer.bots.webhookUrlRequired');
    //         return;
    //     }
    //     try {
    //         creatingWebhook = true;
    //         actionError = null;
    //         const res = await createBotWebhook(bot.id, {
    //             url: newWebhookUrl.trim(),
    //             secret: newWebhookSecret.trim() || null,
    //         });
    //         if (res.data) {
    //             newWebhookUrl = '';
    //             newWebhookSecret = '';
    //             showWebhookForm = false;
    //             await refreshWebhooks();
    //         }
    //     } catch (e) {
    //         actionError = errorText(e);
    //     } finally {
    //         creatingWebhook = false;
    //     }
    // }

    function openAvatarPicker() {
        avatarInput?.click();
    }

    async function handleAvatarChange(event: Event) {
        const target = event.currentTarget as HTMLInputElement;
        const file = target.files?.[0];
        if (!file) return;

        avatarError = null;
        actionError = null;
        if (file.size > MAX_AVATAR_SIZE) {
            avatarError = get(t)('settings.developer.bots.avatarTooLarge');
            target.value = '';
            return;
        }

        try {
            uploadingAvatar = true;
            const res = await uploadBotAvatar(bot.id, file);
            if (res.data) {
                onUpdated(res.data);
            }
        } catch (e) {
            avatarError = errorText(e);
        } finally {
            uploadingAvatar = false;
            target.value = '';
        }
    }

    async function handleDelete() {
        if (!confirm(get(t)('settings.developer.bots.deleteConfirm'))) return;
        try {
            deleting = true;
            actionError = null;
            await deleteBot(bot.id);
            onDeleted();
        } catch (e) {
            actionError = errorText(e);
            deleting = false;
        }
    }

    async function copyToken() {
        if (!newToken) return;
        try {
            await navigator.clipboard.writeText(newToken);
            copiedToken = true;
            setTimeout(() => (copiedToken = false), 2000);
        } catch {}
    }

    function formatDate(iso: string | null): string {
        if (!iso) return '—';
        return new Date(iso).toLocaleDateString(undefined, {
            day: 'numeric', month: 'long', year: 'numeric',
        });
    }
</script>

<div class="dev-view">
    <button type="button" class="dev-back" on:click={onBack}>
        <ArrowLeft size={18} />
        <span>{get(t)('modal.back')}</span>
    </button>

    {#if loading}
        <div class="settings-hint">{get(t)('settings.developer.bots.loading')}</div>
    {:else if loadError}
        <div class="settings-error">{get(t)('settings.developer.bots.loadError')}: {loadError}</div>
    {:else}
        {#if actionError}
            <div class="settings-error">{actionError}</div>
        {/if}

        <div class="settings-group dev-overview">
            <div class="dev-avatar-row">
                <Avatar avatarUrl={avatarUrl} size={64} />
                <div class="dev-avatar-info">
                    <div class="settings-row-title">{bot.name}</div>
                    <div class="settings-row-hint">@{bot.username}</div>
                    <button
                        type="button"
                        class="btn outline dev-avatar-btn"
                        on:click={openAvatarPicker}
                        disabled={uploadingAvatar}
                    >
                        {#if uploadingAvatar}
                            <Loader2 size={14} class="dev-spin" />
                            <span>{get(t)('settings.developer.bots.uploading')}</span>
                        {:else}
                            <ImagePlus size={14} />
                            <span>{get(t)('settings.developer.bots.changeAvatar')}</span>
                        {/if}
                    </button>
                    <input
                        class="dev-file-input"
                        type="file"
                        accept="image/*"
                        bind:this={avatarInput}
                        on:change={handleAvatarChange}
                    />
                    {#if avatarError}
                        <div class="settings-field-error">{avatarError}</div>
                    {/if}
                </div>
            </div>
            {#if bot.bio}
                <div class="dev-bio">{bot.bio}</div>
            {/if}
            <div class="settings-hint">
                {get(t)('settings.developer.bots.createdAt')}: {formatDate(bot.created_at)}
            </div>
        </div>

        <div class="settings-group">
            <div class="settings-group-header">
                <Key size={14} />
                <span>{get(t)('settings.developer.bots.tokensTitle')}</span>
            </div>

            {#if newToken}
                <div class="dev-token-display">
                    <div class="settings-row-hint">
                        {get(t)('settings.developer.bots.tokenCreated')}
                    </div>
                    <div class="dev-token-value">
                        <code>{newToken}</code>
                        <button type="button" class="btn outline" on:click={copyToken}>
                            {#if copiedToken}
                                <Check size={14} />
                            {:else}
                                <Copy size={14} />
                            {/if}
                            <span>{copiedToken
                                ? get(t)('settings.developer.bots.copied')
                                : get(t)('settings.developer.bots.copy')}</span>
                        </button>
                    </div>
                    <button type="button" class="btn text" on:click={() => (newToken = null)}>
                        {get(t)('modal.close')}
                    </button>
                </div>
            {/if}

            {#if showTokenForm}
                <div class="dev-inline-form">
                    <input
                        type="text"
                        class="settings-input"
                        placeholder={get(t)('settings.developer.bots.tokenNamePlaceholder')}
                        bind:value={newTokenName}
                    />
                    <div class="settings-actions">
                        <button
                            type="button"
                            class="btn primary"
                            on:click={handleCreateToken}
                            disabled={creatingToken}
                        >
                            {creatingToken
                                ? get(t)('settings.developer.bots.creating')
                                : get(t)('settings.developer.bots.createToken')}
                        </button>
                        <button
                            type="button"
                            class="btn outline"
                            on:click={() => { showTokenForm = false; newTokenName = ''; }}
                        >
                            {get(t)('common.cancel')}
                        </button>
                    </div>
                </div>
            {:else}
                <button type="button" class="btn outline" on:click={() => (showTokenForm = true)}>
                    <Plus size={14} />
                    <span>{get(t)('settings.developer.bots.createToken')}</span>
                </button>
            {/if}

            {#if tokens.length === 0}
                <div class="settings-hint">{get(t)('settings.developer.bots.tokensEmpty')}</div>
            {:else}
                <div class="dev-list">
                    {#each tokens as token (token.id)}
                        <div class="dev-list-item">
                            <div class="dev-list-item-info">
                                <span class="settings-row-title">{token.name}</span>
                                <span class="settings-row-hint">
                                    {get(t)('settings.developer.bots.created')}: {formatDate(token.created_at)}
                                    {#if token.last_used_at}
                                        · {get(t)('settings.developer.bots.lastUsed')}: {formatDate(token.last_used_at)}
                                    {/if}
                                </span>
                            </div>
                            <span class="dev-badge" class:inactive={!token.is_active}>
                                {token.is_active
                                    ? get(t)('settings.developer.bots.active')
                                    : get(t)('settings.developer.bots.inactive')}
                            </span>
                        </div>
                    {/each}
                </div>
            {/if}
        </div>

        <!-- TODO(webhooks): webhook -->
        <!--
        <div class="settings-group">
            <div class="settings-group-header">
                <Webhook size={14} />
                <span>{get(t)('settings.developer.bots.webhooksTitle')}</span>
            </div>

            {#if showWebhookForm}
                <div class="dev-inline-form">
                    <input
                        type="text"
                        class="settings-input"
                        placeholder={get(t)('settings.developer.bots.webhookUrlPlaceholder')}
                        bind:value={newWebhookUrl}
                    />
                    <input
                        type="text"
                        class="settings-input"
                        placeholder={get(t)('settings.developer.bots.webhookSecretPlaceholder')}
                        bind:value={newWebhookSecret}
                    />
                    <div class="settings-hint">
                        {get(t)('settings.developer.bots.eventsHint')}
                    </div>
                    <div class="settings-actions">
                        <button
                            type="button"
                            class="btn primary"
                            on:click={handleCreateWebhook}
                            disabled={creatingWebhook}
                        >
                            {creatingWebhook
                                ? get(t)('settings.developer.bots.creating')
                                : get(t)('settings.developer.bots.createWebhook')}
                        </button>
                        <button
                            type="button"
                            class="btn outline"
                            on:click={() => { showWebhookForm = false; newWebhookUrl = ''; newWebhookSecret = ''; }}
                        >
                            {get(t)('common.cancel')}
                        </button>
                    </div>
                </div>
            {:else}
                <button type="button" class="btn outline" on:click={() => (showWebhookForm = true)}>
                    <Plus size={14} />
                    <span>{get(t)('settings.developer.bots.createWebhook')}</span>
                </button>
            {/if}

            {#if webhooks.length === 0}
                <div class="settings-hint">{get(t)('settings.developer.bots.webhooksEmpty')}</div>
            {:else}
                <div class="dev-list">
                    {#each webhooks as webhook (webhook.id)}
                        <div class="dev-list-item">
                            <div class="dev-list-item-info">
                                <span class="settings-row-title dev-url">{webhook.url}</span>
                                <span class="settings-row-hint">
                                    {webhook.events.join(', ')} · {get(t)('settings.developer.bots.created')}: {formatDate(webhook.created_at)}
                                </span>
                            </div>
                            <span class="dev-badge" class:inactive={!webhook.is_active}>
                                {webhook.is_active
                                    ? get(t)('settings.developer.bots.active')
                                    : get(t)('settings.developer.bots.inactive')}
                            </span>
                        </div>
                    {/each}
                </div>
            {/if}
        </div>
        -->

        <div class="settings-group">
            <button
                type="button"
                class="btn danger dev-delete"
                on:click={handleDelete}
                disabled={deleting}
            >
                <Trash2 size={14} />
                <span>{deleting
                    ? get(t)('settings.developer.bots.deleting')
                    : get(t)('settings.developer.bots.delete')}</span>
            </button>
        </div>
    {/if}
</div>

<style lang="scss">
    .dev-view {
        display: flex;
        flex-direction: column;
        gap: 16px;
    }

    .dev-back {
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

    .dev-back:hover {
        background: var(--overlay-hover);
    }

    .dev-overview {
        gap: 12px;
    }

    .dev-avatar-row {
        display: flex;
        align-items: flex-start;
        gap: 14px;
    }

    .dev-avatar-info {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
    }

    .dev-avatar-btn {
        align-self: flex-start;
    }

    .dev-file-input {
        display: none;
    }

    .dev-bio {
        color: var(--color-text);
        font-size: 0.95rem;
        line-height: 1.45;
        word-wrap: break-word;
    }

    :global(.dev-spin) {
        animation: dev-spin 1s linear infinite;
    }

    @keyframes dev-spin {
        to {
            transform: rotate(360deg);
        }
    }

    .dev-inline-form {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .dev-token-display {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
    }

    .dev-token-value {
        display: flex;
        align-items: center;
        gap: 10px;
    }

    .dev-token-value code {
        flex: 1;
        min-width: 0;
        padding: 8px 10px;
        border-radius: var(--radius-sm);
        background: var(--color-bg);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.85rem;
        word-break: break-all;
    }

    .dev-list {
        display: flex;
        flex-direction: column;
    }

    .dev-list-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 0;
    }

    .dev-list-item + .dev-list-item {
        border-top: 1px solid var(--color-border);
    }

    .dev-list-item-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }

    /* TODO(webhooks): webhook
    .dev-url {
        word-break: break-all;
    }
    */

    .dev-badge {
        flex-shrink: 0;
        font-size: 0.8rem;
        color: var(--color-text-muted);
    }

    .dev-badge.inactive {
        color: var(--color-danger);
    }

    .dev-delete {
        align-self: flex-start;
    }
</style>
