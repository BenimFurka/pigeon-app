<script lang="ts">
    import { get } from 'svelte/store';
    import { t } from 'svelte-i18n';
    import { ArrowLeft } from 'lucide-svelte';
    import { createBot } from '$lib/api';
    import type { Bot } from '$lib/types/models';

    import { apiErrorText } from '$lib/errors';
    export let onBack: () => void = () => {};
    export let onCreated: (bot: Bot) => void = () => {};

    const USERNAME_RE = /^[a-zA-Z0-9_]{3,32}$/;

    let username = '';
    let name = '';
    let bio = '';
    let loading = false;
    let error: string | null = null;

    async function handleSubmit(e: SubmitEvent) {
        e.preventDefault();
        if (!username.trim() || !name.trim()) {
            error = get(t)('settings.developer.bots.required');
            return;
        }
        if (!USERNAME_RE.test(username.trim())) {
            error = get(t)('settings.developer.bots.invalidUsername');
            return;
        }

        loading = true;
        error = null;
        try {
            const res = await createBot({
                username: username.trim(),
                name: name.trim(),
                bio: bio.trim() || null,
            });
            if (res.data) {
                onCreated(res.data);
            } else {
                error = get(t)('settings.developer.bots.createError');
            }
        } catch (err) {
            error = apiErrorText(err, 'settings.developer.bots.createError');
        } finally {
            loading = false;
        }
    }
</script>

<div class="dev-view">
    <button type="button" class="dev-back" on:click={onBack}>
        <ArrowLeft size={18} />
        <span>{get(t)('modal.back')}</span>
    </button>
    <h3 class="settings-section-title">{get(t)('settings.developer.bots.createTitle')}</h3>

    <form class="dev-form" on:submit={handleSubmit}>
        {#if error}
            <div class="settings-error">{error}</div>
        {/if}

        <div class="dev-field">
            <label class="settings-field-label" for="bot-username">
                {get(t)('settings.developer.bots.username')}
            </label>
            <input
                id="bot-username"
                type="text"
                class="settings-input"
                placeholder={get(t)('settings.developer.bots.usernamePlaceholder')}
                bind:value={username}
            />
            <div class="settings-hint">{get(t)('settings.developer.bots.usernameHint')}</div>
        </div>

        <div class="dev-field">
            <label class="settings-field-label" for="bot-name">
                {get(t)('settings.developer.bots.name')}
            </label>
            <input
                id="bot-name"
                type="text"
                class="settings-input"
                placeholder={get(t)('settings.developer.bots.namePlaceholder')}
                bind:value={name}
            />
        </div>

        <div class="dev-field">
            <label class="settings-field-label" for="bot-bio">
                {get(t)('settings.developer.bots.bio')}
            </label>
            <textarea
                id="bot-bio"
                class="settings-textarea"
                rows="3"
                placeholder={get(t)('settings.developer.bots.bioPlaceholder')}
                bind:value={bio}
            ></textarea>
        </div>

        <div class="settings-actions">
            <button type="submit" class="btn primary" disabled={loading}>
                {loading
                    ? get(t)('settings.developer.bots.creating')
                    : get(t)('settings.developer.bots.create')}
            </button>
            <button type="button" class="btn outline" on:click={onBack}>
                {get(t)('common.cancel')}
            </button>
        </div>
    </form>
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

    .dev-form {
        display: flex;
        flex-direction: column;
        gap: 16px;
    }

    .dev-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }
</style>
