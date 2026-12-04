import { useState } from 'react';
import { ArrowDown, Blocks, Bot, Building2, Check, Code2, Globe2, Headphones, MessageSquare } from 'lucide-react';
import { RevealText } from '../motion/RevealText';
import { MobileArchitectureStage } from './MobileArchitectureStage';

const views = [
  { title: 'Ambientes por empresa', icon: Blocks, description: 'Cada empresa trabalha com sua própria equipe, base de conhecimento e franquia de IA.',
    steps: [{ name: 'Empresa A', detail: 'Equipe e base de conhecimento próprias', icon: Building2 }, { name: 'Empresa B', detail: 'Operação independente', icon: Building2 }], conclusion: 'Dados isolados por empresa' },
  { title: 'White-Label', icon: Globe2, description: 'A identidade da empresa aparece desde a página de acesso até o chat que seus clientes usam.',
    steps: [{ name: 'Acesso da equipe', detail: 'Marca, endereço e tela de entrada', icon: Globe2 }, { name: 'Widget no site', detail: 'Logo, cores e textos próprios', icon: MessageSquare }], conclusion: 'Domínio próprio conforme o plano' },
  { title: 'IA e Central Humana', icon: Bot, description: 'A IA usa documentos e catálogo para responder. Quando é preciso, a equipe recebe a conversa com o histórico.',
    steps: [{ name: 'Resposta com contexto', detail: 'Documentos e catálogo da empresa', icon: Bot }, { name: 'Atendimento humano', detail: 'Fila, histórico e notas internas', icon: Headphones }], conclusion: 'Créditos de IA por empresa' },
  { title: 'Integrações e API', icon: Code2, description: 'Conecte os canais de atendimento e compartilhe eventos com outras ferramentas da operação.',
    steps: [{ name: 'Canais conectados', detail: 'Chat no site e WhatsApp Cloud API', icon: MessageSquare }, { name: 'Integração com sistemas', detail: 'API e webhooks assinados', icon: Code2 }], conclusion: 'Configuração e credenciais por empresa' },
] as const;

export function MatrixArchitecture() {
  const [selected, setSelected] = useState(0);
  const current = views[selected];

  return <section id="recursos" className="cd-site-section matrix-architecture" tabIndex={-1}>
    <RevealText><p className="cd-site-kicker">Arquitetura</p><h2>Por dentro da plataforma.</h2></RevealText>
    <MobileArchitectureStage />
    <div className="matrix-architecture-grid">
      <div className="matrix-architecture-options" role="group" aria-label="Áreas da plataforma">
        {views.map(({ title, icon: Icon }, index) => <button key={title} type="button"
          aria-pressed={selected === index} aria-controls="matrix-architecture-panel" onClick={() => setSelected(index)}>
          <Icon size={19} aria-hidden="true" /><span>{title}</span>
        </button>)}
      </div>
      <div id="matrix-architecture-panel" className="matrix-architecture-panel" aria-live="polite">
        <div key={current.title} className="matrix-architecture-copy"><h3>{current.title}</h3><p>{current.description}</p></div>
        <div className="matrix-flow">
          {current.steps.map(({name, detail, icon: Icon}, index) => <div className="matrix-flow-item" key={name}>
            {index > 0 && selected > 0 && <ArrowDown className="matrix-flow-arrow" size={17} aria-hidden="true" />}
            <div><Icon size={21} aria-hidden="true" /><span><strong>{name}</strong><small>{detail}</small></span></div>
          </div>)}
          <p><Check size={16} aria-hidden="true" />{current.conclusion}</p>
        </div>
      </div>
    </div>
  </section>;
}
