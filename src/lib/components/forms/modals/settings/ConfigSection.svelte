<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { Globe, Wifi, Settings as SettingsIcon, Server, Plus, Pencil } from 'lucide-svelte';
    import { t } from 'svelte-i18n';
    import {
        configDraft,
        updateConfigDraft,
        buildServerUrl,
        buildWebSocketUrl,
    } from '$lib/stores/configDraft';
    import {
        servers,
        switchServer,
        type ServerProfile,
    } from '$lib/stores/servers';
    import ServerDetailView from './servers/ServerDetailView.svelte';
    import AddServerView from './servers/AddServerView.svelte';

    // Event dispatcher
    const dispatch = createEventDispatcher<{ reset: void }>();

    // Servers sub-views state
    type ServersView = 'main' | 'detail' | 'add';
    let view: ServersView = 'main';
    let selectedProfile: ServerProfile | null = null;
    let switchingId: string | null = null;

    // Computed values
    $: localConfig = $configDraft;
    $: serverPreview = localConfig ? buildServerUrl(localConfig) : '';
    $: websocketPreview = localConfig ? buildWebSocketUrl(localConfig) : '';

    function updateServerField(field: string, value: unknown) {
        updateConfigDraft(`server.${field}`, value);
    }

    function openDetail(profile: ServerProfile) {
        selectedProfile = profile;
        view = 'detail';
    }

    function openAdd() {
        view = 'add';
    }

    function closeServersView() {
        view = 'main';
        selectedProfile = null;
    }

    async function handleSwitch(profile: ServerProfile) {
        if (switchingId) return;
        switchingId = profile.id;
        try {
            await switchServer(profile.id);
        } finally {
            switchingId = null;
        }
    }

    function handleRowClick(profile: ServerProfile) {
        if ($servers.activeId === profile.id) {
            openDetail(profile);
        } else {
            void handleSwitch(profile);
        }
    }
</script>

{#if view === 'detail' && selectedProfile}
    <ServerDetailView
        profile={selectedProfile}
        onBack={closeServersView}
        onDeleted={closeServersView}
    />
{:else if view === 'add'}
    <AddServerView onBack={closeServersView} />
{:else}
<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.config.sectionTitle')}</h3>

    {#if localConfig}
        <div class="settings-groups">
            <div class="servers-block">
                <div class="settings-group-header">
                    <Server size={18} />
                    <span>{$t('settings.servers.title')}</span>
                </div>

                <div class="settings-rows server-list">
                    <div class="settings-row server-add-row">
                        <div class="server-add-text">
                            <span class="settings-row-title">{$t('settings.servers.title')}</span>
                            <span class="settings-row-hint">{$t('settings.servers.addHint')}</span>
                        </div>
                        <button type="button" class="btn primary small" on:click={openAdd}>
                            <Plus size={14} />
                            <span>{$t('settings.servers.add')}</span>
                        </button>
                    </div>

                    {#each $servers.profiles as profile (profile.id)}
                        <div
                            class="settings-row server-item"
                            class:server-item-active={$servers.activeId === profile.id}
                        >
                            <button
                                type="button"
                                class="server-main"
                                on:click={() => handleRowClick(profile)}
                                disabled={switchingId !== null}
                            >
                                <span class="server-line">
                                    <span class="settings-row-title">{profile.name}</span>
                                    {#if $servers.activeId === profile.id}
                                        <span class="server-active-badge">{$t('settings.servers.active')}</span>
                                    {/if}
                                </span>
                                <span class="settings-row-hint">
                                    {profile.secure ? 'https' : 'http'}://{profile.host}:{profile.port}
                                </span>
                            </button>
                            <button
                                type="button"
                                class="btn icon server-edit"
                                title={$t('settings.servers.manage')}
                                aria-label={$t('settings.servers.manage')}
                                on:click={() => openDetail(profile)}
                            >
                                <Pencil size={16} />
                            </button>
                        </div>
                    {/each}
                </div>
            </div>

            <div class="settings-group">
                <div class="settings-group-header">
                    <Globe size={18} />
                    <span>{$t('settings.config.api')}</span>
                </div>

                <label class="settings-field-label" for="connection-api-path">{$t('settings.config.apiPath')}</label>
                <input
                    id="connection-api-path"
                    type="text"
                    class="settings-input"
                    value={localConfig.server.apiPath}
                    on:input={(e) => updateServerField('apiPath', e.currentTarget.value)}
                />

                <label class="settings-field-label" for="connection-api-ver">{$t('settings.config.apiVersion')}</label>
                <input
                    id="connection-api-ver"
                    type="text"
                    class="settings-input"
                    value={localConfig.server.apiVer}
                    on:input={(e) => updateServerField('apiVer', e.currentTarget.value)}
                />

                <div class="settings-url-preview">
                    <strong>{$t('settings.config.restPreview')}:</strong> {serverPreview}
                </div>
            </div>

            <div class="settings-group">
                <div class="settings-group-header">
                    <Wifi size={18} />
                    <span>{$t('settings.config.websocket')}</span>
                </div>

                <label class="settings-field-label" for="connection-reconnect">{$t('settings.config.wsDelay')}</label>
                <input
                    id="connection-reconnect"
                    type="number"
                    min="1000"
                    max="30000"
                    class="settings-input"
                    value={localConfig.websocket.reconnectDelay}
                    on:input={(e) => updateConfigDraft('websocket.reconnectDelay', parseInt(e.currentTarget.value) || 3000)}
                />

                <div class="settings-url-preview">
                    <strong>{$t('settings.config.wsPreview')}:</strong> {websocketPreview}
                </div>
            </div>

            <div class="settings-group">
                <div class="settings-group-header">
                    <SettingsIcon size={18} />
                    <span>{$t('settings.config.app')}</span>
                </div>

                <label class="settings-field-label" for="connection-version">{$t('settings.config.version')}</label>
                <input
                    id="connection-version"
                    type="text"
                    class="settings-input settings-readonly-input"
                    value={localConfig.app.version}
                    readonly
                />
            </div>

            <div class="settings-actions">
                <button class="btn text" on:click={() => dispatch('reset')}>
                    <span>{$t('settings.config.reset')}</span>
                </button>
            </div>
        </div>
    {:else}
        <div class="settings-hint">{$t('settings.config.configUnavailable')}</div>
    {/if}
</section>
{/if}

<style lang="scss">
    .server-list {
        background: transparent;
        border-radius: 0;
        overflow: visible;
    }

    .server-item {
        padding: 6px 8px;
        margin: 2px 4px;
    }

    .server-item.server-item-active {
        background: var(--color-accent-soft);
        border-radius: var(--radius-sm);
    }

    .server-item.server-item-active:not(:last-child) {
        border-bottom-color: transparent;
    }

    .server-edit {
        border-radius: var(--radius-sm);
        transition: background-color var(--transition-fast), color var(--transition-fast);
    }

    .server-edit:hover {
        color: var(--color-accent);
        background: var(--color-accent-soft);
    }

    .server-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 0;
        background: none;
        border: none;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
    }

    .server-main:disabled {
        cursor: default;
        opacity: 0.6;
    }

    .server-line {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
    }

    .server-active-badge {
        flex-shrink: 0;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--color-accent);
    }

    .btn.icon {
        padding: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--color-text-muted);
    }

    .server-add-row {
        gap: 10px;
        padding: 8px;
        margin: 0 4px 2px;
    }

    .server-add-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .server-add-row .btn {
        margin: 0;
        flex-shrink: 0;
    }
</style>
