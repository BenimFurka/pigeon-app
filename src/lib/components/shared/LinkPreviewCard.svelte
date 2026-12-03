<script lang="ts">
    import { getApiUrl } from '$lib/config';
    import { useLinkPreview } from '$lib/queries/linkPreview';
    import { displayHost } from '$lib/utils/linkPreview';

    export let url: string;

    let imageFailed = false;
    let faviconFailed = false;

    $: previewQuery = useLinkPreview(url);
    $: preview = $previewQuery.data;
    $: hasContent = Boolean(preview && (preview.title || preview.description || preview.image_url));
    $: host = preview ? displayHost(preview.url) : displayHost(url);
    $: siteLabel = preview?.site_name || host;

    $: if (url) {
        imageFailed = false;
        faviconFailed = false;
    }

    function proxiedImageUrl(imageUrl: string): string {
        return `${getApiUrl('/link-preview/image')}?url=${encodeURIComponent(imageUrl)}`;
    }
</script>

{#if preview && hasContent}
    <a
        class="link-preview"
        href={preview.url}
        target="_blank"
        rel="noopener noreferrer"
        data-prevent-menu
    >
        {#if preview.image_url && !imageFailed}
            <div class="preview-image">
                <img
                    src={proxiedImageUrl(preview.image_url)}
                    alt={preview.title || siteLabel}
                    loading="lazy"
                    on:error={() => (imageFailed = true)}
                />
            </div>
        {/if}

        <div class="preview-body">
            <div class="preview-site">
                {#if preview.favicon_url && !faviconFailed}
                    <img
                        class="preview-favicon"
                        src={proxiedImageUrl(preview.favicon_url)}
                        alt=""
                        loading="lazy"
                        on:error={() => (faviconFailed = true)}
                    />
                {/if}
                <span>{siteLabel}</span>
            </div>

            {#if preview.title}
                <div class="preview-title">{preview.title}</div>
            {/if}

            {#if preview.description}
                <div class="preview-description">{preview.description}</div>
            {/if}

            <div class="preview-host">{host}</div>
        </div>
    </a>
{/if}

<style>
    .link-preview {
        display: block;
        width: 100%;
        flex: 1 1 100%;
        margin-top: 4px;
        overflow: hidden;
        border: 1px solid color-mix(in srgb, var(--bubble-fg, var(--color-text)) 18%, transparent);
        border-radius: 10px;
        background: color-mix(in srgb, var(--bubble-bg, var(--color-bg-elevated)) 88%, transparent);
        color: var(--bubble-fg, var(--color-text));
        text-decoration: none;
        line-height: 1.3;
        transition: background-color 0.15s ease;
    }

    .link-preview:hover,
    .link-preview:focus-visible {
        background: color-mix(in srgb, var(--bubble-fg, var(--color-text)) 8%, var(--bubble-bg, var(--color-bg-elevated)));
        text-decoration: none;
    }

    .preview-image {
        width: 100%;
        max-height: 190px;
        overflow: hidden;
        background: var(--bubble-chip-bg, var(--overlay-subtle));
    }

    .preview-image img {
        display: block;
        width: 100%;
        max-height: 190px;
        object-fit: cover;
    }

    .preview-body {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 7px 9px 8px;
        min-width: 0;
    }

    .preview-site {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 0.72em;
        font-weight: 600;
        opacity: 0.85;
        min-width: 0;
    }

    .preview-site span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .preview-favicon {
        width: 14px;
        height: 14px;
        flex-shrink: 0;
        border-radius: 3px;
    }

    .preview-title {
        font-size: 0.9em;
        font-weight: 600;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
    }

    .preview-description {
        font-size: 0.8em;
        opacity: 0.8;
        display: -webkit-box;
        -webkit-line-clamp: 3;
        line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
    }

    .preview-host {
        margin-top: 2px;
        font-size: 0.7em;
        opacity: 0.6;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    @media (max-width: 600px) {
        .preview-image,
        .preview-image img {
            max-height: 150px;
        }
    }
</style>
