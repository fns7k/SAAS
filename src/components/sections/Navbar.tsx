import { MagneticButton } from '../motion/MagneticButton';

const links = [['historia', 'Visão'], ['vitrine', 'Plataforma'], ['galeria', 'Galeria']] as const;

export function Navbar({ active }: { active: string }) {
  return <header className="signal-nav">
    <a href="#inicio" className="signal-logo">Circle<span>.</span></a>
    <nav aria-label="Seções">{links.map(([id, label], index) =>
      <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}>
        <span aria-hidden="true">0{index + 1}</span>{label}
      </a>)}</nav>
    <MagneticButton href="/site">Conhecer a plataforma</MagneticButton>
  </header>;
}
