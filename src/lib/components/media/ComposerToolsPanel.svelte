<script lang="ts">
    import { createEventDispatcher, type ComponentType } from 'svelte';
    import { Smile, ImagePlay } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import EmojiPicker from './EmojiPicker.svelte';
    import GifPicker from './GifPicker.svelte';
    import type { GifItem, UploadedMedia } from '$lib/types/models';

    type ComposerToolsTab = 'emoji' | 'gif';

    export let activeTab: ComposerToolsTab = 'emoji';
    export let canSendGifs: boolean = true;
    export let gifEnabled: boolean = true;
    export let mode: 'upload' | 'attach' = 'upload';

    const dispatch = createEventDispatcher<{
        emojiSelect: { emoji: string };
        gifSelected: { gif: GifItem; media: UploadedMedia | null };
    }>();

    type TabDef = { id: ComposerToolsTab; labelKey: string; icon: ComponentType };

    const EMOJI_TAB: TabDef = { id: 'emoji', labelKey: 'emoji_picker.title', icon: Smile };
    const GIF_TAB: TabDef = { id: 'gif', labelKey: 'gif_picker.title', icon: ImagePlay };

    $: tabs = canSendGifs && gifEnabled ? [EMOJI_TAB, GIF_TAB] : [EMOJI_TAB];
    $: if (activeTab === 'gif' && !(canSendGifs && gifEnabled)) {
        activeTab = 'emoji';
    }
</script>

<div class="composer-tools-panel" role="dialog" aria-label={$_('emoji_picker.title')}>
    <div class="tools-tabs" role="tablist" aria-label={$_('emoji_picker.title')}>
        {#each tabs as tab (tab.id)}
            <button
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                class="tab"
                class:active={activeTab === tab.id}
                on:click={() => (activeTab = tab.id)}
            >
                <svelte:component this={tab.icon} size={16} />
                <span>{$_(tab.labelKey)}</span>
            </button>
        {/each}
    </div>
    <div class="tools-body">
        {#if activeTab === 'emoji'}
            <EmojiPicker
                open={true}
                inline={true}
                on:select={(e) => dispatch('emojiSelect', e.detail)}
            />
        {:else}
            <GifPicker
                open={true}
                inline={true}
                {mode}
                on:selected={(e) => dispatch('gifSelected', e.detail)}
            />
        {/if}
    </div>
</div>

<style>
    .composer-tools-panel {
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
        height: min(45vh, 340px);
        min-height: 0;
        display: flex;
        flex-direction: column;
        background: var(--color-bg-elevated);
        border-top: 1px solid var(--color-border);
        border-radius: 16px 16px 0 0;
        animation: panel-in 0.18s ease-out;
        flex: 0 1 auto;
        overflow: hidden;
    }

    @media (max-height: 620px) {
        .composer-tools-panel {
            height: 38vh;
        }
    }

    @keyframes panel-in {
        from {
            transform: translateY(12px);
            opacity: 0.6;
        }
        to {
            transform: translateY(0);
            opacity: 1;
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .composer-tools-panel {
            animation: none;
        }
    }

    .tools-tabs {
        display: flex;
        gap: 6px;
        padding: 8px 12px 10px;
        flex-shrink: 0;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .tools-tabs::-webkit-scrollbar {
        display: none;
    }

    .tab {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 12px;
        border: none;
        border-radius: 20px;
        background: var(--overlay-subtle);
        color: var(--color-text-muted);
        font-size: 13px;
        cursor: pointer;
        transition: background-color 0.15s, color 0.15s;
        white-space: nowrap;
    }

    .tab.active {
        background: var(--color-accent);
        color: var(--color-button-text);
    }

    .tools-body {
        flex: 1;
        min-height: 0;
        overflow: hidden;
        display: flex;
        flex-direction: column;
    }

    .tools-body > :global(*) {
        flex: 1;
        min-height: 0;
    }
</style>
