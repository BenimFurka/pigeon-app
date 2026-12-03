<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { X, FileText, Image, Video, Music } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import type { PendingAttachment } from '$lib/types/models';
    import { formatFileSize } from '$lib/utils/media';

    export let attachments: PendingAttachment[] = [];

    const dispatch = createEventDispatcher<{
        remove: { id: string };
    }>();

    function getIcon(attachment: PendingAttachment) {
        switch (attachment.localMedia.type) {
            case 'Photo':
            case 'Gif':
                return Image;
            case 'Video':
                return Video;
            case 'Audio':
            case 'Voice':
                return Music;
            default:
                return FileText;
        }
    }
</script>

{#if attachments.length > 0}
    <div class="pending-attachments" role="list" aria-label={$_('pending_attachments.title')}>
        {#each attachments as attachment (attachment.id)}
            {@const Icon = getIcon(attachment)}
            <div class="pending-chip" role="listitem">
                <div class="chip-preview">
                    {#if attachment.previewUrl}
                        <img src={attachment.previewUrl} alt={attachment.file.name} />
                    {:else}
                        <Icon size={18} />
                    {/if}
                </div>
                <div class="chip-info">
                    <span class="chip-name" title={attachment.file.name}>{attachment.file.name}</span>
                    <span class="chip-size">{formatFileSize(attachment.file.size)}</span>
                </div>
                <button
                    type="button"
                    class="chip-remove"
                    on:click={() => dispatch('remove', { id: attachment.id })}
                    aria-label={$_('common.remove')}
                    title={$_('common.remove')}
                >
                    <X size={14} />
                </button>
            </div>
        {/each}
    </div>
{/if}

<style>
    .pending-attachments {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 12px 0 12px;
    }

    .pending-chip {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        max-width: 220px;
    }

    .chip-preview {
        width: 32px;
        height: 32px;
        border-radius: 4px;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--overlay-subtle);
        flex-shrink: 0;
        color: var(--color-text);
    }

    .chip-preview img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .chip-info {
        display: flex;
        flex-direction: column;
        min-width: 0;
    }

    .chip-name {
        font-size: 0.8rem;
        font-weight: 500;
        color: var(--color-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .chip-size {
        font-size: 0.7rem;
        color: var(--color-text-muted);
    }

    .chip-remove {
        border: none;
        background: var(--scrim);
        color: var(--on-media-text);
        border-radius: 50%;
        width: 20px;
        height: 20px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.2s;
    }

    .chip-remove:hover {
        background: var(--scrim-strong);
    }

    @media (max-width: 576px) {
        .pending-attachments {
            padding: 6px 8px 0 8px;
        }

        .pending-chip {
            max-width: 180px;
        }
    }
</style>
