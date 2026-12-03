import { writable } from 'svelte/store';

export const windowHeight = writable(0);

if (typeof window !== 'undefined') {
  const vv = window.visualViewport;

  const update = () => {
    const vvHeight = vv && vv.scale === 1 ? vv.height : window.innerHeight;
    const height = Math.min(window.innerHeight, vvHeight);
    windowHeight.set(height);
    document.documentElement.style.setProperty(
      '--window-height',
      `${height}px`
    );
  };

  update();
  window.addEventListener('resize', update);
  vv?.addEventListener('resize', update);
  vv?.addEventListener('scroll', update);
}
