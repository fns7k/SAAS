import { useEffect, useState } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from 'framer-motion';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css';
import { SmoothScroll } from './components/motion/SmoothScroll';
import { CursorRing } from './components/motion/CursorRing';
import { SectionRail } from './components/motion/SectionRail';
import { Navbar } from './components/sections/Navbar';
import { HeroSection } from './components/sections/HeroSection';
import { StorytellingSection } from './components/sections/StorytellingSection';
import { InteractiveShowcase } from './components/sections/InteractiveShowcase';
import { EditorialGallery } from './components/sections/EditorialGallery';
import { ImmersiveFooter } from './components/sections/ImmersiveFooter';
import './editorial.css';

export default function EditorialApp() {
  const [active, setActive] = useState('inicio');
  const [inHero, setInHero] = useState(true);
  const { scrollY, scrollYProgress } = useScroll();
  const reduced = useReducedMotion();
  useMotionValueEvent(scrollY, 'change', value => setInHero(value < window.innerHeight * 0.55));

  useEffect(() => {
    document.title = 'O futuro escuta · Circle Atendimento';
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      const current = entries.filter(entry => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (current) setActive(current.target.id);
    }, { rootMargin: '-36% 0px -56% 0px' });
    document.querySelectorAll('.circle-editorial main > section').forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return <div className="circle-editorial">
    <a className="signal-skip" href="#conteudo">Ir para o conteúdo</a>
    <CursorRing />
    <SmoothScroll />
    <Navbar active={active} />
    {!reduced && <motion.div className="editorial-progress" style={{ scaleX: scrollYProgress }} />}
    <SectionRail active={active} dimmed={inHero} />
    <main id="conteudo" tabIndex={-1}>
      <HeroSection /><StorytellingSection /><InteractiveShowcase /><EditorialGallery />
    </main>
    <ImmersiveFooter />
  </div>;
}
