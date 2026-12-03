<script lang="ts">
    import Input from "$lib/components/shared/Input.svelte";
    import Button from "$lib/components/shared/Button.svelte";
    import type { InputItem } from "$lib/types/components";
    import { _ } from 'svelte-i18n';

    let formCounter = 0;

    // Props
    export let title: string = '';
    export let hint: string = '';
    export let submit: string = $_('form.submit');
    export let fields: InputItem[] = [];
    export let onSubmit: (e: SubmitEvent) => void = () => {};
    export let active = false;
    export let disabled = false;
    export let formId: string = '';
    export let hideSubmit: boolean = false;

    const uid = `form-${formCounter++}`;
    const domId = (fieldId: string) => `${uid}-${fieldId}`;

    function handleSubmit(e: SubmitEvent) {
        if (!disabled) {
            onSubmit(e);
        } else {
            e.preventDefault();
        }
    }
</script>

<div>
    <form id={formId || undefined} on:submit|preventDefault={handleSubmit} class={`${active ? 'active' : ''}`} class:disabled={disabled}>
        {#if title}
            <h2>{title}</h2>
        {/if}

        {#if hint}
            <p class="hint">{hint}</p>
        {/if}

        {#each fields as field}
            {#if field.type === 'text' || field.type === 'password' || field.type === 'email' || field.type === 'select'}
                <Input
                    label={field.label}
                    id={domId(field.id)}
                    name={field.id}
                    type={field.type}
                    placeholder={field.placeholder}
                    required={field.required}
                    value={field.value}
                    options={field.type === 'select' ? field.options : undefined}
                    onChange={field.onChange}
                    style="width: 100%; height: 40px;"
                />
            {:else if field.type === 'checkbox'}
                <Input
                    label={field.label}
                    id={domId(field.id)}
                    name={field.id}
                    type={field.type}
                    checked={field.checked}
                    onChange={field.onChange}
                />
            {/if}
        {/each}

        <slot name="additional-content"></slot>
        {#if !hideSubmit}
            <Button type="submit" style="width: 100%; margin: 20px 0px 0px 0px;">
                {submit}
            </Button>
        {/if}
    </form>
</div>

<style>
    .active {
        display: flex;
        flex-direction: column;
    }

    form {
        display: none;
    }

    form.disabled {
        opacity: 0.7;
        pointer-events: none;
    }
    
    form.disabled * {
        cursor: not-allowed;
    }

    .hint {
        margin: 0 0 8px 0;
        font-size: 0.85rem;
        line-height: 1.4;
        color: var(--color-text-muted);
    }
</style>