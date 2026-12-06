<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { User, Settings as SettingsIcon } from 'lucide-svelte';
    import { t } from 'svelte-i18n';
    import Avatar from '$lib/components/shared/Avatar.svelte';
    import Textarea from '$lib/components/shared/Textarea.svelte';
    import AvatarEditorModal from '$lib/components/forms/modals/AvatarEditorModal.svelte';
    import { useCurrentProfile, useUpdateCurrentProfile, useUploadAvatar } from '$lib/queries/profile';
    import { isValidUsername } from '$lib/utils/userLinks';
    import { logout } from '$lib/stores/auth';
    import { clearActiveSessionSnapshot } from '$lib/stores/servers';
    import { apiErrorText } from '$lib/errors';

    // Event dispatcher
    const dispatch = createEventDispatcher<{ close: void }>();

    // Queries and stores
    const profileQuery = useCurrentProfile();
    const updateProfile = useUpdateCurrentProfile();
    const avatarMutation = useUploadAvatar();

    // State
    let localName = '';
    let localUsername = '';
    let localBio = '';
    let profileBaselineName = '';
    let profileBaselineUsername = '';
    let profileBaselineBio = '';
    let profileError: string | null = null;
    let avatarError: string | null = null;
    let showAvatarEditor = false;
    let avatarEditFile: File | null = null;

    // DOM refs
    let avatarInput: HTMLInputElement | null = null;

    // Computed values
    $: currentProfile = $profileQuery.data ?? null;
    $: profileLoading = Boolean($profileQuery.isLoading);
    $: profileQueryError = $profileQuery.error ? apiErrorText($profileQuery.error) : null;
    $: usernameInvalid = localUsername.trim() !== '' && !isValidUsername(localUsername);
    $: isDirty = Boolean(currentProfile) && !usernameInvalid && (
        localName.trim() !== profileBaselineName.trim() ||
        localUsername.trim() !== profileBaselineUsername.trim() ||
        localBio.trim() !== profileBaselineBio.trim()
    );

    let initializedForId: number | null = null;
    $: if (currentProfile && initializedForId !== currentProfile.id) {
        initializedForId = currentProfile.id;
        localName = currentProfile.name;
        localUsername = currentProfile.username;
        localBio = currentProfile.bio ?? '';
        profileBaselineName = localName;
        profileBaselineUsername = localUsername;
        profileBaselineBio = localBio;
        profileError = null;
    }

    // Event handlers
    async function handleSave() {
        if (!currentProfile) return;
        profileError = null;
        try {
            const usernameChanged = localUsername.trim() !== profileBaselineUsername.trim();
            await $updateProfile.mutateAsync({
                name: localName.trim() || null,
                bio: localBio.trim() ? localBio.trim() : null,
                ...(usernameChanged ? { username: localUsername.trim() } : {}),
            });
            profileBaselineName = localName.trim();
            profileBaselineUsername = localUsername.trim();
            profileBaselineBio = localBio.trim();
        } catch (error) {
            profileError = apiErrorText(error, 'settings.profile.updateError');
        }
    }

    function handleAvatarChange(event: Event) {
        const target = event.currentTarget as HTMLInputElement;
        const file = target.files?.[0];
        if (!file) return;

        avatarError = null;
        avatarEditFile = file;
        showAvatarEditor = true;
        target.value = '';
    }

    async function handleAvatarEdited(event: CustomEvent<{ file: File }>) {
        avatarError = null;
        try {
            await $avatarMutation.mutateAsync(event.detail.file);
        } catch (error) {
            avatarError = apiErrorText(error, 'settings.profile.avatarError');
        } finally {
            showAvatarEditor = false;
            avatarEditFile = null;
        }
    }

    function handleLogout() {
        logout();
        clearActiveSessionSnapshot();
        dispatch('close');
    }
</script>

<section class="settings-section">
    <h3 class="settings-section-title">{$t('settings.profile.sectionTitle')}</h3>

    {#if profileLoading}
        <div class="settings-hint">{$t('settings.profile.loading')}</div>
    {:else if profileQueryError}
        <div class="settings-error">{profileQueryError}</div>
    {:else if currentProfile}
        <div class="settings-group">
            <div class="settings-group-header">
                <User size={18} />
                <span>{$t('settings.profile.avatar')}</span>
            </div>
            <div class="avatar-block">
                <Avatar avatarUrl={currentProfile.avatar_url} size="xlarge" />
                <button
                    on:click={() => avatarInput?.click()}
                    disabled={$avatarMutation.isPending}
                    class="avatar-button btn"
                >
                    <span>{$t('settings.profile.updateAvatar')}</span>
                </button>
                <input
                    class="file-input"
                    type="file"
                    accept="image/*"
                    bind:this={avatarInput}
                    on:change={handleAvatarChange}
                />
                {#if avatarError}
                    <div class="settings-error">{avatarError}</div>
                {/if}
            </div>
        </div>

        <div class="settings-group">
            <div class="settings-group-header">
                <User size={18} />
                <span>{$t('settings.profile.information')}</span>
            </div>
            <label for="profile-name" class="settings-field-label">{$t('settings.profile.nameLabel')}</label>
            <input
                id="profile-name"
                type="text"
                class="settings-input"
                placeholder={$t('settings.profile.namePlaceholder')}
                bind:value={localName}
            />

            <label for="profile-username" class="settings-field-label">{$t('settings.profile.usernameLabel')}</label>
            <input
                id="profile-username"
                type="text"
                class="settings-input"
                placeholder={$t('settings.profile.usernamePlaceholder')}
                bind:value={localUsername}
            />
            {#if usernameInvalid}
                <div class="settings-error">{$t('settings.profile.usernameInvalid')}</div>
            {/if}

            <label for="profile-bio" class="settings-field-label">{$t('settings.profile.bioLabel')}</label>
            <Textarea
                id="profile-bio"
                bind:value={localBio}
                placeholder={$t('settings.profile.bioPlaceholder')}
                rows={4}
            />

            {#if profileError}
                <div class="settings-error">{profileError}</div>
            {/if}

            <div class="settings-actions">
                <button
                    class="btn primary"
                    on:click={handleSave}
                    disabled={!isDirty || $updateProfile.isPending}
                >
                    {#if $updateProfile.isPending}
                        <span>{$t('settings.profile.saving')}</span>
                    {:else}
                        <span>{$t('settings.profile.save')}</span>
                    {/if}
                </button>
            </div>
        </div>

        <div class="settings-group">
            <div class="settings-group-header">
                <SettingsIcon size={18} />
                <span>{$t('settings.profile.account')}</span>
            </div>
            <button class="btn danger" on:click={handleLogout}>
                <span>{$t('settings.profile.logout')}</span>
            </button>
        </div>
    {:else}
        <div class="settings-hint">{$t('settings.profile.unavailable')}</div>
    {/if}
</section>

{#if showAvatarEditor && avatarEditFile}
    <AvatarEditorModal
        open={showAvatarEditor}
        file={avatarEditFile}
        on:close={() => {
            showAvatarEditor = false;
            avatarEditFile = null;
        }}
        on:save={handleAvatarEdited}
    />
{/if}

<style lang="scss">

    .avatar-block {
        display: flex;
        flex-direction: column;
        gap: 12px;
        align-items: flex-start;
    }

    .file-input {
        display: none;
    }
</style>