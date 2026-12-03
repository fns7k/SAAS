import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Bot, MessageSquare, Send, Users } from 'lucide-react';
import { gsap } from 'gsap';

const examples = [
  {
    id: 'chat', label: 'Chat no site', Icon: MessageSquare, status: 'IA com base de conhecimento',
    question: 'Como acompanho meu pedido?',
    answer: 'Você pode acompanhar pela área de pedidos. Posso explicar onde encontrar o status.',
  },
  {
    id: 'whatsapp', label: 'WhatsApp', Icon: Send, status: 'Mensagem pelo WhatsApp',
    question: 'Vocês atendem por aqui também?',
    answer: 'Sim, sua mensagem chega à mesma central de atendimento.',
  },
  {
    id: 'equipe', label: 'Equipe', Icon: Users, status: 'Transferência para o suporte',
    question: 'Prefiro falar com uma pessoa.',
    answer: 'O suporte recebeu a conversa com o histórico e pode continuar por aqui.',
  },
] as const;

type ExampleId = (typeof examples)[number]['id'];

export function LandingDemo({ mockup }: { mockup: RefObject<HTMLDivElement | null> }) {
  const [selected, setSelected] = useState<ExampleId>();
  const panel = useRef<HTMLDivElement>(null);
  const example = examples.find(item => item.id === selected) ?? examples[0];
  const ResponseIcon = example.id === 'equipe' ? Users : Bot;

  useLayoutEffect(() => {
    const element = panel.current;
    if (!selected || !element) return;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const select = gsap.utils.selector(element);
      const timeline = gsap.timeline({defaults: {ease: 'power3.out', clearProps: 'opacity,transform'}});
      timeline.from(select('.cd-demo-status'), {opacity: 0, duration: 0.22}, 0)
        .from(select('.cd-demo-question'), {opacity: 0, x: -14, duration: 0.34}, 0.05);
      if (selected === 'whatsapp') {
        timeline.from(select('.cd-chat-card'), {opacity: 0, scale: 0.88, duration: 0.44, ease: 'back.out(1.6)'}, 0.18);
      } else {
        timeline.from(select('.cd-chat-card'), {opacity: 0, x: 18, duration: 0.42}, 0.18);
      }
    });
    return () => media.revert();
  }, [selected]);

  return <div className="cd-hero-scene" id="demonstracao" tabIndex={-1}>
    <div className="cd-scene-halo" aria-hidden="true" />
    <div className="cd-scene-tilt">
      <div className="cd-mockup" ref={mockup}>
        <div className="cd-mockup-top">
          <i/><i/><i/><b>Central Humana</b><span className="cd-demo-label">Prévia interativa</span>
        </div>
        <div className="cd-demo-options" role="group" aria-label="Escolher cenário da demonstração">
          {examples.map(({id,label,Icon}) => <button key={id} type="button"
            aria-pressed={example.id === id} onClick={() => { if (example.id !== id) setSelected(id); }}>
            <Icon size={14} aria-hidden="true"/>{label}
          </button>)}
        </div>
        <div className="cd-demo-panel" ref={panel} aria-live="polite" aria-atomic="true">
          <div key={example.id}>
            <div className="cd-demo-status"><span aria-hidden="true"/>{example.status}</div>
            <div className="cd-demo-question">{example.question}</div>
            <div className="cd-chat-card"><ResponseIcon size={17} aria-hidden="true"/><span>{example.answer}</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
