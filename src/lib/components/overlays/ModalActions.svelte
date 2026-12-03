<script lang="ts">
    export let align: 'end' | 'stretch' = 'end';
</script>

<div class="modal-actions" class:stretch={align === 'stretch'}>
    <slot></slot>
</div>

<style lang="scss">
    .modal-actions {
        display: flex;
        gap: 12px;
        justify-content: flex-end;
        width: 100%;
    }

    .modal-actions.stretch {
        justify-content: stretch;
    }

    .modal-actions :global(.btn) {
        margin-left: 0;
        margin-right: 0;
    }

    @media (max-width: 576px) {
        .modal-actions {
            flex-direction: column;
        }
    }
</style>