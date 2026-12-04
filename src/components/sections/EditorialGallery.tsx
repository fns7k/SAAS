import { ParallaxLayer } from '../motion/ParallaxLayer';

const images = [
  ['/editorial-forest.webp', 'Troncos de sequoias entre a névoa', 'Conversas em um só lugar'],
  ['/editorial-canopy.webp', 'Copas de árvores vistas à distância', 'Conhecimento que dá contexto'],
  ['/editorial-leaves.webp', 'Folhagem iluminada em verde', 'O toque humano no momento certo'],
  ['/editorial-trail.webp', 'Caminho entre árvores', 'Continuidade entre canais'],
];

export function EditorialGallery() {
  return <section id="galeria" className="stills">
    <header>
      <div><p className="editorial-kicker">Perspectivas</p><h2>O que une<br />cada conversa.</h2></div>
      <p className="stills-note">Quatro stills · Mata Atlântica</p>
    </header>
    <div className="stills-grid">{images.map(([src, alt, caption], index) => <figure key={src} className={`still still-${index + 1}`}>
      <div className="still-media">
        <ParallaxLayer><img src={src} alt={alt} width={1400} height={933} loading="lazy" decoding="async" /></ParallaxLayer>
        <span className="still-num" aria-hidden="true">0{index + 1}</span>
      </div>
      <figcaption><span>Still 0{index + 1}</span><p>{caption}</p></figcaption>
    </figure>)}</div>
  </section>;
}
