<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { _ } from 'svelte-i18n';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import Button from '$lib/components/shared/Button.svelte';

    export let open: boolean = false;

    const dispatch = createEventDispatcher<{
        close: void;
    }>();

    function handleClose() {
        dispatch('close');
    }
</script>

<Modal
    {open}
    title={$_('chat_unavailable.title')}
    showBack={false}
    maxWidth="400px"
    mobileFullscreen={false}
    on:close={handleClose}
>
    <p class="hint">{$_('chat_unavailable.hint')}</p>

    <svelte:fragment slot="footer">
        <Button variant="primary" fullWidth on:click={handleClose}>
            {$_('chat_unavailable.back')}
        </Button>
    </svelte:fragment>
</Modal>

<style>
    .hint {
        margin: 0;
        color: var(--color-text-muted);
        font-size: 13px;
        line-height: 1.5;
    }
</style>
