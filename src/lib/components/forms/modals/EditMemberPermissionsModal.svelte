<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { ChevronDown, ChevronRight } from 'lucide-svelte';
    import Button from '$lib/components/shared/Button.svelte';
    import Modal from '$lib/components/overlays/Modal.svelte';
    import ModalActions from '$lib/components/overlays/ModalActions.svelte';
    import { useUpdateMemberPermissions } from '$lib/queries/chats';
    import type { ChatMember } from '$lib/types/models';
    import { _ } from 'svelte-i18n';
    import {
        PERMISSION_GROUPS,
        SEND_CONTENT,
        defaultPermissions,
        hasPermission,
    } from '$lib/utils/permissions';
    import { apiErrorText } from '$lib/errors';

    export let chatId: number;
    export let member: ChatMember;
    export let open: boolean = false;
    export let chatType: string | null = null;
    export let isOwner: boolean = false;
    export let callerPermissions: number = 0;

    const dispatch = createEventDispatcher<{
        close: void;
    }>();

    const updatePermissionsMutation = useUpdateMemberPermissions();

    let isSubmitting = false;
    let error: string | null = null;
    let role = member.role;
    let mask = member.permissions;
    let expandedSend = false;
    let sendCheckbox: HTMLInputElement | null = null;

    $: canChangeRole = isOwner && member.role !== 'owner';

    $: messagesGroup = PERMISSION_GROUPS.find((group) => group.key === 'messages')!;
    $: sendOptions = messagesGroup.options.filter((option) => (option.bit & SEND_CONTENT) === option.bit);
    $: otherMessageOptions = messagesGroup.options.filter((option) => (option.bit & SEND_CONTENT) !== option.bit);
    $: otherGroups = PERMISSION_GROUPS.filter((group) => group.key !== 'messages');
    $: allSend = (mask & SEND_CONTENT) === SEND_CONTENT;
    $: someSend = (mask & SEND_CONTENT) !== 0;
    $: canToggleSendGroup = isOwner || hasPermission(callerPermissions, SEND_CONTENT);

    $: if (sendCheckbox) {
        sendCheckbox.indeterminate = someSend && !allSend;
    }

    function canToggle(bit: number): boolean {
        return isOwner || hasPermission(callerPermissions, bit);
    }

    function handleClose() {
        if (!isSubmitting) {
            dispatch('close');
        }
    }

    function toggle(bit: number) {
        if (!canToggle(bit)) return;
        mask = (mask & bit) === bit ? mask & ~bit : mask | bit;
    }

    function toggleSendGroup() {
        if (!canToggleSendGroup) return;
        mask = allSend ? mask & ~SEND_CONTENT : mask | SEND_CONTENT;
    }

    function handleRoleChange(event: Event) {
        role = (event.currentTarget as HTMLSelectElement).value;
        mask = defaultPermissions(role, chatType);
    }

    async function handleSave() {
        error = null;
        isSubmitting = true;
        try {
            await $updatePermissionsMutation.mutateAsync({
                chatId,
                userId: member.user_id,
                permissions: {
                    role: canChangeRole ? role : undefined,
                    permissions: mask,
                },
            });
            dispatch('close');
        } catch (e: any) {
            error = apiErrorText(e, 'edit_permissions.update_error');
        } finally {
            isSubmitting = false;
        }
    }
</script>

<Modal
    open={open}
    title={$_('edit_permissions.title')}
    maxWidth="600px"
    disabled={isSubmitting}
    on:close={handleClose}
>
    <div class="edit-permissions-content">
        {#if canChangeRole}
            <div class="role-row">
                <label for="member-role">{$_('edit_permissions.role')}</label>
                <select id="member-role" class="role-select form-field" bind:value={role} on:change={handleRoleChange} disabled={isSubmitting}>
                    <option value="member">{$_('edit_permissions.role_member')}</option>
                    <option value="admin">{$_('edit_permissions.role_admin')}</option>
                </select>
            </div>
        {/if}

        <section class="permission-section">
            <div class="group-title">{$_(messagesGroup.title)}</div>
            <div class="permission-list">
                <div class="permission-item master" class:disabled={!canToggleSendGroup}>
                    <label>
                        <input
                            type="checkbox"
                            class="custom-checkbox"
                            bind:this={sendCheckbox}
                            checked={allSend}
                            disabled={!canToggleSendGroup || isSubmitting}
                            on:change={toggleSendGroup}
                        />
                        <div class="permission-info">
                            <div class="permission-label">{$_('edit_permissions.can_send_messages')}</div>
                            <div class="permission-description">{$_('edit_permissions.can_send_messages_desc')}</div>
                        </div>
                    </label>
                    <button
                        type="button"
                        class="details-button"
                        on:click={() => (expandedSend = !expandedSend)}
                        aria-expanded={expandedSend}
                        aria-label={expandedSend ? $_('edit_permissions.hide_details') : $_('edit_permissions.show_details')}
                        title={expandedSend ? $_('edit_permissions.hide_details') : $_('edit_permissions.show_details')}
                    >
                        {#if expandedSend}
                            <ChevronDown size={16} />
                        {:else}
                            <ChevronRight size={16} />
                        {/if}
                    </button>
                </div>

                {#if expandedSend}
                    <div class="permission-sublist">
                        {#each sendOptions as option (option.key)}
                            <div class="permission-item" class:disabled={!canToggle(option.bit)}>
                                <label>
                                    <input
                                        type="checkbox"
                                        class="custom-checkbox"
                                        checked={hasPermission(mask, option.bit)}
                                        disabled={!canToggle(option.bit) || isSubmitting}
                                        on:change={() => toggle(option.bit)}
                                    />
                                    <div class="permission-info">
                                        <div class="permission-label">{$_(option.label)}</div>
                                        <div class="permission-description">{$_(option.description)}</div>
                                    </div>
                                </label>
                            </div>
                        {/each}
                    </div>
                {/if}

                {#each otherMessageOptions as option (option.key)}
                    <div class="permission-item" class:disabled={!canToggle(option.bit)}>
                        <label>
                            <input
                                type="checkbox"
                                class="custom-checkbox"
                                checked={hasPermission(mask, option.bit)}
                                disabled={!canToggle(option.bit) || isSubmitting}
                                on:change={() => toggle(option.bit)}
                            />
                            <div class="permission-info">
                                <div class="permission-label">{$_(option.label)}</div>
                                <div class="permission-description">{$_(option.description)}</div>
                            </div>
                        </label>
                    </div>
                {/each}
            </div>
        </section>

        {#each otherGroups as group (group.key)}
            <section class="permission-section">
                <div class="group-title">{$_(group.title)}</div>
                <div class="permission-list">
                    {#each group.options as option (option.key)}
                        <div class="permission-item" class:disabled={!canToggle(option.bit)}>
                            <label>
                                <input
                                    type="checkbox"
                                    class="custom-checkbox"
                                    checked={hasPermission(mask, option.bit)}
                                    disabled={!canToggle(option.bit) || isSubmitting}
                                    on:change={() => toggle(option.bit)}
                                />
                                <div class="permission-info">
                                    <div class="permission-label">{$_(option.label)}</div>
                                    <div class="permission-description">{$_(option.description)}</div>
                                </div>
                            </label>
                        </div>
                    {/each}
                </div>
            </section>
        {/each}

        {#if error}
            <div class="modal-error">
                {error}
            </div>
        {/if}
    </div>

    <div slot="footer">
        <ModalActions>
            <Button on:click={handleClose} variant="outline" disabled={isSubmitting}>
                {$_('common.cancel')}
            </Button>
            <Button on:click={handleSave} disabled={isSubmitting}>
                {$_('common.save')}
            </Button>
        </ModalActions>
    </div>
</Modal>

<style lang="scss">
    .edit-permissions-content {
        display: flex;
        flex-direction: column;
        gap: 20px;
    }

    .role-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        font-weight: 500;
    }

    .role-select {
        height: 40px;
        width: auto;
        min-width: 160px;
        box-sizing: border-box;
        appearance: none;
        -webkit-appearance: none;
        -moz-appearance: none;
        padding: 0 36px 0 12px;
        background-color: var(--color-bg-elevated);
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
        background-repeat: no-repeat;
        background-position: right 12px center;
        background-size: 16px;
        border-radius: var(--radius-md);
        color: var(--color-text);
        font-size: 14px;
        cursor: pointer;
        transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
    }


    .role-select:focus {
        outline: none;
        box-shadow: 0 0 0 3px var(--color-accent-soft);
    }

    .role-select:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    .role-select option {
        background: var(--color-bg-elevated);
        color: var(--color-text);
    }

    .permission-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .group-title {
        font-size: 0.8rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--color-text-muted);
        padding: 0 4px;
    }

    .permission-list {
        display: flex;
        flex-direction: column;
        border-radius: var(--radius-sm);
        background: var(--surface-glass);
        overflow: hidden;
    }

    .permission-item {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 10px 12px;
        border-bottom: 1px solid var(--color-border);

        &:last-child {
            border-bottom: none;
        }

        &.master {
            align-items: center;
        }

        &.disabled {
            opacity: 0.55;
        }
    }

    .permission-item label {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        flex: 1;
        min-width: 0;
        cursor: pointer;
    }

    .permission-item.master label {
        align-items: center;
    }

    .permission-item.disabled label {
        cursor: not-allowed;
    }

    .permission-sublist {
        background: var(--color-bg-elevated);

        .permission-item {
            padding-left: 40px;
            border-bottom: none;
        }

        .permission-item + .permission-item {
            border-top: 1px solid var(--color-border);
        }
    }

    .permission-info {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
    }

    .permission-label {
        font-weight: 500;
        font-size: 0.95rem;
    }

    .permission-description {
        font-size: 0.85rem;
        color: var(--color-text-muted);
    }

    .details-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        width: 32px;
        height: 32px;
        padding: 0;
        background: transparent;
        border: none;
        border-radius: var(--radius-sm);
        color: var(--color-text-muted);
        cursor: pointer;
        transition: background-color var(--transition-fast), color var(--transition-fast);

        &:hover {
            background: var(--color-bg-elevated);
            color: var(--color-text);
        }
    }
</style>
