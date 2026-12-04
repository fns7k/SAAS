import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Blocks, Bot, Building2, Check, Code2, Globe2, Headphones, MessageSquare } from 'lucide-react';
import { ArchitectureMap } from './ArchitectureMap';
import { RevealText } from '../motion/RevealText';

const hotspots = [
  {
    code: '01',
    title: 'Motor Multi-Tenant',
    icon: Blocks,
    kicker: 'Isolamento por tenant_id',
    description:
      'Cada empresa roda em um espaço isolado por tenant_id: conversas, arquivos, equipe e cota de IA separados. O que é de um cliente nunca aparece para o outro.',
    steps: [
      { name: 'A sua empresa', detail: 'Conversas, arquivos e time só seus', icon: Building2 },
      { name: 'Qualquer outra empresa', detail: 'Espaço separado, sem cruzamento', icon: Building2 },
    ],
    conclusion: 'Nem por engano um dado cruza para outra empresa',
  },
  {
    code: '02',
    title: 'White-Label Real',
    icon: Globe2,
    kicker: 'Domínio e marca próprios',
    description:
      'Seu cliente entra por atendimento.suaempresa.com.br e vê o seu logo, as suas cores e a sua saudação. A tecnologia por trás simplesmente não aparece.',
    steps: [
      { name: 'Endereço próprio', detail: 'Um endereço como atendimento.suaempresa.com.br', icon: Globe2 },
      { name: 'Chat personalizado', detail: 'Logo, cores, posição e textos seus', icon: MessageSquare },
    ],
    conclusion: 'A experiência é 100% da sua empresa',
  },
  {
    code: '03',
    title: 'IA com Fallback Humano',
    icon: Bot,
    kicker: 'RAG + handoff',
    description:
      'A IA responde o que está nos seus documentos e no seu catálogo (RAG). Se a pergunta foge disso, ou se o cliente pede uma pessoa, a conversa vai para a sua equipe na hora — com o histórico inteiro.',
    steps: [
      { name: 'Resposta na hora', detail: 'Com base nos seus documentos e produtos', icon: Bot },
      { name: 'Pessoa entra em cena', detail: 'Equipes por setor e anotações internas', icon: Headphones },
    ],
    conclusion: 'O cliente nunca fica sem resposta',
  },
  {
    code: '04',
    title: 'Integrações & API',
    icon: Code2,
    kicker: 'Webhooks · WhatsApp Cloud API',
    description:
      'Ligue o WhatsApp oficial, o chat do site e os sistemas que você já usa por API e Webhooks. As informações andam sozinhas e ninguém precisa copiar nada à mão.',
    steps: [
      { name: 'WhatsApp e chat', detail: 'Os dois canais no mesmo lugar', icon: MessageSquare },
      { name: 'Seus sistemas', detail: 'Conecta com o que você já usa', icon: Code2 },
    ],
    conclusion: 'Menos planilha, mais atendimento',
  },
] as const;

export function MatrixArchitecture() {
  const reduced = useReducedMotion();

  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  const activeIndex = hovered ?? selected;
  const current = hotspots[activeIndex];

  return (
    <section id="recursos" className="cd-site-section matrix-architecture" tabIndex={-1}>
      <div className="mb-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <RevealText>
          <p className="cd-site-kicker tracking-[0.25em]">Arquitetura · motor multi-tenant</p>
          <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
            Quatro garantias.
            <br />
            Um só motor.
          </h2>
        </RevealText>
        <p className="max-w-md text-[15px] leading-relaxed text-[#475E7A]">
          O mapa abaixo mostra o caminho de cada conversa dentro da plataforma. Passe o mouse ou
          toque nos quatro pontos para destacar cada garantia.
        </p>
      </div>

      <div className="matrix-showcase-stage relative overflow-hidden rounded-3xl border border-[#D6E2F0] bg-[#F6F9FC]">
        <div className="matrix-stage-grid-bg" aria-hidden="true" />
        <div className="matrix-stage-halo" aria-hidden="true" />

        <ArchitectureMap activeIndex={activeIndex} />

        {/* 4 Interactive Hotspots */}
        <div className="matrix-hotspots" role="group" aria-label="Pilares da arquitetura da plataforma">
          {hotspots.map((spot, index) => {
            const Icon = spot.icon;
            const isActive = activeIndex === index;
            return (
              <button
                key={spot.code}
                type="button"
                aria-expanded={isActive}
                aria-controls="matrix-architecture-panel"
                className="matrix-hotspot"
                data-active={isActive}
                onPointerEnter={event => {
                  if (event.pointerType === 'mouse') setHovered(index);
                }}
                onPointerLeave={() => setHovered(null)}
                onClick={() => {
                  setHovered(null);
                  setSelected(index);
                }}
              >
                <span className="matrix-hotspot-beacon" aria-hidden="true" />
                <Icon size={16} aria-hidden="true" />
                <span className="matrix-hotspot-label">
                  <small>{spot.code}</small>
                  <strong>{spot.title}</strong>
                </span>
              </button>
            );
          })}
        </div>

        {/* Detail Panel synchronized with active hotspot */}
        <div
          id="matrix-architecture-panel"
          className="matrix-architecture-panel"
          aria-live="polite"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={current.code}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="matrix-architecture-panel-inner"
            >
              <div className="matrix-architecture-copy">
                <span className="cd-site-kicker tracking-[0.25em]">
                  {current.code} · {current.kicker}
                </span>
                <h3 className="mt-2 font-serif text-[#0B1F3A] leading-[0.98] tracking-tight">
                  {current.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#475E7A]">{current.description}</p>
              </div>

              <div className="matrix-flow">
                {current.steps.map(({ name, detail, icon: StepIcon }, stepIndex) => (
                  <div className="matrix-flow-item" key={name}>
                    {stepIndex > 0 && (
                      <ArrowRight className="matrix-flow-arrow hidden lg:block" size={16} aria-hidden="true" />
                    )}
                    <div>
                      <StepIcon size={19} aria-hidden="true" />
                      <span>
                        <strong>{name}</strong>
                        <small>{detail}</small>
                      </span>
                    </div>
                  </div>
                ))}
                <p className="matrix-flow-conclusion">
                  <Check size={15} aria-hidden="true" />
                  <span>{current.conclusion}</span>
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
