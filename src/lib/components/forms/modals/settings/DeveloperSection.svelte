<script lang="ts">
    import { get } from 'svelte/store';
    import { t } from 'svelte-i18n';
    import { ArrowLeft, Bot as BotIcon, ChevronRight, Plus } from 'lucide-svelte';
    import { configDraft, updateConfigDraft } from '$lib/stores/configDraft';
    import { loggedIn } from '$lib/stores/auth';
    import { getMyBots } from '$lib/api';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import CreateBotView from './developer/CreateBotView.svelte';
    import BotDetailView from './developer/BotDetailView.svelte';
    import type { Bot } from '$lib/types/models';

    import { apiErrorText } from '$lib/errors';
    type BotsView = 'list' | 'create' | 'detail';

    $: experimental = $configDraft?.app.experimental ?? { enableFullEditor: true, advancedAppearance: false };

    let botsView: BotsView | null = null;
    let bots: Bot[] = [];
    let botsLoading = false;
    let botsError: string | null = null;
    let botsLoaded = false;
    let selectedBot: Bot | null = null;

    function update(field: 'enableFullEditor' | 'advancedAppearance', value: boolean) {
        updateConfigDraft(`app.experimental.${field}`, value);
    }

    async function loadBots(force = false) {
        if (botsLoading || (botsLoaded && !force)) return;
        botsLoading = true;
        botsError = null;
        try {
            const res = await getMyBots();
            bots = res.data ?? [];
            botsLoaded = true;
        } catch (e) {
            botsError = apiErrorText(e);
        } finally {
            botsLoading = false;
        }
    }

    function openBots() {
        botsView = 'list';
        void loadBots();
    }

    function openCreate() {
        botsView = 'create';
    }

    function selectBot(bot: Bot) {
        selectedBot = bot;
        botsView = 'detail';
    }

    function backToMain() {
        botsView = null;
    }

    function handleBotCreated(bot: Bot) {
        selectedBot = bot;
        botsView = 'detail';
        botsLoaded = false;
        void loadBots(true);
    }

    function handleBotDeleted() {
        botsView = 'list';
        selectedBot = null;
        botsLoaded = false;
        void loadBots(true);
    }

    function handleBotUpdated(bot: Bot) {
        selectedBot = bot;
        bots = bots.map((b) => (b.id === bot.id ? bot : b));
    }
</script>

<section class="settings-section">
    {#if botsView === 'detail' && selectedBot}
        <BotDetailView
            bot={selectedBot}
            onBack={() => (botsView = 'list')}
            onDeleted={handleBotDeleted}
            onUpdated={handleBotUpdated}
        />
    {:else if botsView === 'create'}
        <CreateBotView onBack={() => (botsView = 'list')} onCreated={handleBotCreated} />
    {:else if botsView === 'list'}
        <button type="button" class="dev-back" on:click={backToMain}>
            <ArrowLeft size={18} />
            <span>{get(t)('modal.back')}</span>
        </button>
        <h3 class="settings-section-title">{get(t)('settings.developer.bots.title')}</h3>

        <div class="settings-rows">
            <div class="settings-row dev-create-row">
                <div class="dev-create-text">
                    <span class="settings-row-title">{get(t)('settings.developer.bots.rowTitle')}</span>
                    <span class="settings-row-hint">{get(t)('settings.developer.bots.rowHint')}</span>
                </div>
                <button type="button" class="btn primary small" on:click={openCreate}>
                    <Plus size={14} />
                    <span>{get(t)('settings.developer.bots.create')}</span>
                </button>
            </div>
        </div>

        {#if botsLoading && !botsLoaded}
            <div class="settings-hint">{get(t)('settings.developer.bots.loading')}</div>
        {:else if botsError}
            <div class="settings-error">
                {get(t)('settings.developer.bots.loadError')}: {botsError}
            </div>
        {:else if bots.length === 0}
            <div class="settings-group dev-empty">
                <BotIcon size={40} />
                <div class="settings-row-title">{get(t)('settings.developer.bots.emptyTitle')}</div>
                <div class="settings-row-hint">{get(t)('settings.developer.bots.emptyHint')}</div>
            </div>
        {:else}
            <div class="settings-rows">
                {#each bots as bot (bot.id)}
                    <button type="button" class="settings-row dev-bot-row" on:click={() => selectBot(bot)}>
                        <Avatar avatarUrl={bot.avatar_url} size={36} />
                        <span class="dev-bot-info">
                            <span class="settings-row-title">{bot.name}</span>
                            <span class="settings-row-hint">@{bot.username}</span>
                        </span>
                        <ChevronRight size={16} class="dev-bot-chevron" />
                    </button>
                {/each}
            </div>
        {/if}
    {:else}
        <h3 class="settings-section-title">{get(t)('settings.developer.sectionTitle')}</h3>

        <div class="settings-rows">
            <div class="settings-row">
                <div>
                    <div class="settings-row-title">{get(t)('settings.developer.fullEditorTitle')}</div>
                    <div class="settings-row-hint">{get(t)('settings.developer.fullEditorHint')}</div>
                </div>
                <label class="settings-switch">
                    <input
                        type="checkbox"
                        checked={experimental.enableFullEditor}
                        on:change={(e) => update('enableFullEditor', e.currentTarget.checked)}
                    />
                    <span class="settings-switch-slider"></span>
                </label>
            </div>

            <div class="settings-row">
                <div>
                    <div class="settings-row-title">{get(t)('settings.developer.advancedAppearanceTitle')}</div>
                    <div class="settings-row-hint">{get(t)('settings.developer.advancedAppearanceHint')}</div>
                </div>
                <label class="settings-switch">
                    <input
                        type="checkbox"
                        checked={experimental.advancedAppearance}
                        on:change={(e) => update('advancedAppearance', e.currentTarget.checked)}
                    />
                    <span class="settings-switch-slider"></span>
                </label>
            </div>
        </div>

        {#if $loggedIn}
            <div class="settings-rows">
                <button type="button" class="settings-row dev-bot-entry" on:click={openBots}>
                    <BotIcon size={18} />
                    <span class="dev-bot-info">
                        <span class="settings-row-title">{get(t)('settings.developer.bots.rowTitle')}</span>
                        <span class="settings-row-hint">{get(t)('settings.developer.bots.rowHint')}</span>
                    </span>
                    <ChevronRight size={16} class="dev-bot-chevron" />
                </button>
            </div>
        {/if}
    {/if}
</section>

<style lang="scss">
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

    .dev-bot-row,
    .dev-bot-entry {
        width: 100%;
        border: none;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
        transition: background-color var(--transition-fast);
    }

    .dev-bot-row:hover,
    .dev-bot-entry:hover {
        background: var(--overlay-hover);
    }

    .dev-bot-row.dev-bot-row > :global(.avatar-container) {
        flex: 0 0 auto;
    }

    .dev-bot-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    :global(.dev-bot-chevron) {
        flex-shrink: 0;
        color: var(--color-text-muted);
    }

    .dev-empty {
        align-items: center;
        text-align: center;
        gap: 8px;
        color: var(--color-text-muted);
    }

    .dev-create-row {
        gap: 10px;
    }

    .dev-create-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .dev-create-row .btn {
        margin: 0;
        flex-shrink: 0;
    }
</style>
