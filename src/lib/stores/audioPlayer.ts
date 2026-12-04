import { writable } from 'svelte/store';
import type { AudioMedia, VoiceMedia } from '$lib/types/models';
import { resolveMediaUrl } from '$lib/media-cache';
import { describeError } from '$lib/errors';

export type AudioPlaybackState = {
  media: (AudioMedia | VoiceMedia) | null;
  blobUrl: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isLoading: boolean;
  error: string | null;
};

function createAudioPlayerStore() {
  const { subscribe, update } = writable<AudioPlaybackState>({
    media: null,
    blobUrl: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 0.7,
    isLoading: false,
    error: null,
  });

  let audioElement: HTMLAudioElement | null = null;
  let progressInterval: ReturnType<typeof setInterval> | null = null;

  function initAudioElement() {
    if (audioElement) {
      audioElement.pause();
      audioElement.src = '';
      audioElement = null;
    }
    const el = new Audio();
    audioElement = el;
    el.volume = getVolume();
    el.addEventListener('loadedmetadata', () => {
      update((state) => ({ ...state, duration: el.duration, isLoading: false }));
    });
    el.addEventListener('ended', () => stop());
    el.addEventListener('timeupdate', () => {
      update((state) => ({ ...state, currentTime: el.currentTime }));
    });
  }

  function getVolume(): number {
    let volume = 0.7;
    update((state) => {
      volume = state.volume;
      return state;
    });
    return volume;
  }

  async function load(media: AudioMedia | VoiceMedia) {
    stop();
    initAudioElement();
    update((state) => ({ ...state, isLoading: true, error: null, media }));

    try {
      const blobUrl = await resolveMediaUrl(media.file_url);
      const el = audioElement;
      if (!el) return;
      el.src = blobUrl;
      el.load();

      update((state) => ({
        ...state,
        blobUrl,
        isLoading: false,
        currentTime: 0,
        duration: 0,
        isPlaying: false,
      }));
    } catch (err) {
      update((state) => ({
        ...state,
        isLoading: false,
        error: describeError(err),
      }));
    }
  }

  function play() {
    if (!audioElement || !audioElement.src) return;
    void audioElement.play();
    update((state) => ({ ...state, isPlaying: true }));
    startProgressInterval();
  }

  function pause() {
    if (!audioElement) return;
    audioElement.pause();
    update((state) => ({ ...state, isPlaying: false }));
    stopProgressInterval();
  }

  function stop() {
    if (audioElement) {
      audioElement.pause();
      audioElement.currentTime = 0;
    }
    stopProgressInterval();
    update((state) => ({
      ...state,
      media: null,
      blobUrl: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      isLoading: false,
      error: null,
    }));
  }

  function seekTo(seconds: number) {
    const el = audioElement;
    if (el && el.duration) {
      el.currentTime = Math.min(Math.max(0, seconds), el.duration);
      update((state) => ({ ...state, currentTime: el.currentTime }));
    }
  }

  function setVolume(vol: number) {
    const newVol = Math.min(1, Math.max(0, vol));
    if (audioElement) audioElement.volume = newVol;
    update((state) => ({ ...state, volume: newVol }));
  }

  function startProgressInterval() {
    if (progressInterval) clearInterval(progressInterval);
    progressInterval = setInterval(() => {
      const el = audioElement;
      if (el) {
        update((state) => ({ ...state, currentTime: el.currentTime }));
      }
    }, 200);
  }

  function stopProgressInterval() {
    if (progressInterval) {
      clearInterval(progressInterval);
      progressInterval = null;
    }
  }

  async function playMedia(media: AudioMedia | VoiceMedia) {
    await load(media);
    play();
  }

  function toggle() {
    if (!audioElement || !audioElement.src) return;
    if (audioElement.paused) {
      play();
    } else {
      pause();
    }
  }

  return {
    subscribe,
    load,
    play,
    playMedia,
    pause,
    toggle,
    stop,
    seekTo,
    setVolume,
  };
}

export const audioPlayer = createAudioPlayerStore();
