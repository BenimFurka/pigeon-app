import { readable } from 'svelte/store';

function isPageActive(): boolean {
    if (typeof document === 'undefined') return true;
    return document.hasFocus() && !document.hidden;
}

export const pageActive = readable(isPageActive(), (set) => {
    if (typeof document === 'undefined') return;

    const update = () => set(isPageActive());

    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    window.addEventListener('blur', update);
    update();

    return () => {
        document.removeEventListener('visibilitychange', update);
        window.removeEventListener('focus', update);
        window.removeEventListener('blur', update);
    };
});
