import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useInView, useReducedMotion, useScroll } from 'framer-motion';
import { RevealText } from '../motion/RevealText';

const Stage = lazy(() => import('../canvas/ProductStage3D'));
const features = [
  ['Chat no site', 'Receba conversas diretamente nas páginas da sua empresa.'],
  ['Base de conhecimento', 'Use documentos e catálogo como contexto para as respostas.'],
  ['Central Humana', 'Acompanhe a fila e dê continuidade com o histórico da conversa.'],
  ['WhatsApp Oficial', 'Reúna as conversas do WhatsApp e do chat web no painel.'],
] as const;

class StageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function InteractiveShowcase({ items = features }: { items?: readonly (readonly [string, string])[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const visible = useInView(stage);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<number | null>(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? selected;
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: stage });
  useEffect(() => {
    if (visible && typeof WebGL2RenderingContext !== 'undefined') setReady(true);
  }, [visible]);
  return <section id="vitrine" className="editorial-showcase px-5 py-24 text-center">
    <RevealText><p className="editorial-kicker">A plataforma</p><h2>Um centro para<br /> toda conversa.</h2></RevealText>
    <div ref={stage} className="editorial-stage">
      <div className="editorial-sculpture" aria-hidden="true"><i /><i /><i /></div>
      {ready && visible && <div className="absolute inset-0" aria-hidden="true"><StageBoundary><Suspense fallback={null}><Stage progress={scrollYProgress} reduced={Boolean(reduced)} /></Suspense></StageBoundary></div>}
      <div className="editorial-hotspots" aria-label="Diferenciais">{items.map(([label], index) =>
        <button key={label} type="button" aria-expanded={active === index} aria-controls="editorial-detail"
          onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(index); }}
          onPointerLeave={() => setHovered(null)}
          onClick={() => { setHovered(null); setSelected(current => current === index ? null : index); }}>{label}</button>)}</div>
      <div id="editorial-detail" className="editorial-detail" aria-live="polite">{active !== null && <><strong>{items[active][0]}</strong><p>{items[active][1]}</p></>}</div>
    </div>
  </section>;
}
