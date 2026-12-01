import { useEffect, useRef, type MouseEvent } from 'react';

const scrollKeys = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);

export function useLandingScroll() {
  const cancelScroll = useRef<(() => void) | undefined>(undefined);

  useEffect(() => () => cancelScroll.current?.(), []);

  return (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    const hash = link?.getAttribute('href');
    const section = hash ? document.getElementById(hash.slice(1)) : null;
    if (!hash || !section || !event.currentTarget.contains(section)) return;
    const target = section;

    cancelScroll.current?.();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;

    event.preventDefault();
    if (location.hash !== hash) history.pushState(null, '', hash);

    const start = window.scrollY;
    const offset = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const end = Math.max(0, Math.min(maxScroll, start + section.getBoundingClientRect().top - offset));
    const distance = end - start;
    if (Math.abs(distance) < 2) {
      section.focus({ preventScroll: true });
      return;
    }

    const duration = Math.min(1200, Math.max(560, 380 + Math.abs(distance) * 0.26));
    const listeners = new AbortController();
    let frame = 0;
    let started: number | undefined;

    function cancel() {
      cancelAnimationFrame(frame);
      listeners.abort();
      cancelScroll.current = undefined;
    }

    function tick(now: number) {
      started ??= now;
      const progress = Math.min(1, (now - started) / duration);
      const eased = (1 - Math.cos(Math.PI * progress)) / 2;
      window.scrollTo({ top: start + distance * eased, behavior: 'instant' });
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        cancel();
        target.focus({ preventScroll: true });
      }
    }

    cancelScroll.current = cancel;
    const options = { passive: true, signal: listeners.signal };
    window.addEventListener('wheel', cancel, options);
    window.addEventListener('touchstart', cancel, options);
    window.addEventListener('popstate', cancel, options);
    window.addEventListener('keydown', event => {
      if (scrollKeys.has(event.key)) cancel();
    }, options);
    motion.addEventListener('change', cancel, options);
    frame = requestAnimationFrame(tick);
  };
}
