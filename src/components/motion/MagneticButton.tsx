import { motion, useReducedMotion, useSpring } from 'framer-motion';
import type { PointerEvent, ReactNode } from 'react';

export function MagneticButton({ href, onClick, children }: { href?: string; onClick?: () => void; children: ReactNode }) {
  const x = useSpring(0);
  const y = useSpring(0);
  const reduced = useReducedMotion();
  const interaction = { className: 'circle-editorial-button', style: { x, y },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (reduced || event.pointerType !== 'mouse') return;
      const rect = event.currentTarget.getBoundingClientRect();
      x.set((event.clientX - rect.left - rect.width / 2) * 0.16);
      y.set((event.clientY - rect.top - rect.height / 2) * 0.16);
    }, onPointerLeave: () => { x.set(0); y.set(0); } };
  return href ? <motion.a {...interaction} href={href}>{children}</motion.a> :
    <motion.button {...interaction} type="button" onClick={onClick}>{children}</motion.button>;
}
