<script lang="ts">
    import { onMount, onDestroy, createEventDispatcher, tick } from 'svelte';
    import {
        Download, X, Play, Pause, Volume2, VolumeX, Maximize2, Minimize2,
        ChevronLeft, ChevronRight, Loader
    } from 'lucide-svelte';
    import type { VisualMedia } from '$lib/types/models';
    import { resolveMediaUrl, toAbsoluteMediaUrl } from '$lib/media-cache';
    import {
        formatDuration,
        formatFileSize,
        getMediaFileName,
        getMediaFileUrl,
        getMediaMimeType,
        getMediaThumbnailUrl,
        getMediaTypeName
    } from '$lib/utils/media';
    import { isAndroidTauri } from '$lib/utils/gallery';
    import { saveMediaToDownloads } from '$lib/utils/download';
    import {
        ALBUM_SWIPE_MS,
        MIN_SCALE,
        SWIPE_ASPECT_RATIO,
        SWIPE_ENGAGE_PX,
        clampOffset,
        clampScale,
        formatZoomPercent,
        scaleFromPinch,
        scaleFromWheel,
        shouldCommitSwipe,
        stepIndex,
        swipeDirection,
        wheelNavigationStep,
        wrapIndex,
        zoomTargetScale
    } from '$lib/utils/mediaViewer';
    import { mediaViewer } from '$lib/stores/mediaViewer';
    import { _ } from 'svelte-i18n';
    import Modal from '$lib/components/overlays/Modal.svelte';

    // Props
    export let open: boolean = false;
    export let media: VisualMedia | null = null;
    export let album: VisualMedia[] = [];
    export let index: number = 0;
    export let caption: string = '';

    // Event dispatcher
    const dispatch = createEventDispatcher<{ close: void; navigate: { index: number; media: VisualMedia } }>();

    const HANDLED_KEYS = new Set([
        'Escape', ' ', 'f', 'F', 'm', 'M',
        'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
        '+', '=', '-', '_', '0', 'Home', 'End'
    ]);
    const SEEK_STEP = 5;
    const TAP_GUARD_MS = 250;
    const SWIPE_SUPPRESS_PX = 12;
    const ALBUM_SWIPE_CLICK_GUARD_MS = 350;
    const ALBUM_EDGE_DAMP = 0.5;

    let isTop = false as boolean;

    // State
    let currentIndex = wrapIndex(index, album.length > 0 ? album.length : 1);
    let isVideoPlaying = false;
    let isMediaReady = false;
    let isVideoWaiting = false;
    let currentTime = 0;
    let duration = 0;
    let buffered = 0;
    let volume = 1;
    let isMuted = false;
    let isFullscreen = false;
    let isDragging = false;
    let showControls = true;
    let controlsTimeout: ReturnType<typeof setTimeout>;
    let fileUrl = '';
    let resolveToken = 0;
    let thumbs: string[] = [];
    let thumbsToken = 0;
    let filmstripElement: HTMLDivElement | null = null;
    let downloadSaving = false;
    let downloadNotice = '';
    let downloadNoticeError = false;
    let downloadNoticeTimer: ReturnType<typeof setTimeout> | undefined;

    let scale = MIN_SCALE;
    let offsetX = 0;
    let offsetY = 0;

    let isPanning = false;
    let didPan = false;
    let panStartX = 0;
    let panStartY = 0;
    let panStartOffsetX = 0;
    let panStartOffsetY = 0;
    let isPinching = false;
    let pinchStartDistance = 0;
    let pinchStartScale = MIN_SCALE;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartCount = 0;
    let touchMoved = false;
    let lastTapAt = 0;
    let wheelAccum = 0;

    let albumSwipeX = 0;
    let albumSwipeEngaged = false;
    let albumSwipeAnim = false;
    let albumSwipeVelX = 0;
    let albumSwipeLastX = 0;
    let albumSwipeLastT = 0;
    let albumSwipeTimer: ReturnType<typeof setTimeout> | undefined;
    let albumSwipeAnimTimer: ReturnType<typeof setTimeout> | undefined;
    let lastAlbumSwipeAt = 0;
    let touchActive = false;

    let edgeSwipeX = 0;
    let edgeSwipeY = 0;
    let edgeSwipeVelX = 0;
    let edgeSwipeLastX = 0;
    let edgeSwipeLastT = 0;

    // DOM refs
    let videoElement: HTMLVideoElement | undefined;
    let containerElement: HTMLDivElement | undefined;
    let stageElement: HTMLDivElement | undefined;
    let frameElement: HTMLDivElement;
    let progressSlider: HTMLInputElement | undefined;
    let volumeSlider: HTMLInputElement | undefined;

    // Computed values
    $: items = album.length > 0 ? album : (media ? [media] : []);
    $: safeIndex = wrapIndex(currentIndex, items.length);
    $: currentMedia = items.at(safeIndex) ?? media;
    $: hasAlbum = items.length > 1;
    $: fileType = getFileType(currentMedia);
    $: isImage = fileType === 'image' || fileType === 'gif';
    $: progress = duration > 0 ? (currentTime / duration) * 100 : 0;
    $: bufferedPercent = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;
    $: mediaLabel = currentMedia ? getMediaTypeName(currentMedia, $_) : '';
    $: mediaMeta = getMediaMeta(currentMedia);
    $: posterUrl = getPosterUrl(currentMedia);
    $: transformStyle = `translate(${offsetX + albumSwipeX}px, ${offsetY}px) scale(${scale})`;
    $: isZoomed = scale > MIN_SCALE;

    $: if (open && currentMedia) {
        void resolveViewerUrl(currentMedia);
    }

    $: if (open && album.length) {
        void resolveThumbnails(album);
    }

    $: if (open && safeIndex >= 0 && filmstripElement) {
        const strip = filmstripElement;
        const wanted = safeIndex;
        void tick().then(() => {
            if (wanted !== safeIndex) return;
            const active = strip.querySelector<HTMLElement>('.filmstrip-item.active');
            if (!active) return;
            strip.scrollLeft = Math.max(0, active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2);
        });
    }

    // Lifecycle hooks
    onMount(() => {
        window.addEventListener('keydown', handleKeydown);
        document.addEventListener('fullscreenchange', handleFullscreenChange);

        const blockOutsideEvents = () => {
            if (open) {
                document.body.style.userSelect = 'none';
                document.body.style.webkitUserSelect = 'none';
            }
        };

        const unblockOutsideEvents = () => {
            document.body.style.userSelect = '';
            document.body.style.webkitUserSelect = '';
        };

        const handleGlobalContextmenu = (e: MouseEvent) => {
            if (!open || !isTop) return;
            const target = e.target as Element | null;
            if (target?.closest('.media-image, .media-video')) return;
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            return false;
        };

        const handleGlobalKeydown = (e: KeyboardEvent) => {
            if (open && isTop && !HANDLED_KEYS.has(e.key)) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
            }
        };

        document.addEventListener('contextmenu', handleGlobalContextmenu, { capture: true, passive: false });
        document.addEventListener('keydown', handleGlobalKeydown, true);

        blockOutsideEvents();

        if (progressSlider) {
            updateProgressSliderBackground(progressSlider);
        }
        if (volumeSlider) {
            updateVolumeSliderBackground(volumeSlider);
        }

        return () => {
            window.removeEventListener('keydown', handleKeydown);
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            document.removeEventListener('contextmenu', handleGlobalContextmenu, { capture: true, passive: false } as any);
            document.removeEventListener('keydown', handleGlobalKeydown, true);
            unblockOutsideEvents();
            clearTimeout(controlsTimeout);
        };
    });

    onDestroy(() => {
        clearTimeout(controlsTimeout);
        clearTimeout(downloadNoticeTimer);
        if (albumSwipeTimer !== undefined) clearTimeout(albumSwipeTimer);
        if (albumSwipeAnimTimer !== undefined) clearTimeout(albumSwipeAnimTimer);
    });

    $: if (open) {
        document.body.style.userSelect = 'none';
        document.body.style.webkitUserSelect = 'none';
    } else {
        document.body.style.userSelect = '';
        document.body.style.webkitUserSelect = '';
    }

    // Navigation
    function goTo(next: number) {
        if (!hasAlbum) return;
        const target = wrapIndex(next, items.length);
        if (target === safeIndex) return;
        currentIndex = target;
        dispatch('navigate', { index: target, media: items[target] });
        resetView();
    }

    function goPrevious() {
        goTo(stepIndex(safeIndex, items.length, -1));
    }

    function goNext() {
        goTo(stepIndex(safeIndex, items.length, 1));
    }

    function resetView() {
        scale = MIN_SCALE;
        offsetX = 0;
        offsetY = 0;
        wheelAccum = 0;
        isPanning = false;
        isPinching = false;
        didPan = false;
        currentTime = 0;
        duration = 0;
        buffered = 0;
        isVideoPlaying = false;
        isMediaReady = false;
        isVideoWaiting = false;
        showControls = true;
        clearTimeout(controlsTimeout);
    }

    // Event handlers
    function close() {
        dispatch('close');
    }

    function showDownloadNotice(text: string, isError: boolean) {
        downloadNotice = text;
        downloadNoticeError = isError;
        clearTimeout(downloadNoticeTimer);
        downloadNoticeTimer = setTimeout(() => {
            downloadNotice = '';
        }, 3000);
    }

    async function handleDownload(event?: MouseEvent | KeyboardEvent | TouchEvent) {
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }

        if (!currentMedia || downloadSaving) return;
        const path = getMediaFileUrl(currentMedia);
        const fallbackUrl = fileUrl || toAbsoluteMediaUrl(path);

        if (isAndroidTauri()) {
            downloadSaving = true;
            try {
                let source = fileUrl;
                if (path && !source.startsWith('blob:')) {
                    try {
                        source = await resolveMediaUrl(path);
                    } catch {
                        source = fallbackUrl;
                    }
                }
                if (!source) source = fallbackUrl;
                await saveMediaToDownloads(
                    source,
                    getMediaFileName(currentMedia),
                    getMediaMimeType(currentMedia) ?? 'application/octet-stream'
                );
                showDownloadNotice($_('media.saved_to_downloads'), false);
            } catch (err) {
                console.error('MediaViewer: failed to save media', err);
                showDownloadNotice($_('media.download_failed'), true);
            } finally {
                downloadSaving = false;
            }
            return;
        }

        window.open(fallbackUrl, '_blank');
    }

    function handleStageClick(event: MouseEvent) {
        if (didPan) {
            didPan = false;
            return;
        }
        if (event.timeStamp - lastAlbumSwipeAt < ALBUM_SWIPE_CLICK_GUARD_MS) return;
        if (event.target === event.currentTarget) {
            close();
        }
    }

    function handleKeydown(event: KeyboardEvent) {
        if (!open) return;

        switch (event.key) {
            case ' ':
                if (fileType === 'video') {
                    event.preventDefault();
                    togglePlayPause();
                }
                break;
            case 'f':
            case 'F':
                if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    toggleFullscreen();
                }
                break;
            case 'm':
            case 'M':
                if (fileType === 'video') {
                    event.preventDefault();
                    toggleMute();
                }
                break;
            case 'ArrowRight':
                if (hasAlbum && !event.shiftKey) {
                    event.preventDefault();
                    goNext();
                } else if (fileType === 'video') {
                    event.preventDefault();
                    skip(SEEK_STEP);
                }
                break;
            case 'ArrowLeft':
                if (hasAlbum && !event.shiftKey) {
                    event.preventDefault();
                    goPrevious();
                } else if (fileType === 'video') {
                    event.preventDefault();
                    skip(-SEEK_STEP);
                }
                break;
            case '+':
            case '=':
                event.preventDefault();
                zoomBy(1.25);
                break;
            case '-':
            case '_':
                event.preventDefault();
                zoomBy(1 / 1.25);
                break;
            case '0':
                event.preventDefault();
                resetZoom();
                break;
            case 'Home':
                if (hasAlbum) {
                    event.preventDefault();
                    goTo(0);
                }
                break;
            case 'End':
                if (hasAlbum) {
                    event.preventDefault();
                    goTo(items.length - 1);
                }
                break;
        }
    }

    // Zoom and pan
    function applyScale(next: number) {
        scale = clampScale(next);
        if (scale === MIN_SCALE) {
            offsetX = 0;
            offsetY = 0;
            return;
        }
        clampOffsets();
    }

    function zoomBy(factor: number) {
        applyScale(scale * factor);
        hideControlsSoon();
    }

    function resetZoom() {
        scale = MIN_SCALE;
        offsetX = 0;
        offsetY = 0;
    }

    function zoomAround(pointX: number, pointY: number, deltaY: number) {
        const next = scaleFromWheel(scale, deltaY);
        if (next === scale) return;
        offsetX += pointX * (scale - next);
        offsetY += pointY * (scale - next);
        scale = next;
        if (scale === MIN_SCALE) {
            offsetX = 0;
            offsetY = 0;
            return;
        }
        clampOffsets();
    }

    function stagePoint(event: { clientX: number; clientY: number }): [number, number] {
        if (!stageElement) return [0, 0];
        const rect = stageElement.getBoundingClientRect();
        return [event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2];
    }

    function clampOffsets() {
        const picture = mediaBox();
        if (!picture || !stageElement) return;
        const viewportWidth = stageElement.clientWidth;
        const viewportHeight = stageElement.clientHeight;
        const contentWidth = picture.offsetWidth * scale;
        const contentHeight = picture.offsetHeight * scale;
        offsetX = clampOffset(offsetX, viewportWidth, contentWidth);
        offsetY = clampOffset(offsetY, viewportHeight, contentHeight);
    }

    function mediaBox(): HTMLElement | null {
        return (frameElement.firstElementChild as HTMLElement | null) ?? null;
    }

    function handleWheel(event: WheelEvent) {
        event.preventDefault();
        if (!isImage) return;

        const zooming = event.ctrlKey || event.metaKey || $mediaViewer.wheel === 'zoom';
        if (zooming) {
            wheelAccum = 0;
            const [x, y] = stagePoint(event);
            zoomAround(x, y, event.deltaY);
            hideControlsSoon();
            return;
        }

        const step = wheelNavigationStep(wheelAccum, event.deltaY);
        if (step === 0) {
            wheelAccum += event.deltaY;
            return;
        }
        wheelAccum = 0;
        if (step < 0) goPrevious();
        else goNext();
    }

    function handleDoubleClick(event: MouseEvent) {
        if (!isImage || !stageElement) return;
        if (!$mediaViewer.doubleClickZoom) {
            if (hasAlbum) {
                const rect = stageElement.getBoundingClientRect();
                const centre = rect.left + rect.width / 2;
                goTo(stepIndex(safeIndex, items.length, event.clientX > centre ? -1 : 1));
            }
            return;
        }

        event.preventDefault();
        if (scale > MIN_SCALE) {
            resetZoom();
            return;
        }

        const stage = event.currentTarget as HTMLElement;
        const picture = frameElement.querySelector('img');
        const targetScale = zoomTargetScale(
            picture?.naturalWidth ?? 0,
            picture?.naturalHeight ?? 0,
            stage.clientWidth,
            stage.clientHeight
        );
        if (targetScale <= MIN_SCALE) return;

        scale = targetScale;
        const [x, y] = stagePoint(event);
        offsetX = x * (1 - scale);
        offsetY = y * (1 - scale);
        clampOffsets();
    }

    function handlePointerDown(event: PointerEvent) {
        if (!isImage || isPinching) return;
        if (scale <= MIN_SCALE) return;
        if (event.target instanceof HTMLElement && event.target.closest('button, input, a')) return;

        isPanning = true;
        didPan = false;
        panStartX = event.clientX;
        panStartY = event.clientY;
        panStartOffsetX = offsetX;
        panStartOffsetY = offsetY;
        edgeSwipeX = 0;
        edgeSwipeY = 0;
        edgeSwipeVelX = 0;
        edgeSwipeLastX = event.clientX;
        edgeSwipeLastT = event.timeStamp;
        resetAlbumSwipe();
        (event.currentTarget as Element).setPointerCapture(event.pointerId);
    }

    function handlePointerMove(event: PointerEvent) {
        if (!isPanning) return;
        const dx = event.clientX - panStartX;
        const dy = event.clientY - panStartY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didPan = true;
        offsetX = panStartOffsetX + dx;
        offsetY = panStartOffsetY + dy;
        clampOffsets();

        const picture = mediaBox();
        if (picture && stageElement) {
            const viewportWidth = stageElement.clientWidth;
            const viewportHeight = stageElement.clientHeight;
            const contentWidth = picture.offsetWidth * scale;
            const contentHeight = picture.offsetHeight * scale;
            const desiredX = panStartOffsetX + dx;
            const desiredY = panStartOffsetY + dy;
            edgeSwipeX = desiredX - clampOffset(desiredX, viewportWidth, contentWidth);
            edgeSwipeY = desiredY - clampOffset(desiredY, viewportHeight, contentHeight);
            const now = event.timeStamp;
            const dt = now - edgeSwipeLastT;
            if (dt > 0) {
                edgeSwipeVelX = edgeSwipeVelX * 0.7 + ((event.clientX - edgeSwipeLastX) / dt) * 0.3;
            }
            edgeSwipeLastX = event.clientX;
            edgeSwipeLastT = now;
            albumSwipeX = edgeSwipeX * ALBUM_EDGE_DAMP;
        }
    }

    function handlePointerUp() {
        if (isPanning) {
            const width = stageElement?.clientWidth || window.innerWidth;
            const horizontal = Math.abs(edgeSwipeX) > Math.abs(edgeSwipeY) * SWIPE_ASPECT_RATIO;
            if (hasAlbum && horizontal && shouldCommitSwipe(edgeSwipeX, edgeSwipeVelX, width)) {
                commitAlbumSwipe(edgeSwipeX > 0 ? -1 : 1);
            } else if (albumSwipeX !== 0) {
                albumSwipeAnim = true;
                albumSwipeX = 0;
                scheduleAlbumSwipeAnimOff();
            }
            edgeSwipeX = 0;
            edgeSwipeY = 0;
            edgeSwipeVelX = 0;
        }
        isPanning = false;
    }

    function touchDistance(touches: TouchList): number {
        const [a, b] = [touches[0], touches[1]];
        return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    }

    function resetAlbumSwipe() {
        if (albumSwipeTimer !== undefined) {
            clearTimeout(albumSwipeTimer);
            albumSwipeTimer = undefined;
        }
        if (albumSwipeAnimTimer !== undefined) {
            clearTimeout(albumSwipeAnimTimer);
            albumSwipeAnimTimer = undefined;
        }
        albumSwipeX = 0;
        albumSwipeEngaged = false;
        albumSwipeAnim = false;
        albumSwipeVelX = 0;
    }

    function scheduleAlbumSwipeAnimOff() {
        if (albumSwipeAnimTimer !== undefined) clearTimeout(albumSwipeAnimTimer);
        albumSwipeAnimTimer = setTimeout(() => {
            albumSwipeAnimTimer = undefined;
            albumSwipeAnim = false;
        }, ALBUM_SWIPE_MS + 40);
    }

    function handleTouchStart(event: TouchEvent) {
        touchStartCount = event.touches.length;
        touchActive = true;

        if (event.touches.length >= 2) {
            isPinching = true;
            isPanning = false;
            didPan = false;
            pinchStartDistance = touchDistance(event.touches);
            pinchStartScale = scale;
            resetAlbumSwipe();
            return;
        }

        if (event.touches.length === 1) {
            touchStartX = event.touches[0].clientX;
            touchStartY = event.touches[0].clientY;
            touchMoved = false;
            resetAlbumSwipe();
            albumSwipeLastX = touchStartX;
            albumSwipeLastT = event.timeStamp;
        }
    }

    function handleTouchMove(event: TouchEvent) {
        if (!touchActive) return;
        if (isPinching) {
            if (event.touches.length >= 2) {
                applyScale(scaleFromPinch(scale, pinchStartScale, pinchStartDistance, touchDistance(event.touches)));
            }
            return;
        }

        if (event.touches.length === 1) {
            const x = event.touches[0].clientX;
            const y = event.touches[0].clientY;
            const dx = x - touchStartX;
            const dy = y - touchStartY;
            if (Math.abs(dx) > SWIPE_SUPPRESS_PX || Math.abs(dy) > SWIPE_SUPPRESS_PX) touchMoved = true;

            if (!albumSwipeEngaged && hasAlbum && scale <= MIN_SCALE
                && Math.abs(dx) > SWIPE_ENGAGE_PX
                && Math.abs(dx) > Math.abs(dy) * SWIPE_ASPECT_RATIO) {
                albumSwipeEngaged = true;
            }

            if (albumSwipeEngaged) {
                const now = event.timeStamp;
                const dt = now - albumSwipeLastT;
                if (dt > 0) {
                    albumSwipeVelX = albumSwipeVelX * 0.7 + ((x - albumSwipeLastX) / dt) * 0.3;
                }
                albumSwipeLastX = x;
                albumSwipeLastT = now;
                albumSwipeX = dx;
                if (event.cancelable) event.preventDefault();
            }
        }
    }

    function handleTouchEnd(event: TouchEvent) {
        const wasActive = touchActive;
        if (event.touches.length === 0) {
            touchActive = false;
            touchStartCount = 0;
        }

        if (isPinching) {
            if (event.touches.length < 2) {
                isPinching = false;
                const remaining = event.touches.item(0);
                if (remaining) {
                    touchStartX = remaining.clientX;
                    touchStartY = remaining.clientY;
                    touchMoved = false;
                    albumSwipeLastX = touchStartX;
                    albumSwipeLastT = event.timeStamp;
                }
            }
            return;
        }

        if (touchStartCount > 1) {
            touchStartCount = event.touches.length;
            return;
        }

        if (!wasActive) return;

        const touch = event.changedTouches.item(0);
        if (touch) {
            const dx = touch.clientX - touchStartX;
            const dy = touch.clientY - touchStartY;

            if (albumSwipeEngaged) {
                lastAlbumSwipeAt = event.timeStamp;
                albumSwipeEngaged = false;
                const width = stageElement?.clientWidth || window.innerWidth;
                const stillHorizontal = Math.abs(dx) > Math.abs(dy) * SWIPE_ASPECT_RATIO;
                if (hasAlbum && stillHorizontal
                    && shouldCommitSwipe(dx, albumSwipeVelX, width)) {
                    commitAlbumSwipe(dx > 0 ? -1 : 1);
                } else {
                    settleAlbumSwipeBack();
                }
                albumSwipeVelX = 0;
            } else {
                const direction = scale <= MIN_SCALE ? swipeDirection(dx, dy) : 0;

                if (direction !== 0 && hasAlbum) {
                    albumSwipeX = dx;
                    commitAlbumSwipe(direction);
                } else if (!touchMoved && isImage) {
                    handleTap(event.timeStamp);
                }
            }
        }

        if (event.touches.length === 0) touchStartCount = 0;
    }

    function commitAlbumSwipe(step: -1 | 1) {
        const width = stageElement?.clientWidth || window.innerWidth;
        const exitSign = albumSwipeX < 0 ? -1 : 1;
        albumSwipeAnim = true;
        albumSwipeX = exitSign * width;
        albumSwipeTimer = setTimeout(() => {
            albumSwipeTimer = undefined;
            goTo(stepIndex(safeIndex, items.length, step));
            albumSwipeAnim = false;
            albumSwipeX = -exitSign * width;
            void tick().then(() => {
                albumSwipeAnim = true;
                albumSwipeX = 0;
                scheduleAlbumSwipeAnimOff();
            });
        }, ALBUM_SWIPE_MS);
    }

    function settleAlbumSwipeBack() {
        albumSwipeAnim = true;
        albumSwipeX = 0;
        scheduleAlbumSwipeAnimOff();
    }

    function handleTap(timeStamp: number) {
        if (timeStamp - lastTapAt < TAP_GUARD_MS) return;
        lastTapAt = timeStamp;
        showControls = !showControls;
        clearTimeout(controlsTimeout);
    }

    // Video player
    function togglePlayPause() {
        if (!videoElement) return;

        if (videoElement.paused) {
            videoElement.play();
            isVideoPlaying = true;
        } else {
            videoElement.pause();
            isVideoPlaying = false;
        }
        resetControlsTimer();
    }

    function toggleMute() {
        if (!videoElement) return;

        isMuted = !isMuted;
        videoElement.muted = isMuted;
        if (!isMuted) {
            videoElement.volume = volume;
        }
        if (volumeSlider) {
            volumeSlider.value = isMuted ? '0' : (volume * 100).toString();
            updateVolumeSliderBackground(volumeSlider);
        }
        resetControlsTimer();
    }

    function handleVolumeChange(e: Event) {
        const target = e.target as HTMLInputElement;
        volume = parseFloat(target.value) / 100;
        if (videoElement) {
            videoElement.volume = volume;
            if (volume > 0 && isMuted) {
                isMuted = false;
                videoElement.muted = false;
            }
        }
        updateVolumeSliderBackground(target);
    }

    function handleSeek(e: Event) {
        const target = e.target as HTMLInputElement;
        const value = parseFloat(target.value);
        if (videoElement) {
            videoElement.currentTime = (value / 100) * duration;
        }
        updateProgressSliderBackground(target);
    }

    function handleTimeUpdate() {
        if (!videoElement) return;

        currentTime = videoElement.currentTime;
        duration = videoElement.duration || 0;
        updateBuffered();

        if (progressSlider && !isDragging) {
            const newProgress = duration > 0 ? (currentTime / duration) * 100 : 0;
            progressSlider.value = newProgress.toString();
            updateProgressSliderBackground(progressSlider);
        }
    }

    function updateBuffered() {
        if (!videoElement) return;
        try {
            const ranges = videoElement.buffered;
            buffered = ranges.length ? ranges.end(ranges.length - 1) : 0;
        } catch {
            buffered = 0;
        }
    }

    function handleVideoClick() {
        if (fileType === 'video') {
            togglePlayPause();
        }
    }

    function toggleFullscreen() {
        if (!containerElement) return;

        if (!document.fullscreenElement) {
            containerElement.requestFullscreen();
            isFullscreen = true;
        } else {
            document.exitFullscreen();
            isFullscreen = false;
        }
    }

    function handleFullscreenChange() {
        isFullscreen = !!document.fullscreenElement;
    }

    function handleMediaReady() {
        isMediaReady = true;
        isVideoWaiting = false;
        if (videoElement) {
            duration = videoElement.duration || duration;
            videoElement.volume = volume;
            videoElement.muted = isMuted;
        }
    }

    function resetControlsTimer() {
        showControls = true;
        clearTimeout(controlsTimeout);
        controlsTimeout = setTimeout(() => {
            if (isVideoPlaying && !isPanning) {
                showControls = false;
            }
        }, 3000);
    }

    function hideControlsSoon() {
        showControls = true;
        clearTimeout(controlsTimeout);
        controlsTimeout = setTimeout(() => {
            showControls = false;
        }, 2500);
    }

    function handleMouseMove() {
        if (fileType === 'video') {
            resetControlsTimer();
        } else if (isZoomed) {
            showControls = true;
            hideControlsSoon();
        }
    }

    function skip(seconds: number) {
        if (!videoElement) return;

        videoElement.currentTime = Math.max(0, Math.min(videoElement.currentTime + seconds, duration));
        resetControlsTimer();
    }

    // Utility functions
    async function resolveViewerUrl(current: VisualMedia) {
        const token = ++resolveToken;
        const path = getMediaFileUrl(current);
        if (!path) {
            if (token === resolveToken) fileUrl = '';
            return;
        }

        const absolute = toAbsoluteMediaUrl(path);
        if (token === resolveToken) fileUrl = absolute;

        try {
            const resolved = await resolveMediaUrl(path);
            if (token === resolveToken) fileUrl = resolved;
        } catch (err) {
            console.warn('MediaViewer: failed to resolve cached media', err);
            if (token === resolveToken) fileUrl = absolute;
        }
    }

    async function resolveThumbnails(list: VisualMedia[]) {
        const token = ++thumbsToken;
        const resolved = await Promise.all(
            list.map(async (item) => {
                const source = getThumbnailSource(item);
                if (!source) return '';
                const absolute = toAbsoluteMediaUrl(source);
                try {
                    return await resolveMediaUrl(source);
                } catch {
                    return absolute;
                }
            })
        );
        if (token === thumbsToken) thumbs = resolved;
    }

    function getThumbnailSource(item: VisualMedia): string | null {
        const thumbnail = getMediaThumbnailUrl(item);
        if (thumbnail) return thumbnail;
        if (item.type === 'Video') return null;
        return getMediaFileUrl(item) || null;
    }

    function getPosterUrl(item: VisualMedia | null): string {
        const thumbnail = item ? getMediaThumbnailUrl(item) : null;
        return thumbnail ? toAbsoluteMediaUrl(thumbnail) : '';
    }

    function getFileType(item: VisualMedia | null): 'image' | 'gif' | 'video' {
        if (!item) return 'image';
        switch (item.type) {
            case 'Gif': return 'gif';
            case 'Video': return 'video';
            default: return 'image';
        }
    }

    function getMediaMeta(item: VisualMedia | null): string {
        if (!item) return '';
        const parts: string[] = [];

        if (item.width && item.height) {
            parts.push(`${item.width} × ${item.height}`);
        }

        if (item.type === 'Video' && item.duration) {
            parts.push(formatDuration(item.duration));
        }

        const size = item.type === 'Sticker' ? 0 : item.file_size;
        if (size) parts.push(formatFileSize(size));

        return parts.join(' • ');
    }

    function formatTime(seconds: number): string {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    function updateVolumeSliderBackground(slider: HTMLInputElement) {
        const value = parseFloat(slider.value);
        const percentage = (value / parseFloat(slider.max)) * 100;
        slider.style.background = `linear-gradient(to right, var(--on-media-text) 0%, var(--on-media-text) ${percentage}%, var(--on-media-border) ${percentage}%, var(--on-media-border) 100%)`;
    }

    function updateProgressSliderBackground(slider: HTMLInputElement) {
        const value = parseFloat(slider.value);
        const percentage = (value / parseFloat(slider.max)) * 100;
        const clampedPercentage = Math.min(100, Math.max(0, percentage));
        slider.style.background = `linear-gradient(to right, var(--color-accent) 0%, var(--color-accent) ${clampedPercentage}%, var(--on-media-border) ${clampedPercentage}%, var(--on-media-border) 100%)`;
    }
</script>

{#if open}
<Modal
    {open}
    variant="bare"
    ariaLabel={$_('media_viewer.media_viewer')}
    bind:isTop
    on:close={close}
>
<div
    class="media-viewer-backdrop"
    role="presentation"
    bind:this={containerElement}
    on:mousemove={handleMouseMove}
    on:mouseleave={() => showControls = true}
>
    <div class="viewer-top no-text-select" class:hidden={!showControls}>
        <button
            class="control-button"
            on:click={close}
            aria-label={$_('common.close')}
        >
            <X size={24} />
        </button>

        <div class="viewer-info">
            {#if hasAlbum}
                <span class="counter">{safeIndex + 1} / {items.length}</span>
            {/if}
            <span class="file-name">{mediaLabel}</span>
            {#if mediaMeta}
                <span class="file-size">{mediaMeta}</span>
            {/if}
        </div>

        <button
            class="control-button"
            on:click={handleDownload}
            aria-label={$_('common.download')}
            disabled={downloadSaving}
        >
            <Download size={24} />
        </button>
    </div>

    {#if downloadNotice}
        <div class="download-notice" class:error={downloadNoticeError} role="status">
            {downloadNotice}
        </div>
    {/if}

    <div class="viewer-body">
        {#if hasAlbum}
            <button
                class="nav-button prev"
                on:click={goPrevious}
                aria-label={$_('media_viewer.previous')}
            >
                <ChevronLeft size={28} />
            </button>
        {/if}

        <div
            class="stage"
            role="presentation"
            bind:this={stageElement}
            class:grabbing={isPanning}
            on:wheel={handleWheel}
            on:dblclick={handleDoubleClick}
            on:pointerdown={handlePointerDown}
            on:pointermove={handlePointerMove}
            on:pointerup={handlePointerUp}
            on:pointercancel={handlePointerUp}
            on:touchstart={handleTouchStart}
            on:touchmove={handleTouchMove}
            on:touchend={handleTouchEnd}
            on:touchcancel={handleTouchEnd}
            on:click={handleStageClick}
        >
            <div
                class="media-frame"
                class:album-swipe-anim={albumSwipeAnim}
                bind:this={frameElement}
                style:transform={transformStyle}
            >
                {#key safeIndex}
                    {#if isImage}
                        <img
                            src={fileUrl}
                            alt={mediaLabel}
                            class="media-image"
                            loading="eager"
                            draggable="false"
                            on:load={handleMediaReady}
                        />
                        {#if !isMediaReady}
                            <div class="media-spinner" aria-hidden="true">
                                <Loader size={40} class="spinner-icon" />
                            </div>
                        {/if}
                    {:else if fileType === 'video'}
                        <div class="video-wrapper" role="presentation" on:click={handleVideoClick}>
                            <video
                                bind:this={videoElement}
                                src={fileUrl}
                                poster={posterUrl}
                                class="media-video"
                                preload="metadata"
                                playsinline
                                on:timeupdate={handleTimeUpdate}
                                on:loadedmetadata={handleMediaReady}
                                on:loadeddata={handleMediaReady}
                                on:progress={updateBuffered}
                                on:play={() => { isVideoPlaying = true; resetControlsTimer(); }}
                                on:pause={() => { isVideoPlaying = false; resetControlsTimer(); }}
                                on:ended={() => isVideoPlaying = false}
                                on:waiting={() => isVideoWaiting = true}
                                on:playing={() => { isVideoWaiting = false; isMediaReady = true; }}
                            >
                                <track kind="captions" />
                                {$_('media_viewer.browser_not_support_video')}
                            </video>

                            {#if !isMediaReady || isVideoWaiting}
                                <div class="media-spinner" aria-hidden="true">
                                    <Loader size={40} class="spinner-icon" />
                                </div>
                            {:else if !isVideoPlaying}
                                <button
                                    class="big-play"
                                    on:click|stopPropagation={togglePlayPause}
                                    aria-label={$_('media_viewer.play')}
                                >
                                    <Play size={32} />
                                </button>
                            {/if}

                            {#if showControls}
                                <div class="video-controls-overlay" role="presentation" on:click|stopPropagation>
                                    <div class="progress-track">
                                        <input
                                            type="range"
                                            class="progress-slider"
                                            bind:this={progressSlider}
                                            value={progress}
                                            min="0"
                                            max="100"
                                            step="0.1"
                                            on:input={handleSeek}
                                            on:mousedown={() => isDragging = true}
                                            on:mouseup={() => isDragging = false}
                                            on:touchstart|stopPropagation={() => isDragging = true}
                                            on:touchend={() => isDragging = false}
                                            aria-label={$_('media_viewer.video_progress')}
                                        />
                                        {#if bufferedPercent > 0}
                                            <span class="buffered-bar" style={`width: ${bufferedPercent}%;`}></span>
                                        {/if}
                                    </div>

                                    <div class="video-controls">
                                        <button
                                            class="video-control-button"
                                            on:click|stopPropagation={togglePlayPause}
                                            aria-label={isVideoPlaying ? $_('media_viewer.pause') : $_('media_viewer.play')}
                                        >
                                            {#if isVideoPlaying}
                                                <Pause size={20} />
                                            {:else}
                                                <Play size={20} />
                                            {/if}
                                        </button>

                                        <div class="time-display no-text-select">
                                            {formatTime(currentTime)} / {formatTime(duration)}
                                        </div>

                                        <div class="volume-controls">
                                            <button
                                                class="video-control-button"
                                                on:click|stopPropagation={toggleMute}
                                                aria-label={isMuted ? $_('media_viewer.unmute') : $_('media_viewer.mute')}
                                            >
                                                {#if isMuted || volume === 0}
                                                    <VolumeX size={20} />
                                                {:else}
                                                    <Volume2 size={20} />
                                                {/if}
                                            </button>
                                            <input
                                                type="range"
                                                class="volume-slider"
                                                bind:this={volumeSlider}
                                                value={isMuted ? 0 : volume * 100}
                                                min="0"
                                                max="100"
                                                step="1"
                                                on:input={handleVolumeChange}
                                                aria-label={$_('media_viewer.volume')}
                                            />
                                        </div>

                                        <button
                                            class="video-control-button"
                                            on:click|stopPropagation={toggleFullscreen}
                                            aria-label={isFullscreen ? $_('media_viewer.exit_fullscreen') : $_('media_viewer.fullscreen')}
                                        >
                                            {#if isFullscreen}
                                                <Minimize2 size={20} />
                                            {:else}
                                                <Maximize2 size={20} />
                                            {/if}
                                        </button>
                                    </div>
                                </div>
                            {/if}
                        </div>
                    {/if}
                {/key}
            </div>

            {#if isImage && isZoomed}
                <div class="zoom-badge no-text-select">{formatZoomPercent(scale)}</div>
            {/if}

            {#if fileType === 'gif'}
                <div class="gif-badge no-text-select">GIF</div>
            {/if}
        </div>

        {#if hasAlbum}
            <button
                class="nav-button next"
                on:click={goNext}
                aria-label={$_('media_viewer.next')}
            >
                <ChevronRight size={28} />
            </button>
        {/if}
    </div>

    <div class="viewer-bottom">
        {#if caption}
            <div class="viewer-caption">{caption}</div>
        {/if}

        {#if hasAlbum}
            <div
                class="filmstrip no-text-select"
                bind:this={filmstripElement}
                role="tablist"
                aria-label={$_('media_viewer.album')}
            >
                {#each items as item, i (i)}
                    <button
                        class="filmstrip-item"
                        class:active={i === safeIndex}
                        role="tab"
                        aria-selected={i === safeIndex}
                        aria-label={`${$_('media_viewer.item')} ${i + 1}`}
                        on:click={() => goTo(i)}
                    >
                        {#if thumbs[i]}
                            {#if item.type === 'Video'}
                                <span class="filmstrip-play"><Play size={12} /></span>
                            {/if}
                            <img src={thumbs[i]} alt="" loading="lazy" draggable="false" />
                        {:else}
                            <span class="filmstrip-placeholder">{i + 1}</span>
                        {/if}
                    </button>
                {/each}
            </div>
        {/if}
    </div>
</div>
</Modal>
{/if}

<style lang="scss">
    .media-viewer-backdrop {
        position: relative;
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .viewer-top {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 16px 20px;
        flex-shrink: 0;
        transition: opacity 0.25s ease;
    }

    .viewer-top.hidden {
        opacity: 0;
        pointer-events: none;
    }

    .download-notice {
        position: absolute;
        top: 72px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 30;
        padding: 8px 16px;
        border-radius: 999px;
        background: var(--scrim-strong);
        color: var(--on-media-text);
        font-size: 0.85rem;
        pointer-events: none;
    }

    .download-notice.error {
        color: var(--color-danger);
    }

    .viewer-info {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
        color: var(--on-media-text);
        font-size: 0.85rem;
        padding: 8px 14px;
        background: var(--scrim);
        border-radius: 8px;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
    }

    .counter {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
    }

    .file-name {
        font-weight: 500;
    }

    .file-size {
        color: var(--on-media-text-muted);
    }

    .viewer-body {
        flex: 1;
        min-height: 0;
        display: flex;
        align-items: stretch;
        justify-content: center;
        position: relative;
    }

    .control-button {
        position: absolute;
        border: none;
        border-radius: var(--radius-sm);
        background: var(--scrim);
        color: var(--on-media-text);
        width: 48px;
        height: 48px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.2s ease;
        flex-shrink: 0;
    }

    .viewer-top > .control-button {
        position: static;
    }

    .control-button:hover {
        background: var(--scrim-strong);
    }

    .nav-button {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        z-index: 5;
        width: 48px;
        height: 64px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 10px;
        background: var(--scrim);
        color: var(--on-media-text);
        cursor: pointer;
        transition: background-color 0.2s ease, opacity 0.2s ease;
    }

    .nav-button:hover {
        background: var(--scrim-strong);
    }

    .nav-button.prev {
        left: 12px;
    }

    .nav-button.next {
        right: 12px;
    }

    .stage {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
        overflow: hidden;
        touch-action: none;
        cursor: default;
    }

    .stage.grabbing {
        cursor: grabbing;
    }

    .media-frame {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
        transform-origin: center center;
        will-change: transform;
    }

    .media-frame > * {
        pointer-events: auto;
    }

    .media-frame.album-swipe-anim {
        transition: transform 0.26s cubic-bezier(0.32, 0.72, 0, 1);
    }

    .media-image {
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
        border-radius: 8px;
        box-shadow: 0 10px 30px var(--shadow-color);
        user-select: none;
        -webkit-user-drag: none;
    }

    .video-wrapper {
        position: relative;
        max-width: 100%;
        max-height: 100%;
        cursor: pointer;
    }

    .media-video {
        max-width: 100%;
        max-height: 100%;
        border-radius: 8px;
        box-shadow: 0 10px 30px var(--shadow-color);
        background: black;
    }

    .media-spinner {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--on-media-text);
        pointer-events: none;
    }

    :global(.media-spinner .spinner-icon) {
        animation: viewer-spin 1s linear infinite;
    }

    @keyframes viewer-spin {
        to {
            transform: rotate(360deg);
        }
    }

    .big-play {
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 72px;
        height: 72px;
        border-radius: 50%;
        border: none;
        background: var(--scrim-strong);
        color: var(--on-media-text);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 0.2s ease, transform 0.2s ease;
        z-index: 3;
    }

    .big-play:hover {
        background: var(--scrim);
        transform: translate(-50%, -50%) scale(1.05);
    }

    .video-controls-overlay {
        position: absolute;
        bottom: 0;
        left: 0;
        right: 0;
        background: linear-gradient(to top, var(--scrim-strong), transparent);
        padding: 16px 16px 12px;
        border-radius: 0 0 8px 8px;
        opacity: 1;
        transition: opacity 0.3s ease;
        z-index: 4;
    }

    .progress-track {
        position: relative;
        display: flex;
        align-items: center;
        height: 20px;
        margin-bottom: 4px;
    }

    .progress-slider {
        position: relative;
        z-index: 1;
        width: 100%;
        height: 4px;
        -webkit-appearance: none;
        appearance: none;
        background: var(--on-media-border);
        border-radius: 2px;
        outline: none;
        cursor: pointer;
        margin: 0;
    }

    .progress-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--color-accent);
        cursor: pointer;
        border: 2px solid var(--on-media-text);
        box-shadow: 0 2px 4px var(--shadow-color);
    }

    .progress-slider::-moz-range-thumb {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--color-accent);
        cursor: pointer;
        border: 2px solid var(--on-media-text);
        box-shadow: 0 2px 4px var(--shadow-color);
        border: none;
    }

    .buffered-bar {
        position: absolute;
        left: 0;
        top: 50%;
        transform: translateY(-50%);
        height: 4px;
        border-radius: 2px;
        background: var(--on-media-overlay-hover);
        pointer-events: none;
        z-index: 0;
    }

    .video-controls {
        display: flex;
        align-items: center;
        gap: 15px;
        width: 100%;
    }

    .video-control-button {
        background: none;
        border: none;
        color: var(--on-media-text);
        cursor: pointer;
        padding: 8px;
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background-color 0.2s ease;
        flex-shrink: 0;
    }

    .video-control-button:hover {
        background: var(--on-media-overlay);
    }

    .time-display {
        color: var(--on-media-text);
        font-family: monospace;
        font-size: 0.9rem;
        min-width: 100px;
        text-align: center;
    }

    .volume-controls {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 120px;
    }

    .volume-slider {
        width: 80px;
        height: 4px;
        -webkit-appearance: none;
        appearance: none;
        background: var(--on-media-border);
        border-radius: 2px;
        outline: none;
        cursor: pointer;
        transition: background 0.2s ease;
    }

    .volume-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: var(--on-media-text);
        cursor: pointer;
        border: 1px solid var(--on-media-border);
        box-shadow: 0 1px 3px var(--shadow-color);
        transition: transform 0.1s ease;
    }

    .volume-slider::-webkit-slider-thumb:hover {
        transform: scale(1.2);
    }

    .volume-slider::-moz-range-thumb {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: var(--on-media-text);
        cursor: pointer;
        border: 1px solid var(--on-media-border);
        box-shadow: 0 1px 3px var(--shadow-color);
        transition: transform 0.1s ease;
    }

    .volume-slider::-moz-range-thumb:hover {
        transform: scale(1.2);
    }

    .zoom-badge {
        position: absolute;
        top: 12px;
        right: 12px;
        padding: 4px 10px;
        border-radius: 12px;
        background: var(--scrim);
        color: var(--on-media-text);
        font-size: 0.8rem;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
    }

    .viewer-bottom {
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 12px 20px 16px;
        max-width: 100%;
    }

    .viewer-caption {
        max-width: min(680px, 92vw);
        max-height: 22vh;
        overflow-y: auto;
        padding: 10px 16px;
        border-radius: 10px;
        background: var(--scrim);
        color: var(--on-media-text);
        font-size: 0.9rem;
        line-height: 1.4;
        text-align: center;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
    }

    .filmstrip {
        position: relative;
        display: flex;
        align-items: center;
        gap: 8px;
        max-width: min(720px, 92vw);
        overflow-x: auto;
        overflow-y: hidden;
        padding: 4px;
        scrollbar-width: thin;
    }

    .filmstrip-item {
        position: relative;
        flex: 0 0 auto;
        width: 64px;
        height: 64px;
        padding: 0;
        border: 2px solid transparent;
        border-radius: 8px;
        overflow: hidden;
        background: var(--on-media-subtle);
        cursor: pointer;
        opacity: 0.55;
        transition: opacity 0.2s ease, border-color 0.2s ease;
    }

    .filmstrip-item:hover {
        opacity: 0.85;
    }

    .filmstrip-item.active {
        opacity: 1;
        border-color: var(--color-accent);
    }

    .filmstrip-item img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        pointer-events: none;
    }

    .filmstrip-placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        color: var(--on-media-text-muted);
        font-size: 0.85rem;
    }

    .filmstrip-play {
        position: absolute;
        bottom: 4px;
        right: 4px;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--scrim-strong);
        color: var(--on-media-text);
    }

    .gif-badge {
        position: absolute;
        top: 10px;
        left: 10px;
        background: var(--scrim-strong);
        color: var(--on-media-text);
        padding: 4px 8px;
        border-radius: 4px;
        font-size: 0.8rem;
        font-weight: 600;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
    }

    :global(video::-webkit-media-controls) {
        display: none !important;
    }

    @media (max-width: 768px) {
        .control-button {
            width: 40px;
            height: 40px;
        }

        .viewer-top {
            padding: 12px;
        }

        .viewer-bottom {
            padding: 8px 12px 12px;
        }

        .viewer-caption {
            max-height: 18vh;
        }

        .media-image,
        .media-video {
            max-width: 100%;
        }

        .nav-button {
            width: 40px;
            height: 56px;
        }

        .nav-button.prev {
            left: 6px;
        }

        .nav-button.next {
            right: 6px;
        }

        .video-controls {
            gap: 10px;
        }

        .time-display {
            min-width: 80px;
            font-size: 0.8rem;
        }

        .volume-controls {
            min-width: 100px;
        }

        .volume-slider {
            width: 60px;
        }

        .filmstrip-item {
            width: 52px;
            height: 52px;
        }
    }

    @media (max-width: 480px) {
        .viewer-info {
            font-size: 0.78rem;
            padding: 6px 10px;
            gap: 6px;
        }

        .volume-slider {
            display: none;
        }

        .filmstrip-item {
            width: 44px;
            height: 44px;
        }
    }
</style>