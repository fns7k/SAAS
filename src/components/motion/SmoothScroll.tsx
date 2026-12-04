import { useEffect } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

export function SmoothScroll() {
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    let lenis: Lenis | undefined;
    const sync = () => {
      lenis?.destroy();
      lenis = preference.matches ? undefined : new Lenis({ autoRaf: true, anchors: true });
    };
    sync();
    preference.addEventListener('change', sync);
    return () => { preference.removeEventListener('change', sync); lenis?.destroy(); };
  }, []);
  return null;
}
