<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import type { News } from '$lib/types/models';
    import MediaList from '$lib/components/media/MediaList.svelte';
    import { markNewsAsRead } from '$lib/api';
    import { newsEnabled } from '$lib/stores/news';
    import { renderMarkdown } from '$lib/utils/markdown';
    import { _ } from 'svelte-i18n';

    // Props
    export let open: boolean = false;
    export let news: News;

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
    }>();

    // Computed values
    $: renderedContent = news.content ? renderMarkdown(news.content) : '';

    function handleSpoilerClick(e: MouseEvent | KeyboardEvent) {
        const target = e.target as HTMLElement;
        const spoiler = target.closest('.spoiler');
        if (spoiler) {
            e.preventDefault();
            e.stopPropagation();
            spoiler.classList.toggle('revealed');
        }
    }

    // Event handlers
    async function handleClose() {
        try {
            await markNewsAsRead(news.id);
            newsEnabled.markAsRead(news.id);
        } catch (e) {
            console.error('Failed to mark news as read:', e);
        }
        dispatch('close');
    }
</script>

<Modal
    open={open}
    title={news.title}
    showBack={false}
    maxWidth="600px"
    on:close={handleClose}
>
    <div class="modal-content">
        {#if news.media && news.media.length > 0}
            <div class="media-section">
                <MediaList media={news.media} currentUserId={null} message={null} />
            </div>
        {/if}
        <div class="news-text markdown-content" role="button" tabindex="0" on:click|stopPropagation={handleSpoilerClick} on:keydown={(e) => e.key === 'Enter' && handleSpoilerClick(e)}>
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            {@html renderedContent}
        </div>
    </div>

    <div slot="footer">
        <ModalActions align="stretch">
            <Button variant="outline" fullWidth on:click={handleClose}>
                {$_('common.close')}
            </Button>
        </ModalActions>
    </div>
</Modal>

<style lang="scss">
    @use '../../../../styles/markdown/markdown';

    .media-section {
        width: 100%;
    }
</style>
