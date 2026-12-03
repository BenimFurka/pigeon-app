<script lang="ts">
    export let avatarUrl: string | null = null;
    export let size: number | 'small' | 'medium' | 'large' | 'xlarge' = 40;
    export let className: string = '';

    const fallbackImage = '/assets/image/default.png';

    let imageError = false;

    $: resolvedSize = typeof size === 'number'
        ? size
        : size === 'small'
            ? 32
            : size === 'medium'
                ? 44
                : size === 'large'
                    ? 60
                    : 120;

    $: {
        if (avatarUrl) {
            imageError = false;
        }
    }

    function handleImageError() {
        imageError = true;
    }
</script>

<div
    class="avatar-container no-text-select {className}"
    style="width: {resolvedSize}px; height: {resolvedSize}px;"
>
    {#if avatarUrl && !imageError}
        <img
            src={avatarUrl}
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
