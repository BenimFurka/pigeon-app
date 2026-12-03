<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import type { MessageReaction } from '$lib/types/models';
    import { _ } from 'svelte-i18n';

    // Props
    export let reactions: MessageReaction[] = [];
    export let currentUserId: number | null = null;
    export let messageId: number | null = null;

    // Event dispatcher
    const dispatch = createEventDispatcher();

    // Computed values
    $: reactionsByEmoji = reactions.filter(r => r.emoji).reduce((acc, r) => {
        const list = acc.get(r.emoji);
        if (list) {
            list.push(r.user_id);
        } else {
            acc.set(r.emoji, [r.user_id]);
        }
        return acc;
    }, new Map<string, number[]>());

    // Utility functions
    function hasUser(emoji: string): boolean {
        if (!currentUserId) return false;
        return reactionsByEmoji.get(emoji)?.includes(currentUserId) ?? false;
    }

    // Event handlers
    function handleReactionClick(emoji: string) {
        if (!messageId) return;
        
        if (hasUser(emoji)) {
            dispatch('removeReaction', { emoji, messageId });
        } else {
            dispatch('addReaction', { emoji, messageId });
        }
    }
</script>

{#if reactionsByEmoji.size > 0}
  <div class="reactions">
    {#each [...reactionsByEmoji] as [emoji, userIds]}
      <button 
        class="reaction-item no-text-select" 
        class:has-user={hasUser(emoji)} 
        on:click={() => handleReactionClick(emoji)}
        title={hasUser(emoji) ? $_('reaction_list.remove_reaction') : $_('reaction_list.add_reaction')}
      >
        <span class="emoji">{emoji}</span>
        <span class="count">{userIds.length}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .reactions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    width: 100%;
    margin-top: 4px;
    gap: 4px;
  }
  
  .reaction-item {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    background: var(--bubble-chip-bg, var(--overlay-muted));
    border: 1px solid var(--bubble-chip-border, var(--overlay-border));
    border-radius: 12px;
    font-size: 14px;
    transition: all 0.2s ease;
    cursor: pointer;
    font-family: inherit;
    color: var(--bubble-fg, inherit);
  }
  
  .reaction-item:hover {
    background: var(--bubble-chip-bg-hover, var(--overlay-strong));
    transform: translateY(-1px);
  }
  
  .reaction-item.has-user {
    background: var(--bubble-reaction-own-bg, var(--color-accent));
    border-color: var(--bubble-reaction-own-border, var(--color-accent));
    color: var(--bubble-reaction-own-fg, inherit);
  }
  
  .reaction-item.has-user:hover {
    background: var(--bubble-reaction-own-bg, var(--color-accent));
    opacity: 0.9;
  }
  
  .emoji {
    font-size: 16px;
    line-height: 1;
  }
  
  .count {
    font-size: 12px;
    font-weight: 500;
    opacity: 0.8;
  }
  
  .reaction-item.has-user .count {
    opacity: 1;
  }
</style>
