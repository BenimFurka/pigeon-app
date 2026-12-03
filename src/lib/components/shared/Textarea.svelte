<script lang="ts">
    import { createEventDispatcher, onMount } from 'svelte';

    // Props
    export let value: string = '';
    export let placeholder: string = '';
    export let disabled: boolean = false;
    export let rows: number = 1;
    export let maxHeight: number = 200;
    export let minHeight: number = 40;
    export let resize: 'none' | 'vertical' | 'horizontal' | 'both' = 'none';
    export let name: string | undefined = undefined;
    export let id: string | undefined = undefined;
    export let required: boolean = false;
    export let autofocus: boolean = false;
    export let className: string = '';

    // Event dispatcher
    const dispatch = createEventDispatcher();

    // Refs
    let textareaElement: HTMLTextAreaElement | undefined;

    // Auto-resize
    function adjustTextareaHeight() {
        if (!textareaElement) return;
        
        const currentOverflow = textareaElement.style.overflowY;
        textareaElement.style.overflowY = 'hidden';
        textareaElement.style.height = 'auto';
        
        const scrollHeight = textareaElement.scrollHeight;
        
        if (!value.trim()) {
            textareaElement.style.height = `${minHeight}px`;
        } else {
            const newHeight = Math.min(Math.max(scrollHeight, minHeight), maxHeight);
            textareaElement.style.height = `${newHeight}px`;
            
            if (scrollHeight > maxHeight) {
                textareaElement.style.overflowY = 'auto';
            }
        }
        
        textareaElement.style.overflowY = currentOverflow;
    }

    // Event handlers
    function handleInput(event: Event) {
        adjustTextareaHeight();
        dispatch('input', event);
    }

    function handleChange(event: Event) {
        dispatch('change', event);
    }

    function handleFocus(event: FocusEvent) {
        dispatch('focus', event);
    }

    function handleBlur(event: FocusEvent) {
        dispatch('blur', event);
    }

    function handleKeyDown(event: KeyboardEvent) {
        dispatch('keydown', event);
    }

    // Lifecycle
    onMount(() => {
        if (autofocus && textareaElement) {
            textareaElement.focus();
        }
        adjustTextareaHeight();
    });

    // Reactive
    $: if (textareaElement) {
        adjustTextareaHeight();
    }
</script>

<textarea
    bind:this={textareaElement}
    bind:value
    {placeholder}
    {disabled}
    {name}
    {id}
    {required}
    rows={rows}
    class:resize-vertical={resize === 'vertical'}
    class:resize-horizontal={resize === 'horizontal'}
    class:resize-both={resize === 'both'}
    class="{className} textarea form-field text-select"
    class:resize-none={resize === 'none'}
    on:input={handleInput}
    on:change={handleChange}
    on:focus={handleFocus}
    on:blur={handleBlur}
    on:keydown={handleKeyDown}
></textarea>

<style lang="scss">
    .textarea {
        min-height: 40px;
        max-height: 200px;
        overflow-y: hidden;
        overflow-x: hidden;

        &::-webkit-scrollbar {
            width: 4px;
        }

        &::-webkit-scrollbar-track {
            background: transparent;
        }

        &::-webkit-scrollbar-thumb {
            background: var(--scrollbar-thumb);
            border-radius: 2px;
            transition: background 0.2s ease;

            &:hover {
                background: var(--scrollbar-thumb-hover);
            }

            &:active {
                background: var(--scrollbar-thumb-active);
            }
        }

        scrollbar-width: thin;
        scrollbar-color: var(--scrollbar-thumb) transparent;

        &:hover {
            scrollbar-color: var(--scrollbar-thumb-hover) transparent;
        }

        &.resize-none {
            resize: none;
        }

        &.resize-vertical {
            resize: vertical;
        }

        &.resize-horizontal {
            resize: horizontal;
        }

        &.resize-both {
            resize: both;
        }
    }
</style>
