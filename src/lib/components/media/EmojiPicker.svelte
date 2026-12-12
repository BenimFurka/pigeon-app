<!-- TODO: -->
<script lang="ts">

    import { createEventDispatcher, tick } from 'svelte';
    import { Search, X } from 'lucide-svelte';
    import { _ } from 'svelte-i18n';
    import Popover from '$lib/components/overlays/Popover.svelte';

    export let open: boolean = false;
    export let isMobile: boolean = false;
    export let triggerButton: HTMLButtonElement | null = null;
    export let asPopover: boolean = true;
    export let inline: boolean = false;
    export let closeOnSelect: boolean = true;

    const dispatch = createEventDispatcher<{
        close: void;
        select: { emoji: string };
    }>();

    const EMOJI_CATEGORIES: { id: string; labelKey: string; emojis: string[] }[] = [
        {
            id: 'smileys',
            labelKey: 'emoji_picker.smileys',
            emojis: [
                '😀','😃','😄','😁','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘',
                '😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🤩','🥳','😏','😒',
                '😞','😔','😟','😕','🙁','☹️','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡',
                '🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥','😶',
                '😐','😑','😬','🙄','😯','😦','😧','😮','😲','🥱','😴','🤤','😪','😵','🤐','🥴',
                '🤢','🤮','🤧','😷','🤒','🤕','🤑','🤠','😈','👿','👹','👺','🤡','💩','👻','💀',
                '☠️','👽','👾','🤖','🎃','😺','😸','😹','😻','😼','😽','🙀','😿','😾'
            ]
        },
        {
            id: 'gestures',
            labelKey: 'emoji_picker.gestures',
            emojis: [
                '👋','🤚','🖐','✋','🖖','👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉','👆',
                '🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','✍️',
                '💅','🤳','💪','🦾','🦿','🦵','🦶','👂','🦻','👃','🧠','🫀','🫁','🦷','🦴','👀',
                '👁','👅','👄','💋','🩸'
            ]
        },
        {
            id: 'hearts',
            labelKey: 'emoji_picker.hearts',
            emojis: [
                '❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖',
                '💘','💝','💟','☮️','✝️','☪️','🕉','☸️','✡️','🔯','🕎','☯️','☦️','🛐','⛎','♈',
                '♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓','🆔','⚛️','🉑','☢️','☣️'
            ]
        },
        {
            id: 'animals',
            labelKey: 'emoji_picker.animals',
            emojis: [
                '🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐻‍❄️','🐨','🐯','🦁','🐮','🐷','🐸','🐵',
                '🙈','🙉','🙊','🐒','🐔','🐧','🐦','🐤','🐣','🐥','🦆','🦅','🦉','🦇','🐺','🐗',
                '🐴','🦄','🐝','🪱','🐛','🦋','🐌','🐞','🐜','🪰','🪲','🪳','🦟','🦗','🕷','🕸',
                '🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦞','🦀','🐡','🐠','🐟','🐬','🐳'
            ]
        },
        {
            id: 'food',
            labelKey: 'emoji_picker.food',
            emojis: [
                '🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝',
                '🍅','🍆','🥑','🥦','🥬','🥒','🌶','🫑','🌽','🥕','🫒','🧄','🧅','🥔','🍠','🥐',
                '🥯','🍞','🥖','🥨','🧀','🥚','🍳','🧈','🥞','🧇','🥓','🥩','🍗','🍖','🦴','🌭',
                '🍔','🍟','🍕','🫓','🥪','🥙','🧆','🌮','🌯','🫔','🥗','🥘','🫕','🥫','🍝','🍜'
            ]
        },
        {
            id: 'travel',
            labelKey: 'emoji_picker.travel',
            emojis: [
                '🚗','🚕','🚙','🚌','🚎','🏎','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🦯','🦽',
                '🦼','🛴','🚲','🛵','🏍','🛺','🚨','🚔','🚍','🚘','🚖','🚡','🚠','🚟','🚃','🚋',
                '🚞','🚝','🚄','🚅','🚈','🚂','🚆','🚇','🚊','🚉','✈️','🛫','🛬','🛩','💺','🛰',
                '🚀','🛸','🚁','🛶','⛵','🚤','🛥','🛳','⛴','🚢','⚓','🪝','⛽','🚧','🚦','🚥'
            ]
        },
        {
            id: 'objects',
            labelKey: 'emoji_picker.objects',
            emojis: [
                '⌚','📱','📲','💻','⌨️','🖥','🖨','🖱','🖲','🕹','🗜','💽','💾','💿','📀','📼',
                '📷','📸','📹','🎥','📽','🎞','📞','☎️','📟','📠','📺','📻','🎙','🎚','🎛','🧭',
                '⏱','⏲','⏰','🕰','⌛','⏳','📡','🔋','🔌','💡','🔦','🕯','🪔','🧯','🛢','💸',
                '💵','💴','💶','💷','🪙','💰','💳','💎','⚖️','🪜','🧰','🪛','🔧','🔨','⚒','🛠'
            ]
        },
        {
            id: 'symbols',
            labelKey: 'emoji_picker.symbols',
            emojis: [
                '🔴','🟠','🟡','🟢','🔵','🟣','⚫','⚪','🟤','🔺','🔻','🔸','🔹','🔶','🔷','💠',
                '🔘','🔳','🔲','▪️','▫️','◾','◽','◼️','◻️','🟥','🟧','🟨','🟩','🟦','🟪','⬛',
                '⬜','🟫','🔈','🔇','🔉','🔊','🔔','🔕','📣','📢','💬','💭','🗯','♠️','♣️','♥️',
                '♦️','🃏','🎴','🀄','🕐','🕑','🕒','🕓','🕔','🕕','🕖','🕗','🕘','🕙','🕚','🕛'
            ]
        }
    ];

    let search = '';
    let activeCategory = EMOJI_CATEGORIES[0].id;
    let gridElement: HTMLDivElement | undefined;
    

    $: displayEmojis = search.trim()
        ? EMOJI_CATEGORIES.flatMap((c) => c.emojis).filter((e, i, arr) => arr.indexOf(e) === i)
        : (EMOJI_CATEGORIES.find((c) => c.id === activeCategory)?.emojis ?? []);

    function selectCategory(id: string) {
        activeCategory = id;
        void tick().then(() => {
            if (gridElement) gridElement.scrollTop = 0;
        });
    }

    function select(emoji: string) {
        dispatch('select', { emoji });
        if (closeOnSelect && !inline) dispatch('close');
    }

    function close() {
        dispatch('close');
    }
</script>

{#if open}
{#if asPopover && !inline}
    <Popover
        {open}
        trigger={triggerButton}
        placement="top"
        offset={8}
        viewportPadding={8}
        on:close={close}
    >
        <div
            class="emoji-picker popover"
            class:mobile={isMobile}
            data-emoji-picker
            aria-label={$_('emoji_picker.title')}
        >
            <div class="picker-header">
            <div class="search-wrap">
                <Search size={14} class="search-icon" />
                <input
                    type="text"
                    class="search-input"
                    placeholder={$_('emoji_picker.search')}
                    bind:value={search}
                />
            </div>
            <button type="button" class="close-btn" on:click={close} aria-label={$_('common.close')}>
                <X size={16} />
            </button>
        </div>

        {#if !search.trim()}
            <div class="categories">
                {#each EMOJI_CATEGORIES as cat}
                    <button
                        type="button"
                        class="cat-btn"
                        class:active={activeCategory === cat.id}
                        on:click={() => selectCategory(cat.id)}
                        title={$_(cat.labelKey)}
                    >
                        {cat.emojis[0]}
                    </button>
                {/each}
            </div>
        {/if}

        <div class="emoji-grid" bind:this={gridElement}>
            {#each displayEmojis as emoji}
                <button type="button" class="emoji-btn" on:click={() => select(emoji)}>
                    {emoji}
                </button>
            {/each}
        </div>
        </div>
    </Popover>
{:else}
    <div
        class="emoji-picker"
        class:mobile={isMobile}
        class:inline
        data-emoji-picker
        aria-label={$_('emoji_picker.title')}
    >
        <div class="picker-header">
            <div class="search-wrap">
                <Search size={14} class="search-icon" />
                <input
                    type="text"
                    class="search-input"
                    placeholder={$_('emoji_picker.search')}
                    bind:value={search}
                />
            </div>
            {#if !inline}
            <button type="button" class="close-btn" on:click={close} aria-label={$_('common.close')}>
                <X size={16} />
            </button>
            {/if}
        </div>

        {#if !search.trim()}
            <div class="categories">
                {#each EMOJI_CATEGORIES as cat}
                    <button
                        type="button"
                        class="cat-btn"
                        class:active={activeCategory === cat.id}
                        on:click={() => selectCategory(cat.id)}
                        title={$_(cat.labelKey)}
                    >
                        {cat.emojis[0]}
                    </button>
                {/each}
            </div>
        {/if}

        <div class="emoji-grid" bind:this={gridElement}>
            {#each displayEmojis as emoji}
                <button type="button" class="emoji-btn" on:click={() => select(emoji)}>
                    {emoji}
                </button>
            {/each}
        </div>
    </div>
{/if}
{/if}

<style>
    .emoji-picker {
        background: var(--color-bg-elevated);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        box-shadow: 0 8px 32px var(--shadow-color-strong);
        width: 320px;
        max-width: calc(100vw - 16px);
        height: 380px;
        max-height: calc(100vh - 16px);
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .emoji-picker.mobile {
        width: min(360px, calc(100vw - 16px));
    }

    .emoji-picker.inline {
        width: 100%;
        height: 100%;
        max-width: none;
        max-height: none;
        border: none;
        border-radius: 0;
        box-shadow: none;
    }

    .emoji-picker.inline .search-input {
        font-size: 16px;
    }

    .picker-header {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px;
        border-bottom: 1px solid var(--color-border);
        flex-shrink: 0;
    }

    .search-wrap {
        flex: 1;
        display: flex;
        align-items: center;
        gap: 6px;
        background: var(--color-bg);
        border-radius: var(--radius-sm);
        padding: 6px 8px;
    }

    .search-wrap :global(.search-icon) {
        opacity: 0.5;
        flex-shrink: 0;
    }

    .search-input {
        flex: 1;
        border: none;
        background: transparent;
        color: var(--color-text);
        font-size: 13px;
        outline: none;
        min-width: 0;
    }

    .close-btn {
        background: none;
        border: none;
        color: var(--color-text);
        cursor: pointer;
        padding: 4px;
        border-radius: 4px;
        opacity: 0.7;
        display: flex;
    }

    .close-btn:hover {
        opacity: 1;
        background: var(--surface-glass);
    }

    .categories {
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 6px 8px;
        border-bottom: 1px solid var(--color-border);
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        flex-shrink: 0;
    }

    .categories::-webkit-scrollbar {
        display: none;
    }

    .cat-btn {
        background: none;
        border: none;
        font-size: 18px;
        padding: 0;
        flex: 0 0 auto;
        width: 30px;
        height: 30px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 6px;
        cursor: pointer;
        line-height: 1;
        opacity: 0.7;
    }

    .cat-btn:hover,
    .cat-btn.active {
        opacity: 1;
        background: var(--surface-glass);
    }

    .cat-btn.active {
        background: var(--color-accent-soft);
    }

    .emoji-grid {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 2px;
        padding: 8px;
        overflow-y: auto;
        flex: 1;
        min-height: 0;
        align-content: start;
    }

    .emoji-btn {
        background: none;
        border: none;
        font-size: 22px;
        line-height: 1;
        padding: 6px 2px;
        border-radius: 6px;
        cursor: pointer;
        transition: transform 0.1s ease, background 0.15s ease;
    }

    .emoji-btn:hover {
        background: var(--surface-glass);
        transform: scale(1.15);
    }
</style>
