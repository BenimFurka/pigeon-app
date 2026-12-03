<script lang="ts">
    import { t } from 'svelte-i18n';
    import { newsEnabled } from '$lib/stores/news';
    import { configDraft, updateConfigDraft } from '$lib/stores/configDraft';

    $: notifications = $configDraft?.app.notifications ?? { enabled: true, sound: true };

    function update(field: 'enabled' | 'sound', value: boolean) {
        updateConfigDraft(`app.notifications.${field}`, value);
    }
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.notifications.sectionTitle')}</h3>

    <div class="settings-rows">
        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.notifications.enableTitle')}</div>
                <div class="settings-row-hint">{$t('settings.notifications.enableHint')}</div>
            </div>
            <label class="settings-switch">
                <input
                    type="checkbox"
                    checked={notifications.enabled}
                    on:change={(e) => update('enabled', e.currentTarget.checked)}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>

        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.notifications.soundTitle')}</div>
                <div class="settings-row-hint">{$t('settings.notifications.soundHint')}</div>
            </div>
            <label class="settings-switch">
                <input
                    type="checkbox"
                    checked={notifications.sound}
                    on:change={(e) => update('sound', e.currentTarget.checked)}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>

        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.notifications.newsTitle')}</div>
                <div class="settings-row-hint">{$t('settings.notifications.newsHint')}</div>
            </div>
            <label class="settings-switch">
                <input
                    type="checkbox"
                    checked={$newsEnabled}
                    on:change={(e) => newsEnabled.set(e.currentTarget.checked)}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>
    </div>
</section>

<style lang="scss">
</style>