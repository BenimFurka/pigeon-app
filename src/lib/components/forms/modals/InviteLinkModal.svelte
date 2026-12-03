<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { _ } from 'svelte-i18n';
    import { Check, Link2 } from 'lucide-svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import { useCreateInvite } from '$lib/queries/chats';
    import { getServerUrl } from '$lib/config';
    import { buildInviteLink } from '$lib/utils/invites';
    import { apiErrorText } from '$lib/errors';
    
    // Props
    export let open: boolean = false;
    export let chatId: number;
    export let chatName: string = '';

    // Event dispatcher
    const dispatch = createEventDispatcher<{ close: void; back: void }>();

    const createInviteMutation = useCreateInvite();

    // State
    let link = '';
    let error = '';
    let copied = false;
    let copiedTimer: ReturnType<typeof setTimeout> | null = null;

    $: webBaseUrl = `${getServerUrl()}/web`;

    $: if (!open) {
        link = '';
        error = '';
        copied = false;
    }

    // Event handlers
    function handleCreate() {
        error = '';
        $createInviteMutation.mutate(chatId, {
            onSuccess: (invite) => {
                link = buildInviteLink(invite.code, webBaseUrl);
            },
            onError: (err: any) => {
                link = '';
                error = apiErrorText(err, 'invites.error_create_failed');
            },
        });
    }

    function handleCopy() {
        if (!link) return;
        copyText(link);
        copied = true;
        if (copiedTimer) clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => (copied = false), 2000);
    }

    async function copyText(text: string) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch { }

        const field = document.createElement('textarea');
        field.value = text;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        try {
            document.execCommand('copy');
        } catch { }
        document.body.removeChild(field);
    }

    function handleCreateAnother() {
        link = '';
        error = '';
    }

    function handleClose() {
        dispatch('close');
    }

    function handleBack() {
        dispatch('back');
    }
</script>

<Modal
    {open}
    title={$_('invites.link_title')}
    showBack={true}
    maxWidth="440px"
    on:close={handleClose}
    on:back={handleBack}
>
    <div class="content">
        {#if chatName}
            <p class="hint">
                {chatName} — {$_('invites.link_hint')}
            </p>
        {:else}
            <p class="hint">{$_('invites.link_hint')}</p>
        {/if}

        {#if link}
            <div class="link-row">
                <Link2 size={18} class="link-icon" />
                <span class="link-text">{link}</span>
            </div>
        {/if}

        {#if error}
            <p class="error">{error}</p>
        {/if}

        <p class="note">{$_('invites.link_note')}</p>
    </div>

    <div slot="footer">
        <ModalActions align="stretch">
            {#if link}
                <Button variant="ghost" on:click={handleCreateAnother} disabled={$createInviteMutation.isPending}>
                    {$_('invites.create_another')}
                </Button>
                <Button variant="primary" fullWidth on:click={handleCopy}>
                    {#if copied}
                        <Check size={16} />
                        {$_('invites.copied')}
                    {:else}
                        <Link2 size={16} />
                        {$_('invites.copy_link')}
                    {/if}
                </Button>
            {:else}
                <Button variant="ghost" on:click={handleClose} disabled={$createInviteMutation.isPending}>
                    {$_('common.cancel')}
                </Button>
                <Button
                    variant="primary"
                    fullWidth
                    disabled={$createInviteMutation.isPending}
                    on:click={handleCreate}
                >
                    {#if $createInviteMutation.isPending}
                        {$_('invites.creating')}
                    {:else}
                        {$_('invites.create_link')}
                    {/if}
                </Button>
            {/if}
        </ModalActions>
    </div>
</Modal>

<style>
    .content {
        display: flex;
        flex-direction: column;
        gap: 12px;
    }

    .hint {
        margin: 0;
        color: var(--color-text-muted);
        font-size: 13px;
        line-height: 1.4;
    }

    .link-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px 14px;
        border-radius: var(--radius-sm);
        background: var(--color-bg-elevated);
        min-width: 0;
    }

    :global(.link-icon) {
        flex-shrink: 0;
        color: var(--color-accent);
    }

    .link-text {
        color: var(--color-accent);
        font-size: 14px;
        word-break: break-all;
        min-width: 0;
        cursor: text;
    }

    .note {
        margin: 0;
        color: var(--color-text-muted);
        font-size: 12px;
        line-height: 1.4;
        opacity: 0.8;
    }

    .error {
        margin: 0;
        color: var(--color-danger);
        font-size: 13px;
    }
</style>