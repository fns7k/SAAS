import { useEffect } from 'react';
import type Lenis from 'lenis';

export function SmoothScroll({ touchAnchors = false }: { touchAnchors?: boolean }) {
  useEffect(() => {
    const preference = matchMedia(touchAnchors ? '(prefers-reduced-motion: no-preference)' :
      '(min-width: 701px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let lenis: Lenis | undefined;
    let revision = 0;
    const sync = () => {
      const current = ++revision;
      lenis?.destroy();
      lenis = undefined;
      if (!preference.matches) return;
      void Promise.all([import('lenis'), import('lenis/dist/lenis.css')]).then(([{default: Lenis}]) => {
        if (current === revision) lenis = new Lenis({
          autoRaf: true, anchors: true, syncTouch: false,
          smoothWheel: !matchMedia('(pointer: coarse)').matches,
        });
      }).catch(() => { /* Native scrolling remains available. */ });
    };
    sync();
    if (preference.addEventListener) preference.addEventListener('change', sync);
    else preference.addListener(sync);
    return () => {
      revision++;
      if (preference.removeEventListener) preference.removeEventListener('change', sync);
      else preference.removeListener(sync);
      lenis?.destroy();
    };
  }, [touchAnchors]);
  return null;
}
