<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import { t } from 'svelte-i18n';

    export let open: boolean = false;
    export let showSave: boolean = true;
    export let title: string | null = null;
    export let hint: string | null = null;
    export let discardLabel: string | null = null;
    export let keepLabel: string | null = null;

    const dispatch = createEventDispatcher<{
        save: void;
        discard: void;
        cancel: void;
    }>();
</script>

<Modal
    {open}
    title={title ?? $t('settings.servers.unsavedTitle')}
    maxWidth="420px"
    mobileFullscreen={false}
    on:close={() => dispatch('cancel')}
>
    <p class="unsaved-text">{hint ?? $t('settings.servers.unsavedHint')}</p>
    <svelte:fragment slot="footer">
        <ModalActions wrap>
            {#if showSave}
                <button type="button" class="btn primary" on:click={() => dispatch('save')}>
                    {$t('settings.servers.save')}
                </button>
            {/if}
            <button type="button" class="btn text" on:click={() => dispatch('discard')}>
                {discardLabel ?? $t('settings.servers.unsavedDiscard')}
            </button>
            <button type="button" class="btn text" on:click={() => dispatch('cancel')}>
                {keepLabel ?? $t('settings.servers.unsavedKeep')}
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
