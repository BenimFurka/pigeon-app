<script lang="ts">
    import { t } from 'svelte-i18n';
    import { mediaViewer } from '$lib/stores/mediaViewer';
    import type { WheelAction } from '$lib/utils/mediaViewer';

    const WHEEL_OPTIONS: { id: WheelAction; labelKey: string }[] = [
        { id: 'zoom', labelKey: 'settings.media.wheelZoom' },
        { id: 'navigate', labelKey: 'settings.media.wheelNavigate' }
    ];
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.media.sectionTitle')}</h3>

    <div class="settings-rows">
        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.media.wheelTitle')}</div>
                <div class="settings-row-hint">{$t('settings.media.wheelHint')}</div>
            </div>
            <div
                class="variant-choices"
                role="radiogroup"
                aria-label={$t('settings.media.wheelTitle')}
            >
                {#each WHEEL_OPTIONS as option (option.id)}
                    <button
                        type="button"
                        class="variant-choice"
                        class:active={$mediaViewer.wheel === option.id}
                        role="radio"
                        aria-checked={$mediaViewer.wheel === option.id}
                        on:click={() => mediaViewer.setWheel(option.id)}
                    >
                        {$t(option.labelKey)}
                    </button>
                {/each}
            </div>
        </div>

        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.media.zoomTitle')}</div>
                <div class="settings-row-hint">{$t('settings.media.zoomHint')}</div>
            </div>
            <label class="settings-switch">
                <input
                    type="checkbox"
                    checked={$mediaViewer.doubleClickZoom}
                    on:change={(e) => mediaViewer.setDoubleClickZoom(e.currentTarget.checked)}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>
    </div>
</section>

<style lang="scss">
    .variant-choices {
        display: flex;
        gap: 8px;
        align-self: stretch;
        flex-shrink: 0;
        min-width: 0;
    }

    .variant-choice {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 1;
        padding: 8px 10px;
        min-width: 0;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        color: var(--color-text-muted);
        font-family: inherit;
        font-size: 0.8rem;
        line-height: 1.2;
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast),
            border-color var(--transition-fast), box-shadow var(--transition-fast);
    }

    .variant-choice:hover {
        color: var(--color-text);
        border-color: var(--overlay-border);
    }

    .variant-choice.active {
        color: var(--color-text);
        border-color: var(--color-accent);
        box-shadow: 0 0 0 2px var(--color-accent-soft);
    }

    @media (max-width: 576px) {
        .variant-choices {
            flex-direction: column;
            width: 150px;
        }
    }
</style>