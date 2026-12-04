import { MagneticButton } from '../motion/MagneticButton';

export function Navbar({ active }: { active: string }) {
  return <header className="editorial-nav">
    <a href="#inicio" className="editorial-logo">Circle<span>.</span></a>
    <nav aria-label="Seções">{[['historia','Visão'], ['vitrine','Plataforma'], ['galeria','Galeria']].map(([id,label]) =>
      <a key={id} href={'#' + id} aria-current={active === id ? 'location' : undefined}>{label}</a>)}</nav>
    <MagneticButton href="/site">Conhecer a plataforma</MagneticButton>
  </header>;
}
