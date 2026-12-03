<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { t } from 'svelte-i18n';
    import { fitToGamut, formatOklch, type Oklch } from '$lib/utils/color';

    export let value: Oklch;
    export let label: string;
    export let showHue: boolean = true;

    const dispatch = createEventDispatcher<{
        lightness: number;
        chroma: number;
        hue: number;
    }>();

    const LIGHTNESS_MIN = 0.05;
    const LIGHTNESS_MAX = 0.98;
    const CHROMA_MAX = 0.37;

    const hueGradient = (() => {
        const stops: string[] = [];
        for (let h = 0; h <= 360; h += 30) {
            const max = fitToGamut({ l: 0.7, c: CHROMA_MAX, h }).c;
            stops.push(formatOklch({ l: 0.7, c: max, h }, 3) + ' ' + ((h / 360) * 100).toFixed(1) + '%');
        }
        return `linear-gradient(to right, ${stops.join(', ')})`;
    })();

    $: accent = fitToGamut(value);
    $: accentCss = formatOklch(accent);

    $: lightnessGradient = `linear-gradient(to right, oklch(0 0 0), ${accentCss})`;

    $: chromaGradient = `linear-gradient(to right, ${formatOklch({ ...accent, c: 0 })}, ${accentCss})`;
</script>

<div class="color-sliders">
    <div class="slider-label">{label}</div>

    <div class="slider-row">
        <span class="slider-name">{$t('settings.appearance.lightness')}</span>
        <input
            class="slider"
            type="range"
            min={LIGHTNESS_MIN}
            max={LIGHTNESS_MAX}
            step="0.005"
            style={`background: ${lightnessGradient}`}
            value={value.l}
            on:input={(e) => dispatch('lightness', Number(e.currentTarget.value))}
            aria-label={$t('settings.appearance.lightness')}
        />
        <span class="slider-value">{Math.round(value.l * 100)}</span>
    </div>

    <div class="slider-row">
        <span class="slider-name">{$t('settings.appearance.chroma')}</span>
        <input
            class="slider"
            type="range"
            min="0"
            max={CHROMA_MAX}
            step="0.002"
            style={`background: ${chromaGradient}`}
            value={value.c}
            on:input={(e) => dispatch('chroma', Number(e.currentTarget.value))}
            aria-label={$t('settings.appearance.chroma')}
        />
        <span class="slider-value">{Math.round(value.c * 100)}</span>
    </div>

    {#if showHue}
        <div class="slider-row">
            <span class="slider-name">{$t('settings.appearance.hue')}</span>
            <input
                class="slider"
                type="range"
                min="0"
                max="360"
                step="1"
                style={`background: ${hueGradient}`}
                value={value.h}
                on:input={(e) => dispatch('hue', Number(e.currentTarget.value))}
                aria-label={$t('settings.appearance.hue')}
            />
            <span class="slider-value">{Math.round(value.h)}°</span>
        </div>
    {/if}

    <div class="slider-preview">
        <span class="preview-swatch" style={`background: ${accentCss}`}></span>
        <code class="preview-value">{accentCss}</code>
    </div>
</div>

<style lang="scss">
    .color-sliders {
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 100%;
        min-width: 0;
    }

    .slider-label {
        font-weight: 600;
        font-size: 0.85rem;
        color: var(--color-text);
    }

    .slider-row {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
    }

    .slider-name {
        flex: 0 0 92px;
        font-size: 0.8rem;
        color: var(--color-text-muted);
    }

    .slider {
        flex: 1;
        min-width: 0;
        height: 10px;
        border-radius: 5px;
        outline: none;
        appearance: none;
        cursor: pointer;
    }

    .slider::-webkit-slider-thumb {
        appearance: none;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--color-bg-elevated);
        border: 2px solid var(--color-accent);
        cursor: pointer;
        box-shadow: 0 1px 3px var(--shadow-color);
    }

    .slider::-moz-range-thumb {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--color-bg-elevated);
        border: 2px solid var(--color-accent);
        cursor: pointer;
        box-shadow: 0 1px 3px var(--shadow-color);
    }

    .slider:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
    }

    .slider-value {
        flex: 0 0 40px;
        text-align: right;
        font-size: 0.78rem;
        font-variant-numeric: tabular-nums;
        color: var(--color-text-muted);
    }

    .slider-preview {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
    }

    .preview-swatch {
        width: 28px;
        height: 28px;
        border-radius: var(--radius-sm);
        border: 1px solid var(--color-border);
        flex-shrink: 0;
    }

    .preview-value {
        font-size: 0.72rem;
        color: var(--color-text-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
</style>
