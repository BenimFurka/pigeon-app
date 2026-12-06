<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import { t } from 'svelte-i18n';

    export let open: boolean = false;

    const dispatch = createEventDispatcher<{
        save: void;
        discard: void;
        cancel: void;
    }>();
</script>

<Modal
    {open}
    title={$t('settings.servers.unsavedTitle')}
    maxWidth="420px"
    mobileFullscreen={false}
    on:close={() => dispatch('cancel')}
>
    <p class="unsaved-text">{$t('settings.servers.unsavedHint')}</p>
    <svelte:fragment slot="footer">
        <ModalActions wrap>
            <button type="button" class="btn primary" on:click={() => dispatch('save')}>
                {$t('settings.servers.save')}
            </button>
            <button type="button" class="btn text" on:click={() => dispatch('discard')}>
                {$t('settings.servers.unsavedDiscard')}
            </button>
            <button type="button" class="btn text" on:click={() => dispatch('cancel')}>
                {$t('settings.servers.unsavedKeep')}
            </button>
        </ModalActions>
    </svelte:fragment>
</Modal>

<style lang="scss">
    .unsaved-text {
        margin: 0;
        color: var(--color-text-muted);
    }
</style>
