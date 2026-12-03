<script lang="ts">
    import { onMount } from 'svelte';

    export let target: HTMLElement | string | null = null;

    let host: HTMLDivElement;

    onMount(() => {
        const dest =
            typeof target === 'string'
                ? document.querySelector<HTMLElement>(target)
                : target ?? document.body;
        if (!dest || dest === host.parentElement) return;
        dest.appendChild(host);
        return () => host.remove();
    });
</script>

<div bind:this={host} style="display: contents">
    <slot />
</div>
