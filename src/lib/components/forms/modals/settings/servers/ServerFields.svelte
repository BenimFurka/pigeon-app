<script lang="ts">
    import { t } from 'svelte-i18n';
    import { validateHost, validatePort, clampPort } from '$lib/stores/configDraft';

    export let idPrefix = 'server';
    export let name = '';
    export let secure = true;
    export let host = '';
    export let port = 7443;

    export function isValid(): boolean {
        return validateHost(host) && validatePort(port);
    }
</script>

<label class="settings-field-label" for="{idPrefix}-name">{$t('settings.servers.name')}</label>
<input
    id="{idPrefix}-name"
    type="text"
    class="settings-input"
    placeholder={$t('settings.servers.namePlaceholder')}
    bind:value={name}
/>

<label class="settings-checkbox">
    <input type="checkbox" bind:checked={secure} />
    {$t('settings.servers.useHttps')}
</label>

<label class="settings-field-label" for="{idPrefix}-host">{$t('settings.servers.host')}</label>
<input
    id="{idPrefix}-host"
    type="text"
    class="settings-input"
    class:invalid={!validateHost(host)}
    bind:value={host}
/>
{#if host && !validateHost(host)}
    <div class="settings-field-error">{$t('settings.servers.hostError')}</div>
{/if}

<label class="settings-field-label" for="{idPrefix}-port">{$t('settings.servers.port')}</label>
<input
    id="{idPrefix}-port"
    type="number"
    min="1"
    max="65535"
    class="settings-input"
    class:invalid={!validatePort(port)}
    value={port}
    on:input={(e) => (port = clampPort(e.currentTarget.value))}
/>
{#if !validatePort(port)}
    <div class="settings-field-error">{$t('settings.servers.portError')}</div>
{/if}
