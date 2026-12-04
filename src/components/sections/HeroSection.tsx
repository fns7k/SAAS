import { motion, useReducedMotion } from 'framer-motion';
import { SignalField } from '../canvas/SignalField';

const EASE = [0.16, 1, 0.3, 1] as const;

export function HeroSection() {
  const reduced = useReducedMotion();
  const line = (delay: number) => reduced ? {} : {
    initial: { y: '112%' },
    animate: { y: 0 },
    transition: { duration: 1.1, ease: EASE, delay },
  };

  return <section id="inicio" className="signal-hero">
    <motion.div className="signal-hero-field"
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 1.6, ease: 'easeOut', delay: 0.1 }}>
      <SignalField />
    </motion.div>
    <div className="signal-hero-top" aria-hidden="true">
      <span>Circle Atendimento</span>
      <span>Escuta · Contexto · Presença</span>
      <span>Sinal 01 / 2026</span>
    </div>
    <h1 className="signal-hero-title">
      <span className="line"><motion.span {...line(0.18)}>O futuro</motion.span></span>
      <span className="line line-offset"><motion.span {...line(0.3)}><i>escuta</i><em>.</em></motion.span></span>
    </h1>
    <motion.div className="signal-hero-bottom"
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, ease: EASE, delay: 0.72 }}>
      <p>Inteligência para responder. Presença para entender.</p>
      <a className="signal-scroll" href="#historia"><span>Role para ouvir</span><i aria-hidden="true" /></a>
      <p className="signal-hero-meta">23°33′S · São Paulo</p>
    </motion.div>
  </section>;
}
