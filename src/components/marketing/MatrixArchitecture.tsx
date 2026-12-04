import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion, useScroll } from 'framer-motion';
import { ArrowRight, Blocks, Bot, Building2, Check, Code2, Globe2, Headphones, MessageSquare } from 'lucide-react';
import { RevealText } from '../motion/RevealText';

const Stage = lazy(() => import('../canvas/ProductStage3D'));

const hotspots = [
  {
    code: '01',
    title: 'Um ambiente por empresa',
    positionClass: 'matrix-hotspot-tl',
    icon: Blocks,
    kicker: 'Sem mistura',
    description:
      'Cada empresa tem o seu espaço dentro da plataforma: conversas, arquivos, equipe e cota de IA separados. O que é de um cliente nunca aparece para o outro.',
    steps: [
      { name: 'A sua empresa', detail: 'Conversas, arquivos e time só seus', icon: Building2 },
      { name: 'Qualquer outra empresa', detail: 'Espaço totalmente separado, sem cruzamento', icon: Building2 },
    ],
    conclusion: 'Nem por engano um dado cruza para outra empresa',
  },
  {
    code: '02',
    title: 'Seu endereço, sua marca',
    positionClass: 'matrix-hotspot-tr',
    icon: Globe2,
    kicker: 'Parece seu',
    description:
      'Seu cliente entra por atendimento.suaempresa.com.br e vê o seu logo, as suas cores e a sua saudação. A tecnologia por trás simplesmente não aparece.',
    steps: [
      { name: 'Endereço próprio', detail: 'Subdomínio da empresa ou domínio próprio', icon: Globe2 },
      { name: 'Chat personalizado', detail: 'Logo, cores, posição e textos seus', icon: MessageSquare },
    ],
    conclusion: 'A experiência é 100% da sua empresa',
  },
  {
    code: '03',
    title: 'IA que chama gente',
    positionClass: 'matrix-hotspot-bl',
    icon: Bot,
    kicker: 'Sem robô chato',
    description:
      'A IA responde o que está nos seus documentos e no seu catálogo. Se a pergunta foge disso, ou se o cliente pede uma pessoa, a conversa vai para o seu time na hora — com o histórico inteiro.',
    steps: [
      { name: 'Resposta na hora', detail: 'Com base nos seus documentos e produtos', icon: Bot },
      { name: 'Pessoa entra em cena', detail: 'Times por setor e notas internas', icon: Headphones },
    ],
    conclusion: 'O cliente nunca fica sem resposta',
  },
  {
    code: '04',
    title: 'Conecta com tudo',
    positionClass: 'matrix-hotspot-br',
    icon: Code2,
    kicker: 'Sem retrabalho',
    description:
      'Ligue o WhatsApp oficial, o chat do site e os sistemas que você já usa. As informações andam sozinhas e ninguém precisa copiar nada à mão.',
    steps: [
      { name: 'WhatsApp e chat', detail: 'Os dois canais no mesmo lugar', icon: MessageSquare },
      { name: 'Seus sistemas', detail: 'Integração com CRM, ERP e outros via API', icon: Code2 },
    ],
    conclusion: 'Menos planilha, mais atendimento',
  },
] as const;

class StageBoundary extends Component<{ children: ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError?.();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function detectWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      (typeof WebGL2RenderingContext !== 'undefined' && canvas.getContext('webgl2')) ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
}

export function MatrixArchitecture() {
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { margin: '120px 0px' });
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: stageRef, offset: ['start end', 'end start'] });

  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [compact, setCompact] = useState(false);

  const activeIndex = hovered ?? selected;
  const current = hotspots[activeIndex];

  useEffect(() => {
    const query = matchMedia('(max-width: 700px)');
    const update = () => setCompact(query.matches);
    update();
    if (query.addEventListener) query.addEventListener('change', update);
    else query.addListener(update);
    return () => {
      if (query.removeEventListener) query.removeEventListener('change', update);
      else query.removeListener(update);
    };
  }, []);

  useEffect(() => {
    if (inView && !compact && !webglReady && !webglFailed) {
      if (detectWebGL()) setWebglReady(true);
      else setWebglFailed(true);
    }
  }, [inView, compact, webglReady, webglFailed]);

  return (
    <section id="recursos" className="cd-site-section matrix-architecture" tabIndex={-1}>
      <div className="mb-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <RevealText>
          <p className="cd-site-kicker tracking-[0.25em]">Conheça de perto</p>
          <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
            Tudo o que você contrata, por dentro.
          </h2>
        </RevealText>
        <p className="max-w-md text-[15px] leading-relaxed text-[#475E7A]">
          Toque ou clique nos quatro pontos ao redor do modelo. Cada um explica, em linguagem simples, uma parte do que a sua empresa recebe.
        </p>
      </div>

      <div
        ref={stageRef}
        className="matrix-showcase-stage relative overflow-hidden rounded-3xl border border-[#D6E2F0] bg-[#F6F9FC]"
      >
        <div className="matrix-stage-grid-bg" aria-hidden="true" />
        <div className="matrix-stage-halo" aria-hidden="true" />

        {/* Static procedural architectural fallback (also shown while WebGL loads or if WebGL is unavailable) */}
        <div
          className={`matrix-stage-fallback ${webglReady && !webglFailed && !compact ? 'is-hidden-when-canvas' : ''}`}
          aria-hidden="true"
        >
          <div className="matrix-monolith">
            <span className="matrix-monolith-ring" />
            <i />
            <i />
            <i />
            <b />
          </div>
        </div>

        {/* Interactive Three.js procedural scene */}
        {webglReady && !webglFailed && !compact && inView && (
          <div className="matrix-stage-canvas" aria-hidden="true">
            <StageBoundary onError={() => setWebglFailed(true)}>
              <Suspense fallback={null}>
                <Stage
                  architecture
                  progress={scrollYProgress}
                  reduced={Boolean(reduced)}
                  activeHotspot={activeIndex}
                />
              </Suspense>
            </StageBoundary>
          </div>
        )}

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
                className={`matrix-hotspot ${spot.positionClass}`}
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
