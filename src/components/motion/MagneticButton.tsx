import { motion, useReducedMotion, useSpring } from 'framer-motion';
import type { ReactNode } from 'react';

export function MagneticButton({ href, children }: { href: string; children: ReactNode }) {
  const x = useSpring(0);
  const y = useSpring(0);
  const reduced = useReducedMotion();
  return <motion.a className="circle-editorial-button" href={href} style={{ x, y }}
    onPointerMove={event => {
      if (reduced || event.pointerType !== 'mouse') return;
      const rect = event.currentTarget.getBoundingClientRect();
      x.set((event.clientX - rect.left - rect.width / 2) * 0.16);
      y.set((event.clientY - rect.top - rect.height / 2) * 0.16);
    }} onPointerLeave={() => { x.set(0); y.set(0); }}>{children}</motion.a>;
}
