import { useEffect, useRef } from 'react';

export function CursorRing() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const el = ref.current;
    if (!el || !fine.matches || reduced.matches) return;

    document.documentElement.classList.add('signal-cursor-on');
    el.classList.add('is-hidden');
    let x = innerWidth / 2;
    let y = innerHeight / 2;
    let tx = x;
    let ty = y;
    let frame = 0;

    const paint = () => {
      x += (tx - x) * 0.18;
      y += (ty - y) * 0.18;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      frame = requestAnimationFrame(paint);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      tx = event.clientX;
      ty = event.clientY;
      el.classList.remove('is-hidden');
    };
    const over = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      el.classList.toggle('is-link', Boolean(target?.closest('a, button')));
    };
    const leave = () => el.classList.add('is-hidden');

    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerover', over, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    frame = requestAnimationFrame(paint);

    return () => {
      document.documentElement.classList.remove('signal-cursor-on');
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerover', over);
      document.documentElement.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={ref} className="signal-cursor" aria-hidden="true"><i /><b /></div>;
}
