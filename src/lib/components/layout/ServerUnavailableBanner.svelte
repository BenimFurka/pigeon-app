<script lang="ts">
    import { ServerOff, Settings, X } from 'lucide-svelte';
    import { t } from 'svelte-i18n';
    import { fly } from 'svelte/transition';
    import { cubicOut } from 'svelte/easing';

    export let visible: boolean = false;
    export let onOpenSettings: () => void = () => {};
    export let onDismiss: () => void = () => {};
</script>

{#if visible}
    <div
        class="server-unavailable-anchor"
        transition:fly={{ y: 16, duration: 180, easing: cubicOut }}
        role="status"
        aria-live="polite"
    >
        <div class="server-unavailable">
            <span class="icon"><ServerOff size={18} /></span>
            <div class="text">
                <span class="title">{$t('auth.server_unavailable')}</span>
                <span class="hint">{$t('auth.server_unavailable_hint')}</span>
            </div>
            <button type="button" class="btn primary small action" on:click={onOpenSettings}>
                <Settings size={14} />
                <span>{$t('auth.server_unavailable_action')}</span>
            </button>
            <button
                type="button"
                class="dismiss"
                on:click={onDismiss}
                aria-label={$t('modal.close')}
            >
                <X size={16} />
            </button>
        </div>
    </div>
{/if}

<style lang="scss">
    .server-unavailable-anchor {
        position: fixed;
        left: 20px;
        right: 20px;
        bottom: 20px;
        margin-inline: auto;
        max-width: 520px;
        z-index: 1000;
        pointer-events: none;
    }

    .server-unavailable {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: var(--radius-md);
        border: 1px solid color-mix(in srgb, var(--color-danger) 35%, transparent);
        background-image:
            linear-gradient(var(--surface-glass), var(--surface-glass)),
            linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        box-shadow: 0 4px 16px var(--shadow-color);
        backdrop-filter: blur(10px);
        color: var(--color-text);
        pointer-events: auto;
    }

    .icon {
        flex-shrink: 0;
        display: inline-flex;
        color: var(--color-danger);
    }

    .text {
        display: flex;
        flex-direction: column;
        gap: 1px;
        flex: 1;
        min-width: 0;
    }

    .title {
        font-weight: 600;
        font-size: 0.9rem;
    }

    .hint {
        font-size: 0.8rem;
        color: var(--color-text-muted);
        overflow-wrap: anywhere;
    }

    .action {
        flex-shrink: 0;
        margin: 0;
    }

    .dismiss {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 4px;
        margin: 0;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-text-muted);
        cursor: pointer;
        transition: color var(--transition-fast), background-color var(--transition-fast);
    }

    .dismiss:hover {
        color: var(--color-text);
        background: var(--overlay-hover);
    }

    @media (max-width: 640px) {
        .server-unavailable-anchor {
            bottom: 88px;
        }

        .server-unavailable {
            flex-wrap: wrap;
        }

        .text {
            flex-basis: calc(100% - 70px);
        }

        .action {
            margin-left: 28px;
        }
    }
</style>
