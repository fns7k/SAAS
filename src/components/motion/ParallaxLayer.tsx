import { useRef, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

export function ParallaxLayer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['-5%', '5%']);
  const reduced = useReducedMotion();
  return <div ref={ref} className="relative h-full overflow-hidden"><motion.div className="absolute -inset-y-[8%] inset-x-0" style={{ y: reduced ? 0 : y }}>{children}</motion.div></div>;
}
