<script lang="ts">
  import { QueryClientProvider } from '@tanstack/svelte-query';
  import { onDestroy, onMount } from 'svelte';
  import { get, type Unsubscriber } from 'svelte/store';

  import { queryClient } from '$lib/query';
  import { setupQueryPersistence } from '$lib/query-persist';
  import config from '$lib/config';
  import { changeLocale, setupI18n } from '$lib/i18n';
  import { assets } from '$app/paths';
  import '@pigeon/shared/tokens.css';
  import '@pigeon/shared/base.css';
  import '../styles/index.scss';
  import '$lib/stores/variant';
  import '$lib/stores/modifiers';
  import '$lib/stores/accent';
  import '$lib/stores/bubbles';
  import { loggedIn } from '$lib/stores/auth';
  import { newsEnabled } from '$lib/stores/news';
  import { getNewsForUser } from '$lib/api';
  import { connectionStatus } from '$lib/stores/connection';
  import { chatKeys, ensureSavedChat } from '$lib/queries/chats';
  import { messageKeys } from '$lib/queries/messages';
  import { profileKeys } from '$lib/queries/profile';
  import { avatarKeys } from '$lib/queries/avatar';
  import NewsModal from '$lib/components/forms/modals/NewsModal.svelte';
  import { initializeOutboundQueue } from '$lib/services/messageSender';
  import { createUnreadTitleWatcher, totalUnreadCount } from '$lib/utils/documentTitle';
  import type { ChatPreview } from '$lib/types/models';

  const initialLocale = get(config).app.defaultLanguage;
  setupI18n(initialLocale);

  const unsubscribe: Unsubscriber = config.subscribe(($config) => {
    const desiredLocale = $config.app.defaultLanguage;
    if (desiredLocale) {
      changeLocale(desiredLocale);
    }
  });

  let showNewsModal = false;
  let currentNews: import('$lib/types/models').News | null = null;
  let queryReady = false;
  let lastConnectionStatus: string | null = null;

  async function checkForNews() {
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const enabled = get(newsEnabled);
      const response = await getNewsForUser();
      if (response.data && !response.data.is_read && enabled) {
        currentNews = response.data.news;
        showNewsModal = true;
      }
    } catch (e) {
      console.error('Failed to check for news:', e);
    }
  }

  function softRefreshServerState() {
    if (!get(loggedIn)) return;
    void queryClient.invalidateQueries({ queryKey: chatKeys.all });
    void queryClient.invalidateQueries({ queryKey: messageKeys.all });
    void queryClient.invalidateQueries({ queryKey: profileKeys.current() });
  }

  function invalidateBlobUrls() {
    void queryClient.invalidateQueries({ queryKey: avatarKeys.all });
  }

  onMount(() => {
    initializeOutboundQueue();

    let unsubAuth: (() => void) | undefined;
    let unsubConn: (() => void) | undefined;
    let cancelled = false as boolean;

    const titleWatcher = createUnreadTitleWatcher(() =>
      totalUnreadCount(queryClient.getQueryData<ChatPreview[]>(chatKeys.previews()))
    );
    const previewsKey = JSON.stringify(chatKeys.previews());
    const unsubChatsCache = queryClient.getQueryCache().subscribe((event) => {
      if (JSON.stringify(event.query.queryKey) === previewsKey) {
        titleWatcher.update();
      }
    });

    const onOnline = () => softRefreshServerState();

    void (async () => {
      try {
        await setupQueryPersistence(queryClient);
      } catch (err) {
        console.warn('Query persistence setup failed:', err);
      } finally {
        if (!cancelled) {
          queryReady = true;
        }
      }

      if (cancelled) return;

      invalidateBlobUrls();

      unsubAuth = loggedIn.subscribe((isLoggedIn) => {
        if (isLoggedIn) {
          checkForNews();
          void ensureSavedChat().catch((e) =>
            console.warn('Failed to ensure Saved Messages chat:', e)
          );
        }
      });

      unsubConn = connectionStatus.subscribe((status) => {
        if (
          lastConnectionStatus !== null &&
          lastConnectionStatus !== 'connected' &&
          status === 'connected'
        ) {
          softRefreshServerState();
        }
        lastConnectionStatus = status;
      });

      window.addEventListener('online', onOnline);
    })();

    return () => {
      cancelled = true;
      unsubAuth?.();
      unsubConn?.();
      unsubChatsCache();
      titleWatcher.stop();
      window.removeEventListener('online', onOnline);
    };
  });

  onDestroy(() => {
    unsubscribe();
  });
</script>


<svelte:head>
<link rel="icon" href={`${assets}/favicon.png`} />
<link rel="stylesheet" href={`${assets}/global.css`} />
</svelte:head>
 
{#if queryReady}
  <QueryClientProvider client={queryClient}>
      <slot />
      {#if currentNews}
        <NewsModal 
          open={showNewsModal} 
          news={currentNews} 
          on:close={() => showNewsModal = false} 
        />
      {/if}
  </QueryClientProvider>
{/if}
