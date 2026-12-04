import { useEffect, useState } from 'react';
import { motion, useReducedMotion, useScroll } from 'framer-motion';
import '@fontsource/cormorant-garamond/latin-400.css';
import { SmoothScroll } from './components/motion/SmoothScroll';
import { Navbar } from './components/sections/Navbar';
import { HeroSection } from './components/sections/HeroSection';
import { StorytellingSection } from './components/sections/StorytellingSection';
import { InteractiveShowcase } from './components/sections/InteractiveShowcase';
import { EditorialGallery } from './components/sections/EditorialGallery';
import { ImmersiveFooter } from './components/sections/ImmersiveFooter';
import './editorial.css';

export default function EditorialApp() {
  const [active, setActive] = useState('');
  const { scrollYProgress } = useScroll();
  const reduced = useReducedMotion();
  useEffect(() => {
    document.title = 'O futuro escuta · Circle Atendimento';
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      const current = entries.find(entry => entry.isIntersecting);
      if (current) setActive(current.target.id);
    }, { rootMargin: '-36% 0px -56% 0px' });
    document.querySelectorAll('.circle-editorial main > section').forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  return <div className="circle-editorial">
    <SmoothScroll /><Navbar active={active} />
    {!reduced && <motion.div className="editorial-progress" style={{ scaleX: scrollYProgress }} />}
    <main><HeroSection /><StorytellingSection /><InteractiveShowcase /><EditorialGallery /></main>
    <ImmersiveFooter />
  </div>;
}
