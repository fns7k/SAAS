import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ParallaxLayer } from '../motion/ParallaxLayer';

const chapters = ['Toda conversa começa com alguém que precisa ser ouvido.', 'O conhecimento da sua empresa dá contexto à resposta.', 'Quando a conversa pede cuidado, sua equipe assume.'];

function Chapter({ text, index, progress }: { text: string; index: number; progress: ReturnType<typeof useScroll>['scrollYProgress'] }) {
  const start = index / 3;
  const opacity = useTransform(progress, [start, start + 0.06, start + 0.27, start + 1 / 3], [index === 0 ? 1 : 0, 1, 1, index === 2 ? 1 : 0]);
  return <motion.p style={{ opacity }} className="absolute inset-0 grid place-items-center text-center" aria-hidden="true">{text}</motion.p>;
}

export function StorytellingSection() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  return <section id="historia" ref={ref} className={reduced ? 'editorial-story is-static' : 'editorial-story'}>
    <div className="editorial-story-frame">
      <div className="absolute inset-0 opacity-40"><ParallaxLayer><img className="h-full w-full object-cover" src="/editorial-canopy.webp" alt="" loading="lazy" /></ParallaxLayer></div>
      <div className="editorial-story-copy"><h2 className="editorial-kicker">A arte de ouvir</h2>
        <div className={reduced ? 'editorial-chapters' : 'editorial-chapters relative'}>
          {reduced ? chapters.map(text => <p key={text}>{text}</p>) : <><ul className="sr-only">{chapters.map(text => <li key={text}>{text}</li>)}</ul>{chapters.map((text,index) => <Chapter key={text} text={text} index={index} progress={scrollYProgress} />)}</>}
        </div>
      </div>
    </div>
  </section>;
}
