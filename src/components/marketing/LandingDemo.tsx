import { useState, type RefObject } from 'react';
import { Bot, MessageSquare, Send, Users } from 'lucide-react';

const examples = [
  {
    id: 'chat', label: 'Chat no site', Icon: MessageSquare, status: 'Resposta automática',
    question: 'Como acompanho meu pedido?',
    answer: 'Você pode acompanhar pela área de pedidos. Posso explicar onde encontrar o status.',
  },
  {
    id: 'whatsapp', label: 'WhatsApp', Icon: Send, status: 'Mensagem pelo WhatsApp',
    question: 'Vocês atendem por aqui também?',
    answer: 'Sim, sua mensagem chega à mesma central de atendimento.',
  },
  {
    id: 'equipe', label: 'Equipe', Icon: Users, status: 'Uma pessoa assumiu a conversa',
    question: 'Prefiro falar com uma pessoa.',
    answer: 'O suporte recebeu a conversa com o histórico e pode continuar por aqui.',
  },
] as const;

type ExampleId = (typeof examples)[number]['id'];

export function LandingDemo({
  mockup,
  tenantName = 'Central Humana',
  accentColor = '#1D4ED8',
}: {
  mockup: RefObject<HTMLDivElement | null>;
  tenantName?: string;
  accentColor?: string;
}) {
  const [selected, setSelected] = useState<ExampleId>();
  const example = examples.find(item => item.id === selected) ?? examples[0];
  const ResponseIcon = example.id === 'equipe' ? Users : Bot;

  return <div className="cd-hero-scene" id="demonstracao" tabIndex={-1}>
    <div className="cd-scene-halo" aria-hidden="true" />
    <div className="cd-scene-tilt">
      <div className="cd-mockup" ref={mockup}>
        <div className="cd-mockup-top">
          <i/><i/><i/>
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accentColor }} aria-hidden="true" />
          <b>{tenantName}</b>
          <span className="cd-demo-label">Prévia interativa</span>
        </div>
        <div className="cd-demo-options" role="group" aria-label="Escolher cenário da demonstração">
          {examples.map(({id,label,Icon}) => <button key={id} type="button"
            aria-pressed={example.id === id} onClick={() => { if (example.id !== id) setSelected(id); }}>
            <Icon size={14} aria-hidden="true"/>{label}
          </button>)}
        </div>
        <div className="cd-demo-panel" aria-live="polite" aria-atomic="true">
          <div key={example.id} className={selected ? 'cd-demo-transition' : undefined}>
            <div className="cd-demo-status"><span style={{ backgroundColor: accentColor }} aria-hidden="true"/>{example.status}</div>
            <div className="cd-demo-question">{example.question}</div>
            <div className="cd-chat-card"><ResponseIcon size={17} style={{ color: accentColor }} aria-hidden="true"/><span>{example.answer}</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
