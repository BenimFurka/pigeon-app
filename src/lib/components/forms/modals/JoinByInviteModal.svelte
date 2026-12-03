<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { _, format } from 'svelte-i18n';
    import { LoaderCircle } from 'lucide-svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import type { CreateQueryResult } from '@tanstack/svelte-query';
    import { ChatType, type InvitePreview } from '$lib/types/models';
    import { useInvitePreview, useJoinViaInvite } from '$lib/queries/chats';
    import { extractInviteCode } from '$lib/utils/invites';
    import { apiErrorText, errorKeyText } from '$lib/errors';

    // Props
    export let open: boolean = false;
    export let initialCode: string = '';

    // Event dispatcher
    const dispatch = createEventDispatcher<{
        close: void;
        joined: { chatId: number };
    }>();

    const joinMutation = useJoinViaInvite();

    // State
    let input = '';
    let activeCode = '';
    let error = '';
    let initialized = false;
    let lastInitialCode = '';
    let previewQuery: CreateQueryResult<InvitePreview, Error> | null = null;
    $: previewQuery = activeCode ? (useInvitePreview(activeCode) as any) : null;
    $: preview = ($previewQuery as any)?.data ?? null;
    $: previewError = ($previewQuery as any)?.error ?? null;
    $: previewLoading = previewQuery
        ? Boolean(($previewQuery as any).isLoading || ($previewQuery as any).isFetching)
        : false;

    $: canJoin = Boolean(preview && preview.status === 'ok' && !preview.already_member);
    $: typeLabel = preview?.chat.chat_type === ChatType.CHANNEL
        ? $_('create_chat.type_channel')
        : preview?.chat.chat_type === ChatType.DM
            ? $_('create_chat.type_dm')
            : $_('create_chat.type_group');
    $: countText = preview
        ? preview.chat.chat_type === ChatType.CHANNEL
            ? $format('invites.subscribers_count', { values: { count: preview.chat.member_count } })
            : $format('invites.members_count', { values: { count: preview.chat.member_count } })
        : '';

    $: if (open && !initialized) {
        initialized = true;
        input = '';
        error = '';
        lastInitialCode = initialCode || '';
        activeCode = initialCode || '';
    }
    $: if (!open) {
        initialized = false;
        lastInitialCode = '';
        input = '';
        error = '';
        activeCode = '';
    }
    $: if (open && initialized && initialCode && initialCode !== lastInitialCode) {
        lastInitialCode = initialCode;
        activeCode = initialCode;
        input = '';
        error = '';
    }

    // Event handlers
    function handleClose() {
        if ($joinMutation.isPending) return;
        error = '';
        input = '';
        dispatch('close');
    }

    function handleInput() {
        if (error) error = '';
    }

    function handleContinue() {
        const code = extractInviteCode(input);
        if (!code) {
            error = $_('invites.error_no_code');
            return;
        }

        error = '';
        lastInitialCode = '';
        activeCode = code;
    }

    function backToInput() {
        error = '';
        activeCode = '';
    }

    function handleJoin() {
        if (!activeCode || $joinMutation.isPending) return;

        error = '';
        $joinMutation.mutate(activeCode, {
            onSuccess: (chat) => {
                input = '';
                dispatch('joined', { chatId: chat.id });
                dispatch('close');
            },
            onError: (err: any) => {
                error = apiErrorText(err, 'invites.error_join_failed');
            },
        });
    }

    function handleOpenChat() {
        if (!preview) return;
        dispatch('joined', { chatId: preview.chat.id });
        dispatch('close');
    }

    function handleInputKeydown(event: KeyboardEvent) {
        if (event.key === 'Enter') {
            event.preventDefault();
            handleContinue();
        }
    }

    function unavailableText(status: string): string {
        if (status === 'banned') return errorKeyText('chat.you_are_banned');
        return errorKeyText(`invite.${status}`);
    }
</script>

<Modal
    {open}
    title={$_('invites.join_title')}
    showBack={false}
    maxWidth="440px"
    on:close={handleClose}
>
    <div class="modal-content">
        {#if !activeCode}
            <p class="hint">{$_('invites.join_hint')}</p>

            <input
                type="text"
                class="form-field invite-input"
                placeholder={$_('invites.code_placeholder')}
                bind:value={input}
                on:input={handleInput}
                on:keydown={handleInputKeydown}
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
            />

            {#if error}
                <p class="error">{error}</p>
            {/if}
        {:else if previewLoading && !preview}
            <div class="state modal-error loading">
                <LoaderCircle size={18} />
                <span>{$_('common.loading')}</span>
            </div>
        {:else if preview}
            <div class="preview-card">
                <Avatar avatarUrl={preview.chat.avatar_url} size="xlarge" className="preview-avatar" />
                <div class="preview-info">
                    <h3 class="preview-name">{preview.chat.name || $_('invites.untitled_chat')}</h3>
                    <div class="preview-meta">{typeLabel} · {countText}</div>
                    {#if preview.chat.description}
                        <p class="preview-desc">{preview.chat.description}</p>
                    {/if}
                </div>

                {#if preview.already_member}
                    <p class="state modal-error info">{$_('invites.already_member')}</p>
                {:else if preview.status !== 'ok'}
                    <p class="state modal-error warning">{unavailableText(preview.status)}</p>
                {/if}

                {#if error}
                    <p class="error">{error}</p>
                {/if}
            </div>
        {:else if previewError}
            <div class="state modal-error error">{apiErrorText(previewError)}</div>
        {/if}
    </div>

    <div slot="footer">
        <ModalActions align="stretch">
            <Button variant="ghost" on:click={handleClose} disabled={$joinMutation.isPending}>
                {$_('common.cancel')}
            </Button>
            {#if !activeCode}
                <Button variant="primary" fullWidth disabled={!input.trim()} on:click={handleContinue}>
                    {$_('invites.continue')}
                </Button>
            {:else if previewError}
                <Button variant="primary" fullWidth on:click={backToInput}>
                    {$_('invites.edit_code')}
                </Button>
            {:else if preview?.already_member}
                <Button variant="primary" fullWidth on:click={handleOpenChat}>
                    {$_('invites.open_chat')}
                </Button>
            {:else}
                <Button
                    variant="primary"
                    fullWidth
                    disabled={!canJoin || $joinMutation.isPending}
                    on:click={handleJoin}
                >
                    {#if $joinMutation.isPending}
                        {$_('invites.joining')}
                    {:else}
                        {$_('invites.join_button')}
                    {/if}
                </Button>
            {/if}
        </ModalActions>
    </div>
</Modal>

<style lang="scss">
    @use '../../../../styles/components/fields' as fields;

    .hint {
        margin: 0;
        color: var(--color-text-muted);
        font-size: 13px;
        line-height: 1.4;
    }

    .invite-input {
        @include fields.form-field;
        @include fields.form-field-states;
    }

    .state {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 12px;
    }

    .state.loading {
        color: var(--color-text-muted);
        background: transparent;
    }

    .state.info {
        color: var(--color-accent);
        background: var(--color-accent-soft);
    }

    .state.warning {
        color: var(--color-warning);
        background: var(--color-warning-soft);
    }

    .preview-card {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        text-align: center;
    }

    :global(.preview-avatar) {
        flex-shrink: 0;
    }

    .preview-info {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
    }

    .preview-name {
        margin: 0;
        font-size: 1.1rem;
        font-weight: 600;
        color: var(--color-text);
        word-break: break-word;
    }

    .preview-meta {
        font-size: 13px;
        color: var(--color-text-muted);
    }

    .preview-desc {
        margin: 4px 0 0;
        font-size: 13px;
        line-height: 1.4;
        color: var(--color-text-muted);
        word-break: break-word;
    }

    .error {
        margin: 0;
        color: var(--color-danger);
        font-size: 13px;
    }
</style>
