import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { RevealText } from '../motion/RevealText';

const steps = [
  ['Captação omnichannel', 'O widget do site carrega sob demanda. O WhatsApp Cloud API conecta o número da empresa à mesma operação.'],
  ['IA com conhecimento próprio', 'A IA consulta documentos e catálogo via RAG. Cada empresa acompanha sua franquia e seus créditos.'],
  ['Central Humana', 'Quando o caso exige intervenção, a equipe assume com histórico, fila e espaço para notas internas.'],
  ['Governança e integração', 'Permissões, trilha de auditoria e recursos de LGPD por empresa, com API e webhooks para conectar outros sistemas.'],
];

export function MatrixStory() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start center', 'end center'] });
  const rotate = useTransform(scrollYProgress, [0, 1], [0, 90]);

  return <section id="como-funciona" className="cd-site-section matrix-story" tabIndex={-1}>
    <RevealText><p className="cd-site-kicker">Como funciona</p><h2>Da primeira mensagem<br /> à trilha de auditoria.</h2></RevealText>
    <div ref={ref} className="matrix-story-grid">
      <div className="matrix-story-visual" aria-hidden="true">
        <motion.div className="matrix-orbit" style={{ rotate: reduced ? 0 : rotate }}><i /><i /><i /></motion.div>
        {!reduced && <motion.div className="matrix-story-progress" style={{ scaleX: scrollYProgress }} />}
      </div>
      <ol>{steps.map(([title, description], index) => <li key={title}>
        <RevealText><span className="cd-site-kicker">0{index + 1}</span><h3>{title}</h3><p>{description}</p></RevealText>
      </li>)}</ol>
    </div>
  </section>;
}
