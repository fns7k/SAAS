import { RevealText } from '../motion/RevealText';

const images = [
  ['/editorial-forest.webp', 'Troncos de sequoias entre a névoa', 'Conversas em um só lugar'],
  ['/editorial-canopy.webp', 'Copas de árvores vistas à distância', 'Conhecimento que dá contexto'],
  ['/editorial-leaves.webp', 'Folhagem iluminada em verde', 'O toque humano no momento certo'],
  ['/editorial-trail.webp', 'Caminho entre árvores', 'Continuidade entre canais'],
];

export function EditorialGallery() {
  return <section id="galeria" className="editorial-gallery">
    <RevealText><p className="editorial-kicker">Perspectivas</p><h2>O que une<br />cada conversa.</h2></RevealText>
    <div className="editorial-grid">{images.map(([src,alt,caption], index) => <figure key={src}>
      <div className="overflow-hidden"><img src={src} alt={alt} width={1400} height={933} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-700 hover:scale-105" /></div>
      <figcaption><span>0{index + 1} / 04</span>{caption}</figcaption>
    </figure>)}</div>
  </section>;
}
