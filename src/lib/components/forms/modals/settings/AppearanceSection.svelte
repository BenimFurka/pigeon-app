<script lang="ts">
    import { onMount } from 'svelte';
    import { t } from 'svelte-i18n';
    import { variant, THEME_VARIANTS, type ThemeVariant } from '$lib/stores/variant';
    import { modifiers, MODIFIER_IDS, type ModifierId } from '$lib/stores/modifiers';
    import { accent } from '$lib/stores/accent';
    import { bubbles } from '$lib/stores/bubbles';
    import { configDraft } from '$lib/stores/configDraft';
    import { hasTokenOverrides, resetTokens } from '$lib/theme';
    import ThemesSection from './ThemesSection.svelte';
    import ColorSliders from './ColorSliders.svelte';

    const variantLabels: Record<ThemeVariant, string> = {
        dark: 'settings.appearance.variantDark',
        light: 'settings.appearance.variantLight'
    };

    const modifierLabels: Record<ModifierId, string> = {
        oled: 'settings.appearance.modOled',
        dim: 'settings.appearance.modDim',
        contrast: 'settings.appearance.modContrast'
    };

    let themesOpen = false;
    let tokensPinned = false;

    $: advancedAppearance = $configDraft?.app.experimental?.advancedAppearance ?? false;
    $: pureBackground = $modifiers.oled;

    function refreshPinned() {
        tokensPinned = hasTokenOverrides();
    }

    onMount(refreshPinned);

    function handleResetTokens() {
        resetTokens();
        refreshPinned();
    }

    function handleThemesClose() {
        themesOpen = false;
        refreshPinned();
    }
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.appearance.sectionTitle')}</h3>

    <div class="settings-rows">
        <div class="settings-row accent-row">
            <div class="settings-accent-info">
                <div class="settings-row-title">{$t('settings.appearance.variantTitle')}</div>
                <div class="settings-row-hint">{$t(`${variantLabels[$variant]}Hint`)}</div>
            </div>
            <div
                class="variant-choices"
                role="radiogroup"
                aria-label={$t('settings.appearance.variantTitle')}
            >
                {#each THEME_VARIANTS as item (item)}
                    <button
                        type="button"
                        class="variant-choice"
                        class:active={$variant === item}
                        role="radio"
                        aria-checked={$variant === item}
                        on:click={() => variant.set(item)}
                    >
                        <span class="palette-preview variant-swatch" data-variant={item}>
                            <span class="variant-bubble other"></span>
                            <span class="variant-bubble own"></span>
                        </span>
                        <span class="variant-choice-label">{$t(variantLabels[item])}</span>
                    </button>
                {/each}
            </div>
        </div>
        <div class="modifiers">
            <div class="settings-group-header">{$t('settings.appearance.modifiersTitle')}</div>
            {#each MODIFIER_IDS as id (id)}
                <div class="settings-row">
                    <div>
                        <div class="settings-row-title">{$t(modifierLabels[id])}</div>
                        <div class="settings-row-hint">{$t(`${modifierLabels[id]}Hint`)}</div>
                    </div>
                    <label class="settings-switch">
                        <input
                            type="checkbox"
                            checked={$modifiers[id]}
                            on:change={(e) => modifiers.set(id, e.currentTarget.checked)}
                        />
                        <span class="settings-switch-slider"></span>
                    </label>
                </div>
            {/each}
        </div>

        {#if advancedAppearance}
        <div class="settings-row accent-row">
            <div class="settings-accent-info">
                <div class="settings-row-title">{$t('settings.appearance.accentTitle')}</div>
                <div class="settings-row-hint">{$t('settings.appearance.accentHint')}</div>
            </div>
            <div class="accent-controls">
                <ColorSliders
                    value={$accent.accent}
                    label={$t('settings.appearance.accentSliders')}
                    on:lightness={(e) => accent.setLightness(e.detail)}
                    on:chroma={(e) => accent.setChroma(e.detail)}
                    on:hue={(e) => accent.setHue(e.detail)}
                />
                <div class="accent-actions">
                    <button class="btn text" on:click={() => accent.reset()}>
                        <span>{$t('settings.appearance.accentReset')}</span>
                    </button>
                </div>
            </div>
        </div>

        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.appearance.bgLinkTitle')}</div>
                <div class="settings-row-hint">
                    {$t(pureBackground ? 'settings.appearance.bgLinkHintPure' : 'settings.appearance.bgLinkHint')}
                </div>
            </div>
            <label class="settings-switch" class:disabled={pureBackground}>
                <input
                    type="checkbox"
                    checked={$accent.linked}
                    disabled={pureBackground}
                    on:change={(e) => accent.setLinked(e.currentTarget.checked)}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>

        {#if !$accent.linked && !pureBackground}
            <div class="settings-row accent-row">
                <div class="settings-accent-info">
                    <div class="settings-row-title">{$t('settings.appearance.bgHueTitle')}</div>
                    <div class="settings-row-hint">{$t('settings.appearance.bgHueHint')}</div>
                </div>
                <ColorSliders
                    value={$accent.bg}
                    label={$t('settings.appearance.bgSliders')}
                    on:lightness={(e) => accent.setBgLightness(e.detail)}
                    on:chroma={(e) => accent.setBgChroma(e.detail)}
                    on:hue={(e) => accent.setBgHue(e.detail)}
                />
            </div>
        {/if}
        {/if}

        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.appearance.ownBubbleTitle')}</div>
                <div class="settings-row-hint">{$t('settings.appearance.ownBubbleHint')}</div>
            </div>
            <label class="settings-switch">
                <input
                    type="checkbox"
                    checked={$bubbles.own === 'accent'}
                    on:change={(e) => bubbles.setOwn(e.currentTarget.checked ? 'accent' : 'neutral')}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>

        <div class="settings-row">
            <div>
                <div class="settings-row-title">{$t('settings.appearance.otherBubbleTitle')}</div>
                <div class="settings-row-hint">{$t('settings.appearance.otherBubbleHint')}</div>
            </div>
            <label class="settings-switch">
                <input
                    type="checkbox"
                    checked={$bubbles.other === 'accent'}
                    on:change={(e) => bubbles.setOther(e.currentTarget.checked ? 'accent' : 'neutral')}
                />
                <span class="settings-switch-slider"></span>
            </label>
        </div>

        {#if advancedAppearance && tokensPinned}
            <div class="pinned-notice">
                <span class="pinned-text">{$t('settings.appearance.pinnedNotice')}</span>
                <button class="btn text" on:click={handleResetTokens}>
                    <span>{$t('settings.appearance.paletteReset')}</span>
                </button>
            </div>
        {/if}
    </div>
    {#if advancedAppearance}
        <button class="btn themes-open" on:click={() => (themesOpen = true)}>
            <span>{$t('settings.appearance.openThemes')}</span>
        </button>
        <ThemesSection open={themesOpen} on:close={handleThemesClose} />
    {/if}
</section>

<style lang="scss">
    .accent-row {
        flex-direction: column;
        align-items: stretch;
    }

    .settings-accent-info {
        flex: 1;
        min-width: 0;
    }

    .variant-choices {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
        gap: 8px;
        width: 100%;
        min-width: 0;
    }

    .variant-choice {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
        padding: 6px;
        min-width: 0;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        color: var(--color-text-muted);
        font-size: 0.78rem;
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

    .variant-swatch {
        display: block;
        position: relative;
        width: 100%;
        height: 40px;
        border-radius: 4px;
        border: 1px solid var(--overlay-border);
        background: var(--color-bg);
        overflow: hidden;
    }

    .variant-bubble {
        position: absolute;
        height: 9px;
        width: 34%;
        border-radius: 5px;
    }

    .variant-bubble.other {
        left: 9%;
        top: 8px;
        background: var(--color-bg-elevated);
    }

    .variant-bubble.own {
        right: 9%;
        top: 22px;
        background: var(--color-accent);
    }

    .variant-choice-label {
        min-width: 0;
        text-align: center;
        overflow-wrap: break-word;
        hyphens: auto;
    }

    .modifiers {
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-width: 0;
    }

    .accent-controls {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
        min-width: 0;
    }

    .accent-actions {
        display: flex;
        align-items: center;
        gap: 10px;
    }

    .settings-switch.disabled {
        opacity: 0.45;
        cursor: not-allowed;
    }

    .themes-open {
        margin: 16px 0 0;
        width: 100%;
        justify-content: center;
    }

    .pinned-notice {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        padding: 8px 12px;
        border-radius: var(--radius-sm);
        background: var(--color-warning-soft);
    }

    .pinned-text {
        flex: 1;
        min-width: 0;
        font-size: 0.85rem;
        color: var(--color-text);
    }
</style>
