import { useEffect, useRef } from 'react';
import { useReducedMotion, useScroll } from 'framer-motion';
import { ParallaxLayer } from '../motion/ParallaxLayer';

const chapters = [
  { n: '01', tag: 'Escuta', text: 'Toda conversa começa com alguém que precisa ser ouvido.' },
  { n: '02', tag: 'Contexto', text: 'O conhecimento da sua empresa dá contexto à resposta.' },
  { n: '03', tag: 'Presença', text: 'Quando a conversa pede cuidado, sua equipe assume.' },
] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function StorytellingSection() {
  const ref = useRef<HTMLElement>(null);
  const chapterRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const indexRefs = useRef<(HTMLDivElement | null)[]>([]);
  const trackRef = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });

  useEffect(() => {
    if (reduced) return;
    const apply = (progress: number) => {
      chapters.forEach((_, index) => {
        const start = index / 3;
        const end = Math.min(1, start + 1 / 3 + 0.02);
        const fadeIn = index === 0 ? 1 : clamp((progress - start) / 0.05);
        const fadeOut = index === 2 ? 1 : 1 - clamp((progress - (start + 0.28)) / Math.max(0.001, end - (start + 0.28)));
        const opacity = Math.min(fadeIn, fadeOut);
        const chapter = chapterRefs.current[index];
        if (chapter) {
          chapter.style.opacity = opacity.toFixed(3);
          chapter.style.transform = `translateY(${((1 - fadeIn) * 36 - (1 - fadeOut) * 36).toFixed(1)}px)`;
        }
        const item = indexRefs.current[index];
        if (item) item.style.opacity = String(progress >= start - 0.1 && progress <= end + 0.14 ? 1 : 0.25);
      });
      if (trackRef.current) trackRef.current.style.transform = `scaleY(${progress.toFixed(4)})`;
    };
    apply(scrollYProgress.get());
    return scrollYProgress.on('change', apply);
  }, [reduced, scrollYProgress]);

  return <section id="historia" ref={ref} className={reduced ? 'editorial-story is-static' : 'editorial-story'}>
    <div className="story-frame">
      <div className="story-media" aria-hidden="true">
        <ParallaxLayer><img src="/editorial-canopy.webp" alt="" width={1400} height={933} loading="lazy" decoding="async" /></ParallaxLayer>
      </div>
      <div className="story-grid">
        <aside className="story-index" aria-hidden="true">
          {chapters.map((chapter, index) => <div key={chapter.n} ref={element => { indexRefs.current[index] = element; }}
            style={reduced ? undefined : { opacity: 0.25 }}>
            <b>{chapter.n}</b><span>{chapter.tag}</span>
          </div>)}
          {!reduced && <div className="story-track"><span ref={trackRef} style={{ transform: 'scaleY(0)' }} /></div>}
        </aside>
        <div className="story-copy">
          <p className="editorial-kicker">A arte de ouvir</p>
          <div className="story-chapters">
            <ul className="sr-only">{chapters.map(chapter => <li key={chapter.n}>{chapter.text}</li>)}</ul>
            {chapters.map((chapter, index) => <p key={chapter.n} className="story-chapter"
              ref={element => { chapterRefs.current[index] = element; }}
              style={reduced || index === 0 ? undefined : { opacity: 0 }}>{chapter.text}</p>)}
          </div>
        </div>
      </div>
      <p className="story-side" aria-hidden="true">Manifesto — 2026</p>
    </div>
  </section>;
}
