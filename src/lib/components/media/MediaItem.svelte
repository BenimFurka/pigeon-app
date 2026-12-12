<script lang="ts">
    import type { MessageMedia, Message } from '$lib/types/models';
    import { createEventDispatcher, onMount } from 'svelte';
    import { _ } from 'svelte-i18n';
    import { Download, Play, Pause, MapPin, User, FileText, Volume2, Loader, CircleAlert } from 'lucide-svelte';
    import { formatFileSize, formatDuration, isVisualMedia, getMediaFileUrl, getMediaThumbnailUrl, getMediaFileName } from '$lib/utils/media';
    import { resolveMediaUrl, toAbsoluteMediaUrl } from '$lib/media-cache';
    import Poll from '$lib/components/shared/Poll.svelte';
    import { polls } from '$lib/stores/polls';
    import { audioPlayer } from '$lib/stores/audioPlayer';
    import { apiErrorText } from '$lib/errors';

    // Props
    export let media: MessageMedia;
    export let isInAlbum: boolean = false;
    export let compact: boolean = false;
    export let width: number | string | null = null;
    export let height: number | string | null = null;
    export let currentUserId: number | null = null;
    export let message: Message | null = null;

    const dispatch = createEventDispatcher<{ view: { media: MessageMedia }; loaded: { media: MessageMedia }; error: { media: MessageMedia; error: string } }>();

    // State
    let loadState: 'idle' | 'loading' | 'loaded' | 'error' = 'idle';
    let progress = 0;
    let error: string | null = null;
    let blobUrl: string | null = null;
    let thumbnailBlobUrl: string | null = null;
    let mounted = false;
    let lastMediaKey: string | null = null;

    // Computed values
    $: mediaUrl = toAbsoluteMediaUrl(getMediaFileUrl(media));
    $: displayUrl = blobUrl || mediaUrl;
    $: thumbnailPath = getMediaThumbnailUrl(media);
    $: thumbnailUrl = thumbnailBlobUrl || (thumbnailPath ? toAbsoluteMediaUrl(thumbnailPath) : null);
    $: mediaKey = `${media.type}|${getMediaFileUrl(media)}|${getMediaThumbnailUrl(media) ?? ''}`;
    let coverErrorUrl: string | null = null;
    $: showThumbnail = Boolean(thumbnailUrl && coverErrorUrl !== thumbnailUrl);
    $: isMediaFile = isVisualMedia(media.type);
    $: containerWidth = (isInAlbum && width === null) ? '100%' : (typeof width === 'number' ? `${width}px` : (width || 'auto'));
    $: containerHeight = (isInAlbum && height === null)
        ? '100%'
        : (isMediaFile ? (typeof height === 'number' ? `${height}px` : (height || '200px')) : 'auto'); 

    $: stablePollData = media.type === 'Poll' ? {
        id: message?.id || 0,
        chat_id: message?.chat_id || 0,
        message_id: message?.id || 0,
        question: (media).question,
        allows_multiple: (media).allows_multiple,
        anonymous: (media).anonymous,
        is_quiz: (media).is_quiz,
        allow_revote: (media).allow_revote,
        explanation: (media).explanation || null,
        is_closed: polls.get(message?.id || 0)?.poll.is_closed ?? Boolean((media).is_closed),
        created_at: message?.created_at || new Date().toISOString()
    } : null;

    $: stablePollOptions = media.type === 'Poll' ? (media).options : [];
    $: stablePollHasVoted = media.type === 'Poll' ? (media).has_voted || false : false;
    $: stablePollUserVotedOptions = media.type === 'Poll' ? (media).user_voted_options || [] : [];

    function getMediaTitle(media: MessageMedia): string {
        switch (media.type) {
            case 'Photo': return $_('media.photo');
            case 'Video': return $_('media.video');
            case 'Document': return (media).file_name || $_('media.document');
            case 'Audio': return (media).title || (media).file_name || $_('media.audio');
            case 'Voice': return $_('media.voice');
            case 'Poll': return (media).question;
            case 'Geo': return (media).title || $_('media.location');
            case 'Contact': return `${(media).first_name} ${(media).last_name || ''}`.trim();
            case 'Sticker': return (media).emoji || $_('media.sticker');
            case 'Gif': return $_('media.gif');
            default: return $_('media.unknown');
        }
    }

    function getMediaSubtitle(media: MessageMedia): string {
        switch (media.type) {
            case 'Photo': {
                const photo = media;
                return `${photo.width} × ${photo.height} • ${formatFileSize(photo.file_size)}`;
            }
            case 'Video': {
                const video = media;
                const duration = video.duration ? formatDuration(video.duration) : '';
                return `${video.width} × ${video.height} • ${duration} • ${formatFileSize(video.file_size)}`;
            }
            case 'Document':
                return formatFileSize((media).file_size);
            case 'Audio': {
                const audio = media;
                const parts: string[] = [];
                if (audio.artist) parts.push(audio.artist);
                if (audio.duration) parts.push(formatDuration(audio.duration));
                parts.push(formatFileSize(audio.file_size));
                return parts.join(' • ');
            }
            case 'Voice': {
                const voice = media;
                const voiceDuration = voice.duration ? formatDuration(voice.duration) : '';
                return `${voiceDuration} • ${formatFileSize(voice.file_size)}`;
            }
            case 'Poll': {
                const poll = media;
                const optionsCount = poll.options.length;
                const totalVotes = poll.options.reduce((sum, opt) => sum + (opt.votes_count || 0), 0);
                return `${optionsCount} ${$_('poll.options')} • ${totalVotes} ${$_('poll.votes')}`;
            }
            case 'Geo': {
                const geo = media;
                return `${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)}`;
            }
            case 'Sticker': {
                const sticker = media;
                return `${sticker.width} × ${sticker.height}`;
            }
            case 'Gif': {
                const gif = media;
                const gifDuration = gif.duration ? formatDuration(gif.duration) : '';
                return `${gif.width} × ${gif.height} • ${gifDuration} • ${formatFileSize(gif.file_size)}`;
            }
            default:
                return '';
        }
    }

    function handleClick(event?: Event) {
        if (media.type === 'Poll') {
            return;
        }
        
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }

        if (isMediaFile && (media.type === 'Photo' || media.type === 'Video' || media.type === 'Gif' || media.type === 'Sticker')) {
            dispatch('view', { media });
        } else if (media.type === 'Document' || media.type === 'Audio' || media.type === 'Voice') {
            handleDownload();
        }
    }

    function handleDownload(event?: Event) {
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }
        
        const fileUrl = getMediaFileUrl(media);
        if (!fileUrl) return;
        
        const link = document.createElement('a');
        link.href = blobUrl || toAbsoluteMediaUrl(fileUrl);
        link.download = getMediaFileName(media);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    async function loadMedia() {
        if (loadState === 'loading' || loadState === 'loaded') return;
       
        loadState = 'loading';
        error = null;
        progress = 0;
        
        try {
            if (thumbnailPath && !thumbnailBlobUrl) {
                try {
                    thumbnailBlobUrl = await resolveMediaUrl(thumbnailPath);
                } catch {
                }
            }

            if (isMediaFile) {
                progress = 15;
                const objectUrl = await resolveMediaUrl(getMediaFileUrl(media));
                blobUrl = objectUrl;
                progress = 100;
                completeLoad();
            } else {
                completeLoad();
            }
        } catch (err) {
            handleError(err);
        }
    }

    function completeLoad() {
        loadState = 'loaded';
        progress = 100;
        dispatch('loaded', { media });
    }

    async function refreshMedia() {
        try {
            if (thumbnailPath) {
                thumbnailBlobUrl = await resolveMediaUrl(thumbnailPath);
            }
            if (isMediaFile) {
                blobUrl = await resolveMediaUrl(getMediaFileUrl(media));
            }
        } catch {
            // Оставляем ранее загруженное медиа.
        }
    }

    function handleError(err: unknown) {
        loadState = 'error';
        error = apiErrorText(err, 'attachment_item.load_error');
        dispatch('error', { media, error });
    }

    function handleKeydown(event: KeyboardEvent) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleClick();
        }
    }

    function handleItemKeydown(event: KeyboardEvent) {
        event.stopPropagation();
        handleKeydown(event);
    }

    // Lifecycle hooks
    onMount(() => {
        mounted = true;
        lastMediaKey = mediaKey;
        loadMedia();
    });

    $: if (mounted && mediaKey !== lastMediaKey) {
        lastMediaKey = mediaKey;
        void refreshMedia();
    }

    $: title = getMediaTitle(media);
    $: subtitle = getMediaSubtitle(media);
    $: isOwnMessage = message && currentUserId !== null ? message.sender_id === currentUserId : false;
    let fullMediaLoaded = false;
    let lastFullMediaSrc: string | null = null;
    $: if (displayUrl !== lastFullMediaSrc) {
        lastFullMediaSrc = displayUrl;
        if (loadState !== 'loaded') fullMediaLoaded = false;
    }
</script>

<div
    class="media-item {compact ? 'compact' : ''} {isInAlbum ? 'in-album' : ''} {isOwnMessage ? 'own-message' : ''}"
    data-type={media.type}
    data-load-state={loadState}
    data-prevent-menu
    style={isMediaFile ? `width: ${containerWidth}; height: ${containerHeight};` : ''}
    role="button"
    tabindex="0"
    on:click={handleClick}
    on:keydown={handleKeydown}
>
    {#if loadState === 'loading' && isMediaFile}
        <div class="loading-overlay" role="status" aria-label={$_('common.loading')}>
            <div class="loading-spinner">
                <Loader size={32} />
            </div>
            <div class="loading-progress">
                <div class="progress-bar">
                    <div class="progress-fill" style="width: {progress}%"></div>
                </div>
                <span class="progress-text">{progress}%</span>
            </div>
        </div>
    {/if}

    {#if loadState === 'error' && isMediaFile}
        <div class="error-overlay" role="alert">
            <CircleAlert size={32} />
            <p class="error-message">{error}</p>
            <button on:click={loadMedia} class="retry-button">
                {$_('attachment_item.retry')}
            </button>
        </div>
    {/if}
    
    {#if media.type === 'Photo'}
        {@const photo = media}
        <div
            class="media-thumbnail {isInAlbum ? 'in-album' : ''}"
            role="button"
            tabindex="0"
            on:click|stopPropagation={handleClick}
            on:keydown={handleItemKeydown}
        >
            {#if thumbnailUrl && !fullMediaLoaded}
                <img
                    src={thumbnailUrl}
                    alt={title}
                    class="thumbnail"
                    loading="lazy"
                />
            {/if}
            
            {#if loadState === 'loaded'}
                <img
                    src={displayUrl}
                    alt={title}
                    class="full-image"
                    class:overlay={Boolean(thumbnailUrl) && !fullMediaLoaded}
                    loading="lazy"
                    on:load={() => (fullMediaLoaded = true)}
                />
            {/if}
            
            {#if photo.spoiler}
                <div class="spoiler-overlay">
                    <span class="spoiler-text">{$_('media.spoiler')}</span>
                </div>
            {/if}
        </div>
    {:else if media.type === 'Video'}
        {@const video = media}
        <div
            class="media-thumbnail {isInAlbum ? 'in-album' : ''}"
            role="button"
            tabindex="0"
            on:click|stopPropagation={handleClick}
            on:keydown={handleItemKeydown}
        >
            {#if thumbnailUrl && !fullMediaLoaded}
                <img
                    src={thumbnailUrl}
                    alt={title}
                    class="thumbnail"
                    loading="lazy"
                />
            {/if}
            
            {#if loadState === 'loaded'}
                <video
                    class="video-preview"
                    class:overlay={Boolean(thumbnailUrl) && !fullMediaLoaded}
                    preload="metadata"
                    aria-hidden="true"
                    on:loadedmetadata={() => (fullMediaLoaded = true)}
                >
                    <source src={displayUrl} type="video/mp4" />
                </video>
            {/if}
            
            <div class="media-overlay">
                <Play size={32} />
                {#if video.duration}
                    <div class="duration-badge">{formatDuration(video.duration)}</div>
                {/if}
            </div>
        </div>
    {:else if media.type === 'Document'}
        <div class="file-card">
            <div class="file-icon {isOwnMessage ? 'own-message' : 'other-message'}">
                <FileText size={compact ? 16 : 24} />
            </div>
            
            <div class="file-info">
                <div class="file-name" title={title}>{title}</div>
                <div class="file-meta">
                    <span class="meta-item">{subtitle}</span>
                </div>
            </div>
        </div>
    {:else if media.type === 'Audio'}
      {@const isCurrentAudio = $audioPlayer.media === media}
      {@const isAudioPlaying = isCurrentAudio && $audioPlayer.isPlaying}
      <div
        class="file-card"
        role="button"
        tabindex="0"
        on:click|stopPropagation={() => isCurrentAudio ? audioPlayer.toggle() : audioPlayer.playMedia(media)}
        on:keydown={(e) => (e.key === 'Enter' || e.key === ' ') && (isCurrentAudio ? audioPlayer.toggle() : audioPlayer.playMedia(media))}
      >
        <button
          class="play-button {isAudioPlaying ? 'playing' : ''} {showThumbnail ? 'with-cover' : ''}"
          aria-label={isAudioPlaying ? $_('common.pause') : $_('common.play')}
          on:click|stopPropagation={(e) => {
            e.stopPropagation();
            if (isCurrentAudio) {
              audioPlayer.toggle();
            } else {
              audioPlayer.playMedia(media);
            }
          }}
        >
          {#if showThumbnail}
            <img
              class="audio-cover"
              src={thumbnailUrl}
              alt=""
              loading="lazy"
              on:error={() => (coverErrorUrl = thumbnailUrl)}
            />
            <span class="audio-cover-badge">
              {#if isAudioPlaying}
                <Pause size={14} />
              {:else}
                <Play size={14} />
              {/if}
            </span>
          {:else if isAudioPlaying}
            <Pause size={20} />
          {:else}
            <Play size={20} />
          {/if}
        </button>
        <div class="file-info">
          <div class="file-name" title={title}>{title}</div>
          <div class="file-meta">{subtitle}</div>
        </div>
      </div>
    {:else if media.type === 'Voice'}
        <div class="file-card">
            <div class="file-icon {isOwnMessage ? 'own-message' : 'other-message'}">
                <Volume2 size={compact ? 16 : 24} />
            </div>
            
            <div class="file-info">
                <div class="file-name" title={title}>{title}</div>
                <div class="file-meta">
                    <span class="meta-item">{subtitle}</span>
                </div>
            </div>
            
            <div class="file-action">
                {#if loadState === 'loaded'}
                    <audio
                        controls
                        preload="metadata"
                        class="audio-player"
                        on:click|stopPropagation
                    >
                        <source src={displayUrl} type="audio/ogg" />
                    </audio>
                {:else}
                    <button
                        on:click|stopPropagation={handleDownload}
                        class="download-button"
                        aria-label={$_('attachment_item.download_audio')}
                    >
                        <Download size={20} />
                    </button>
                {/if}
            </div>
        </div>
    {:else if media.type === 'Poll'}
            
        {#if stablePollData}
            <Poll 
                poll={stablePollData}
                options={stablePollOptions}
                messageId={message?.id || 0}
                {currentUserId}
                hasVoted={stablePollHasVoted}
                selectedOptions={stablePollUserVotedOptions}
            />
        {/if}
    {:else if media.type === 'Geo'}
        <div class="media-icon">
            <MapPin size={compact ? 16 : 24} />
        </div>
    {:else if media.type === 'Contact'}
        <div class="media-icon">
            <User size={compact ? 16 : 24} />
        </div>
    {:else if media.type === 'Sticker'}
        {@const sticker = media}
        <div
            class="media-thumbnail {isInAlbum ? 'in-album' : ''}"
            role="button"
            tabindex="0"
            on:click|stopPropagation={handleClick}
            on:keydown={handleItemKeydown}
        >
            {#if loadState === 'loaded'}
                <img
                    src={displayUrl}
                    alt={title}
                    class="full-image"
                    loading="lazy"
                />
            {:else}
                <img
                    src={mediaUrl}
                    alt={title}
                    class="thumbnail"
                    loading="lazy"
                />
            {/if}
        </div>
    {:else if media.type === 'Gif'}
        <div
            class="media-thumbnail {isInAlbum ? 'in-album' : ''}"
            role="button"
            tabindex="0"
            on:click|stopPropagation={handleClick}
            on:keydown={handleItemKeydown}
        >
            {#if thumbnailUrl && !fullMediaLoaded}
                <img
                    src={thumbnailUrl}
                    alt={title}
                    class="thumbnail"
                    loading="lazy"
                />
            {/if}
            
            {#if loadState === 'loaded'}
                <img
                    src={displayUrl}
                    alt={title}
                    class="full-image"
                    class:overlay={Boolean(thumbnailUrl) && !fullMediaLoaded}
                    loading="lazy"
                    on:load={() => (fullMediaLoaded = true)}
                />
            {/if}
            
            <div class="file-badge gif-badge">GIF</div>
        </div>
    {/if}
</div>

<style>
    .media-item {
        position: relative;
        display: flex;
        align-items: center;
        gap: 12px;
        border-radius: 8px;
        transition: transform box-shadow 0.2s ease;
        min-width: 0;
        min-height: 0;
    }

    .media-item[data-type="Photo"],
    .media-item[data-type="Video"],
    .media-item[data-type="Gif"],
    .media-item[data-type="Sticker"] {
        min-width: 0;
        min-height: 0;
        padding: 0;
        border: none;
        background: transparent;
    }

    .media-item[data-type="Document"],
    .media-item[data-type="Audio"],
    .media-item[data-type="Voice"] {
        padding: 0;
        border: none;
        background: transparent;
        width: 100%;
    }

    .media-item[data-type="Geo"],
    .media-item[data-type="Contact"] {
        padding: 0;
        border: none;
        background: transparent;
    }

    .media-item[data-type="Poll"] {
        padding: 0;
        border: none;
        background: transparent;
        width: 100%;
    }

    .media-item:hover {
        background: transparent;
    }

    .media-item.own-message:hover {
        background: transparent;
    }

    .media-item[data-type="Poll"]:hover {
        background: transparent;
    }

    .media-item.own-message[data-type="Poll"]:hover {
        background: transparent;
    }

    .media-item:focus {
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
    }

    .media-item.compact {
        padding: 4px;
        gap: 8px;
        min-height: 40px;
    }

    .media-item.in-album {
        border-radius: 4px;
        margin-bottom: 2px;
        width: 100% !important;
        height: 100% !important;
    }

    .loading-overlay,
    .error-overlay {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        background: var(--surface-glass);
        backdrop-filter: blur(10px);
        z-index: 10;
        gap: 12px;
        padding: 16px;
        border-radius: 8px;
    }

    .loading-spinner {
        color: var(--color-accent);
    }

    .loading-progress {
        width: 80%;
        max-width: 400px;
        text-align: center;
    }

    .progress-bar {
        height: 4px;
        background: var(--color-border);
        border-radius: 2px;
        overflow: hidden;
        margin-bottom: 8px;
    }

    .progress-fill {
        height: 100%;
        background: var(--color-accent);
        border-radius: 2px;
        transition: width 0.3s ease;
    }

    .progress-text {
        font-size: 0.8rem;
        color: var(--on-media-text-muted);
    }

    .error-overlay {
        color: var(--color-danger);
        text-align: center;
    }

    .error-message {
        font-size: 0.9rem;
        margin: 8px 0;
    }

    .retry-button {
        padding: 6px 16px;
        background: var(--color-accent);
        color: var(--color-button-text);
        border: none;
        border-radius: 6px;
        font-size: 0.9rem;
        cursor: pointer;
        transition: opacity 0.2s;
    }

    .retry-button:hover {
        opacity: 0.9;
    }

    .media-thumbnail {
        position: relative;
        width: 60px;
        height: 60px;
        border-radius: 8px;
        overflow: hidden;
        flex-shrink: 0;
        cursor: pointer;
        transition: transform 0.2s ease, box-shadow 0.2s ease;
    }

    .media-item[data-type="Photo"] .media-thumbnail,
    .media-item[data-type="Video"] .media-thumbnail,
    .media-item[data-type="Gif"] .media-thumbnail,
    .media-item[data-type="Sticker"] .media-thumbnail {
        width: 100%;
        height: 100%;
        border-radius: 8px;
    }

    .media-thumbnail:hover {
        opacity: 0.85;
    }

    .media-item.compact .media-thumbnail {
        width: 40px;
        height: 40px;
    }

    .media-thumbnail img,
    .media-thumbnail video {
        width: 100%;
        object-fit: cover;
        display: block;
    }

    .thumbnail {
        filter: blur(4px);
        opacity: 0.7;
        transition: opacity 0.3s ease, filter 0.3s ease;
    }

    .full-image {
        opacity: 1;
        filter: none;
        transform: scale(1);
        transition: opacity 0.3s ease;
    }

    .media-thumbnail .full-image.overlay,
    .media-thumbnail .video-preview.overlay {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .spoiler-overlay {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: var(--scrim-strong);
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--on-media-text);
        font-size: 12px;
        font-weight: 500;
    }

    .media-overlay {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--scrim-light);
        opacity: 0;
        transition: opacity 0.2s ease;
        pointer-events: none;
    }

    .media-thumbnail:hover .media-overlay {
        opacity: 1;
    }

    .file-badge {
        position: absolute;
        top: 8px;
        left: 8px;
        padding: 4px 8px;
        border-radius: 4px;
        font-size: 0.7rem;
        font-weight: 600;
        letter-spacing: 0.5px;
        text-transform: uppercase;
        backdrop-filter: blur(10px);
        z-index: 2;
    }

    .gif-badge {
        background: var(--surface-glass);
        color: var(--on-media-text);
    }

    .duration-badge {
        position: absolute;
        bottom: 8px;
        right: 8px;
        padding: 4px 8px;
        background: var(--scrim-strong);
        color: var(--on-media-text);
        border-radius: 4px;
        font-size: 0.7rem;
        font-weight: 600;
        backdrop-filter: blur(10px);
    }

    .file-card {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px;
        background: var(--bubble-card-bg, var(--surface-glass));
        border-radius: 8px;
        transition: background-color var(--transition-fast), border-color var(--transition-fast),
            opacity var(--transition-fast);
        cursor: pointer;
        border: 1px solid var(--bubble-card-border, transparent);
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
    }

    .file-card:hover {
        background: var(--bubble-card-bg-hover, var(--color-bg-elevated));
        border-color: var(--bubble-card-border-hover, var(--color-border));
    }

    .file-icon {
        flex-shrink: 0;
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 10px;
        background: var(--bubble-chip-bg, var(--color-bg-elevated));
        color: var(--bubble-fg, var(--color-text));
        margin: 0;
        padding: 10px;
        box-sizing: border-box;
    }

    .file-icon.own-message {
        background: var(--bubble-control-bg, var(--color-accent));
        color: var(--bubble-control-fg, var(--color-button-text));
    }

    .file-icon.other-message {
        background: var(--bubble-chip-bg, var(--surface-glass));
    }

    .file-info {
        flex: 1;
        min-width: 0;
    }

    .file-name {
        font-weight: 500;
        font-size: 0.9rem;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        margin-bottom: 2px;
        color: var(--bubble-fg, var(--color-text));
    }

    .file-meta {
        display: flex;
        gap: 6px;
        font-size: 0.75rem;
        color: var(--bubble-fg-muted, color-mix(in srgb, var(--bubble-fg, var(--color-text)) 70%, transparent));
    }

    .meta-item {
        display: inline-block;
    }

    .file-action {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .media-item[data-type="Audio"] .file-card {
        gap: 12px;
        padding: 10px 12px;
    }

    .play-button {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        padding: 0;
        border: none;
        border-radius: var(--radius-squircle, 22.7%);
        background: var(--bubble-control-bg, var(--color-accent));
        color: var(--bubble-control-fg, var(--color-button-text));
        cursor: pointer;
        flex-shrink: 0;
        box-sizing: border-box;
        transition: opacity 0.2s ease, background-color 0.2s ease;
    }

    .play-button:hover {
        filter: var(--hover-filter);
        opacity: 0.9;
    }

    .play-button:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
    }

    .play-button.playing {
        filter: var(--hover-filter);
    }

    .play-button.with-cover {
        position: relative;
        overflow: hidden;
        padding: 0;
        background: var(--bubble-chip-bg, var(--color-bg-elevated));
    }

    .audio-cover {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
    }

    .audio-cover-badge {
        position: absolute;
        right: 2px;
        bottom: 2px;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--scrim-strong);
        color: var(--on-media-text);
        pointer-events: none;
    }

    .audio-player {
        width: 100px;
        height: 28px;
    }

    .audio-player::-webkit-media-controls-panel {
        background: var(--color-bg-elevated);
    }

    .download-button {
        background: none;
        border: none;
        color: var(--bubble-fg-muted, var(--color-text-muted));
        cursor: pointer;
        padding: 4px;
        border-radius: 4px;
        transition: all 0.2s;
    }

    .download-button:hover {
        color: var(--bubble-fg, var(--color-accent));
        filter: var(--hover-filter);
    }

    .media-icon {
        width: 44px;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--bubble-chip-bg, var(--color-bg-elevated));
        border-radius: 10px;
        color: var(--bubble-fg-muted, var(--color-text-muted));
        flex-shrink: 0;
        padding: 10px;
        box-sizing: border-box;
    }

    .media-item.compact .media-icon {
        width: 40px;
        height: 40px;
        padding: 9px;
    }

    @media (max-width: 768px) {
        .file-card {
            padding: 8px;
            gap: 8px;
        }

        .file-icon {
            width: 40px;
            height: 40px;
            padding: 9px;
        }
        
        .audio-player {
            width: 90px;
        }
        
    }

    .media-thumbnail.in-album img,
    .media-thumbnail.in-album video {
        height: 100%;
    }

    .media-thumbnail:not(.in-album) img,
    .media-thumbnail:not(.in-album) video {
        height: auto;
    }

    @media (max-width: 480px) {
        .file-card {
            padding: 6px;
            gap: 6px;
        }
        
        .file-icon {
            width: 36px;
            height: 36px;
            padding: 8px;
        }
        
        .audio-player {
            width: 80px;
            height: 24px;
        }
    }
</style>
