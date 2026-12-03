<script lang="ts">
    import { useAvatar } from '$lib/queries/avatar';
    import { assets } from '$app/paths';

    // Props
    export let avatarUrl: string | null = null;
    export let size: number | 'small' | 'medium' | 'large' | 'xlarge' = 40;
    export let className: string = '';

    // Constants
    const fallbackImage: string = `${assets}/assets/image/default.png`;

    // State
    let imageError = false;

    // Computed values
    $: resolvedSize = typeof size === 'number'
        ? size
        : size === 'small'
            ? 32
            : size === 'medium'
                ? 44
                : size === 'large'
                    ? 60
                    : 120;

    $: avatarQuery = avatarUrl ? useAvatar(avatarUrl) : null;
    $: avatarData = avatarQuery ? $avatarQuery : null;

    // Reactive statements
    $: {
        if (avatarUrl) {
            imageError = false;
        }

        if (avatarData) {
            if (avatarData.data) {
                imageError = false;
            } else if (avatarData.isError) {
                console.error('Error loading avatar:', avatarData.error);
                imageError = true;
            }
        }
    }

    // Event handlers
    function handleImageError() {
        imageError = true;
    }
</script>

<div
    class="avatar-container no-text-select {className}"
    style="width: {resolvedSize}px; height: {resolvedSize}px;"
>
    {#if avatarData?.data && !imageError}
        <img
            src={avatarData.data}
            alt=""
            class="avatar"
            on:error={handleImageError}
        />
    {:else}
        <img
            src={fallbackImage}
            alt=""
            class="avatar fallback"
        />
    {/if}
</div>

<style>
	.avatar-container {
		--avatar-radius: var(--radius-squircle, 22.7%);
		position: relative;
		overflow: hidden;
		border-radius: var(--avatar-radius);
		flex-shrink: 0;
	}

	.avatar {
		width: 100%;
		height: 100%;
		object-fit: cover;
		border-radius: var(--avatar-radius);
		display: block;
		outline: none;
		border: none;
		flex-shrink: 0;
		background-color: transparent;
	}
</style>
