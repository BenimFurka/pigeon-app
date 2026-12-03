<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { Globe, Wifi, Settings as SettingsIcon } from 'lucide-svelte';
    import { t } from 'svelte-i18n';
    import { SUPPORTED_LOCALES } from '$lib/i18n';
    import {
        configDraft,
        updateConfigDraft,
        validateHost,
        validatePort,
        clampPort,
        buildServerUrl,
        buildWebSocketUrl,
    } from '$lib/stores/configDraft';

    // Event dispatcher
    const dispatch = createEventDispatcher<{ reset: void }>();

    // Computed values
    $: localConfig = $configDraft;
    $: serverPreview = localConfig ? buildServerUrl(localConfig) : '';
    $: websocketPreview = localConfig ? buildWebSocketUrl(localConfig) : '';

    function updateServer(field: string, value: unknown) {
        updateConfigDraft(`server.${field}`, value);
    }
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.config.sectionTitle')}</h3>

    {#if localConfig}
        <div class="settings-groups">
            <div class="settings-group">
                <div class="settings-group-header">
                    <Globe size={18} />
                    <span>{$t('settings.config.api')}</span>
                </div>

                <label class="settings-checkbox">
                    <input
                        type="checkbox"
                        checked={localConfig.server.secure}
                        on:change={(e) => updateServer('secure', e.currentTarget.checked)}
                    />
                    {$t('settings.config.useHttps')}
                </label>

                <label class="settings-field-label" for="connection-host">{$t('settings.config.host')}</label>
                <input
                    id="connection-host"
                    type="text"
                    class="settings-input"
                    class:invalid={!validateHost(localConfig.server.host)}
                    value={localConfig.server.host}
                    on:input={(e) => updateServer('host', e.currentTarget.value)}
                />
                {#if !validateHost(localConfig.server.host)}
                    <div class="settings-field-error">{$t('settings.config.hostError')}</div>
                {/if}

                <label class="settings-field-label" for="connection-port">{$t('settings.config.port')}</label>
                <input
                    id="connection-port"
                    type="number"
                    min="1"
                    max="65535"
                    class="settings-input"
                    class:invalid={!validatePort(localConfig.server.port)}
                    value={localConfig.server.port}
                    on:input={(e) => updateServer('port', clampPort(e.currentTarget.value))}
                />
                {#if !validatePort(localConfig.server.port)}
                    <div class="settings-field-error">{$t('settings.config.portError')}</div>
                {/if}

                <label class="settings-field-label" for="connection-api-path">{$t('settings.config.apiPath')}</label>
                <input
                    id="connection-api-path"
                    type="text"
                    class="settings-input"
                    value={localConfig.server.apiPath}
                    on:input={(e) => updateServer('apiPath', e.currentTarget.value)}
                />

                <label class="settings-field-label" for="connection-api-ver">{$t('settings.config.apiVersion')}</label>
                <input
                    id="connection-api-ver"
                    type="text"
                    class="settings-input"
                    value={localConfig.server.apiVer}
                    on:input={(e) => updateServer('apiVer', e.currentTarget.value)}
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

                <label class="settings-field-label" for="connection-language">{$t('settings.config.defaultLanguage')}</label>
                <select
                    id="connection-language"
                    class="settings-select"
                    value={localConfig.app.defaultLanguage}
                    on:change={(e) => updateConfigDraft('app.defaultLanguage', e.currentTarget.value)}
                >
                    {#each SUPPORTED_LOCALES as option}
                        <option value={option}>{$t(`common.language.${option}`)}</option>
                    {/each}
                </select>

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

<style lang="scss">

    .settings-checkbox {
        display: flex;
        align-items: center;
        gap: 8px;
    }
</style>