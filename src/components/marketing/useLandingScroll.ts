import { useEffect, useRef, type MouseEvent } from 'react';
import { gsap } from 'gsap';

const scrollKeys = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);

export function useLandingScroll() {
  const cancelScroll = useRef<(() => void) | undefined>(undefined);

  useEffect(() => () => cancelScroll.current?.(), []);

  return (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    const hash = link?.getAttribute('href');
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (!hash || !target || !event.currentTarget.contains(target)) return;

    cancelScroll.current?.();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;

    event.preventDefault();
    if (location.hash !== hash) history.pushState(null, '', hash);

    const start = window.scrollY;
    const offset = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const end = Math.max(0, Math.min(maxScroll, start + target.getBoundingClientRect().top - offset));
    const distance = Math.abs(end - start);
    if (distance < 2) {
      target.focus({ preventScroll: true });
      return;
    }

    const listeners = new AbortController();
    const position = { top: start };
    const animation = gsap.to(position, {
      top: end,
      duration: gsap.utils.clamp(0.45, 0.95, 0.36 + distance * 0.00022),
      ease: 'power2.inOut',
      // The numeric overload works in older Chromium, Safari and embedded webviews.
      onUpdate: () => window.scrollTo(0, position.top),
      onComplete: () => {
        listeners.abort();
        cancelScroll.current = undefined;
        target.focus({ preventScroll: true });
      },
    });
    const cancel = () => {
      animation.kill();
      listeners.abort();
      if (typeof motion.removeEventListener === 'function') {
        motion.removeEventListener('change', cancel);
      } else {
        motion.removeListener(cancel);
      }
      cancelScroll.current = undefined;
    };

    cancelScroll.current = cancel;
    const options = { passive: true, signal: listeners.signal };
    window.addEventListener('wheel', cancel, options);
    window.addEventListener('touchstart', cancel, options);
    window.addEventListener('popstate', cancel, options);
    window.addEventListener('keydown', event => {
      if (scrollKeys.has(event.key)) cancel();
    }, options);
    if (typeof motion.addEventListener === 'function') {
      motion.addEventListener('change', cancel, options);
    } else {
      motion.addListener(cancel);
    }
  };
}
