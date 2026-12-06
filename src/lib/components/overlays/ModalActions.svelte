<script lang="ts">
    export let align: 'end' | 'stretch' = 'end';
    export let wrap: boolean = false;
</script>

<div class="modal-actions" class:stretch={align === 'stretch'} class:wrap>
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

    .modal-actions.wrap {
        flex-wrap: wrap;
    }

    .modal-actions :global(.btn) {
        margin-left: 0;
        margin-right: 0;
    }

    @media (max-width: 576px) {
        .modal-actions {
            flex-direction: column;
        }

        .modal-actions.wrap {
            flex-direction: row;
            gap: 8px;
        }

        .modal-actions.wrap :global(.btn) {
            flex: 1 1 110px;
            min-width: 0;
            min-height: 36px;
            margin: 0;
            padding: 8px 10px;
        }
    }
</style>
