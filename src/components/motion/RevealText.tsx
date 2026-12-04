import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

export function RevealText({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return <motion.div initial={false} whileInView={reduced ? undefined : { y: [18, 0], opacity: [0.65, 1] }}
    viewport={{ once: true }} transition={{ duration: 0.65 }}>{children}</motion.div>;
}
