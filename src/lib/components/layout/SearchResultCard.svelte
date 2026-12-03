<script lang="ts">
    import Avatar from '$lib/components/shared/Avatar.svelte';

    export let avatarUrl: string | null = null;
    export let title: string = '';
    export let subtitle: string = '';
    export let badge: string = '';
    export let altBadge: boolean = false;
    export let mutedSubtitle: boolean = false;
    export let active: boolean = false;
</script>

<button class="search-card" class:active type="button" on:click>
    <div class="card-avatar">
        <Avatar {avatarUrl} size="small" />
    </div>
    <div class="card-body">
        <div class="card-header">
            <span class="card-title">{title}</span>
            {#if badge}
                <span class="badge" class:alt={altBadge}>{badge}</span>
            {/if}
        </div>
        {#if subtitle}
            <div class="card-subtitle" class:muted={mutedSubtitle}>{subtitle}</div>
        {/if}
    </div>
</button>

<style>
    .search-card {
        border: none;
        border-radius: 0;
        background: transparent;
        color: var(--color-text);
        padding: 8px 12px;
        text-align: left;
        display: flex;
        align-items: center;
        gap: 12px;
        cursor: pointer;
        transition: background-color var(--transition-fast);
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
    }

    .search-card:hover {
        background: var(--overlay-hover);
    }

    .search-card.active {
        background: var(--color-accent-soft);
    }

    .card-avatar {
        flex-shrink: 0;
        position: relative;
        display: inline-flex;
    }

    .card-body {
        display: flex;
        flex-direction: column;
        gap: 4px;
        flex: 1;
        min-width: 0;
        overflow: hidden;
    }

    .card-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;
    }

    .card-title {
        font-weight: 600;
        font-size: 0.95rem;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
    }

    .card-subtitle {
        font-size: 0.85rem;
        opacity: 0.75;
        line-height: 1.35;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .card-subtitle.muted {
        opacity: 0.6;
    }

    .badge {
        font-size: 0.72rem;
        padding: 4px 8px;
        border-radius: 999px;
        background: var(--overlay-subtle);
        text-transform: uppercase;
        letter-spacing: 0.08em;
        flex-wrap: nowrap;
        white-space: nowrap;
        flex-shrink: 0;
        max-width: 100%;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .badge.alt {
        background: var(--color-accent-soft);
    }
</style>