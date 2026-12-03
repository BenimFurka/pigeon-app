<script lang="ts">
    // Props
    export let noCenter: boolean = false;
    export let style: string = '';
    export let flat: boolean = false;
</script>

<div 
	class="bar {noCenter ? 'no-center' : ''} {flat ? 'flat' : ''}"
	style={style}
	>
	<slot></slot>
</div>

<style>
    .bar {
        display: flex;
        min-width: 0;
        transition: background-color var(--transition-base), color var(--transition-base);
        gap: 8px;
        padding: 6px;
        background-image: 
          linear-gradient(var(--surface-glass), var(--surface-glass)),
          linear-gradient(var(--color-bg-elevated), var(--color-bg-elevated));
        color: var(--color-text);
        height: var(--bar-height, 56px);
        align-items: center;
        justify-content: space-between;
        position: sticky;
        top: 0;
        z-index: 1000;
    }

    .bar.no-center {
      padding-left: var(--radius-md);
      justify-content: flex-start;
    }

    .bar.flat {
        background-image: none;
        background-color: var(--color-bg);
    }
</style>