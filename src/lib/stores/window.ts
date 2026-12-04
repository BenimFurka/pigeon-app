import { writable } from 'svelte/store';

export const windowHeight = writable(0);

if (typeof window !== 'undefined') {
  const vv = window.visualViewport;
  const isAndroidTauri =
    /Android/i.test(navigator.userAgent) && '__TAURI_INTERNALS__' in window;

  let keyboardInset = 0;
  let baseHeight = 0;

  const update = () => {
    const vvHeight = vv && vv.scale === 1 ? vv.height : window.innerHeight;
    const current = Math.min(window.innerHeight, vvHeight);

    if (keyboardInset <= 0) {
      baseHeight = Math.max(baseHeight, current);
    }

    const height =
      keyboardInset > 0 && baseHeight > 0
        ? Math.min(current, Math.max(0, baseHeight - keyboardInset))
        : current;

    windowHeight.set(height);
    document.documentElement.style.setProperty(
      '--window-height',
      `${height}px`
    );
  };

  const setKeyboardInset = (height: number) => {
    keyboardInset = Math.max(0, height || 0);
    update();
  };

  window.addEventListener('pigeon:ime-inset', (event) => {
    const detail = (event as CustomEvent<{ height?: number }>).detail as
      | { height?: number }
      | undefined;
    setKeyboardInset(detail?.height ?? 0);
  });

  update();
  window.addEventListener('resize', update);
  vv?.addEventListener('resize', update);
  vv?.addEventListener('scroll', update);

  if (isAndroidTauri) {
    void (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const res = await invoke<{ height?: number } | null>(
          'plugin:keyboard|get_keyboard_height'
        );
        if (typeof res?.height === 'number') {
          setKeyboardInset(res.height);
        }
      } catch {
      }
    })();
  }
}
