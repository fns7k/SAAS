import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SignalField } from '../canvas/SignalField';

const features = [
  ['Chat no site', 'Receba conversas diretamente nas páginas da sua empresa.', 'Site'],
  ['Base de conhecimento', 'Use documentos e catálogo como contexto para as respostas.', 'Contexto'],
  ['Central Humana', 'Acompanhe a fila e dê continuidade com o histórico da conversa.', 'Time'],
  ['WhatsApp Oficial', 'Reúna as conversas do WhatsApp e do chat web no painel.', 'Canal'],
] as const;

export function InteractiveShowcase() {
  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? selected;
  const reduced = useReducedMotion();
  const [name, copy, tag] = features[active];

  return <section id="vitrine" className="signal-platform">
    <div className="platform-head">
      <div><p className="editorial-kicker">A plataforma</p><h2>Um centro para<br />toda conversa.</h2></div>
      <p className="platform-note">Quatro canais, uma única conversa. A IA responde e a sua equipe assume quando precisa.</p>
    </div>
    <div className="platform-grid">
      <ol className="platform-list">
        {features.map(([label], index) => <li key={label}>
          <button type="button" aria-pressed={active === index} aria-controls="signal-detail"
            onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(index); }}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(index)}
            onBlur={() => setHovered(null)}
            onClick={() => { setHovered(null); setSelected(index); }}>
            <span className="idx">0{index + 1}</span><span>{label}</span><i aria-hidden="true" />
          </button>
        </li>)}
      </ol>
      <div className="platform-stage">
        <SignalField interactive active={active} className="platform-field" />
        <span className="stage-corner stage-tl" aria-hidden="true" />
        <span className="stage-corner stage-br" aria-hidden="true" />
        <span className="stage-label stage-label-tl">Receptor ativo</span>
        <span className="stage-label stage-label-br">Sinal 0{active + 1} / 04</span>
      </div>
      <div className="platform-detail" id="signal-detail" aria-live="polite">
        <motion.div key={active}
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}>
          <span className="detail-tag">{tag} · 0{active + 1}</span>
          <strong>{name}</strong>
          <p>{copy}</p>
        </motion.div>
      </div>
    </div>
  </section>;
}
