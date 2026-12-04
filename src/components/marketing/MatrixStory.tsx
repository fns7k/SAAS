import { useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import { Bot, Headphones, MessageSquare, ShieldCheck } from 'lucide-react';
import { RevealText } from '../motion/RevealText';

const storySteps = [
  {
    code: '01',
    kicker: 'Captação omnichannel',
    title: 'Do site ou do WhatsApp — no mesmo lugar.',
    description:
      'O widget do site e o WhatsApp Cloud API caem na mesma caixa de entrada, com a sua marca e sem trocar o seu site. Nenhuma mensagem fica perdida entre canais.',
    tags: ['Widget no site', 'WhatsApp Cloud API', 'Uma caixa de entrada'],
    icon: MessageSquare,
    previewTitle: 'Toda mensagem em um só lugar',
    previewMeta: 'Site + WhatsApp Cloud API',
    previewRows: [
      { label: 'Canais', value: 'Widget + WhatsApp Cloud API' },
      { label: 'Site', value: 'Sem trocar o seu site' },
      { label: 'Organização', value: 'Já vai para o time certo' },
    ],
  },
  {
    code: '02',
    kicker: 'IA + RAG · créditos por tenant',
    title: 'Ela sabe só o que é seu. E não inventa.',
    description:
      'A IA responde com base nos seus documentos e no seu catálogo (RAG), 24 horas por dia, com créditos controlados por tenant. Quando não encontra a resposta, não chuta: chama uma pessoa.',
    tags: ['RAG', 'Créditos por tenant', 'Sem invenção'],
    icon: Bot,
    previewTitle: 'IA treinada com o seu conteúdo',
    previewMeta: 'RAG · 24 horas por dia',
    previewRows: [
      { label: 'Base', value: 'Seus documentos e produtos' },
      { label: 'Custo', value: 'Créditos por tenant' },
      { label: 'Se não souber', value: 'Fallback humano na hora' },
    ],
  },
  {
    code: '03',
    kicker: 'Central Humana · handoff imediato',
    title: 'Quando precisa, gente de verdade entra.',
    description:
      'Reclamação, caso delicado ou pedido de especialista: handoff imediato para a Central Humana, com todo o histórico e as notas internas. O cliente não repete a história e ninguém começa do zero.',
    tags: ['Handoff imediato', 'Histórico completo', 'Notas internas'],
    icon: Headphones,
    previewTitle: 'A conversa chega completa para o time',
    previewMeta: 'Sem repetir nada',
    previewRows: [
      { label: 'Passagem', value: 'Handoff imediato' },
      { label: 'Contexto', value: 'Histórico + notas internas' },
      { label: 'Depois', value: 'A IA volta quando fizer sentido' },
    ],
  },
  {
    code: '04',
    kicker: 'Governança · LGPD · API & Webhooks',
    title: 'Seguro do começo ao fim.',
    description:
      'Cada empresa isolada por tenant_id, com auditoria, LGPD e acesso por perfil. Para o time técnico, API e Webhooks conectam os sistemas que você já usa.',
    tags: ['Isolamento por tenant_id', 'Auditoria e LGPD', 'API & Webhooks'],
    icon: ShieldCheck,
    previewTitle: 'Segurança que você consegue mostrar',
    previewMeta: 'Governança e auditoria',
    previewRows: [
      { label: 'Isolamento', value: 'tenant_id por empresa' },
      { label: 'Conformidade', value: 'LGPD + auditoria' },
      { label: 'Integração', value: 'API & Webhooks' },
    ],
  },
] as const;

export function MatrixStory() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start center', 'end center'] });
  const rotate = useTransform(scrollYProgress, [0, 1], [0, 135]);
  const cardLift = useTransform(scrollYProgress, [0, 1], [10, -10]);

  useMotionValueEvent(scrollYProgress, 'change', value => {
    const next = Math.min(storySteps.length - 1, Math.max(0, Math.floor(value * storySteps.length)));
    setActiveIndex(current => (current === next ? current : next));
  });

  const active = storySteps[activeIndex];
  const ActiveIcon = active.icon;

  return (
    <section id="como-funciona" className="cd-site-section matrix-story" tabIndex={-1}>
      <div ref={ref} className="matrix-story-grid lg:grid lg:grid-cols-12 lg:items-start lg:gap-14">
        <div className={reduced ? 'matrix-story-sticky lg:col-span-5' : 'matrix-story-sticky lg:sticky lg:top-28 lg:col-span-5'}>
          <RevealText>
            <p className="cd-site-kicker tracking-[0.25em]">Como funciona · quatro etapas</p>
            <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
              Do primeiro oi
              <br /> à <em className="italic font-normal text-[#1D4ED8]">conversa resolvida.</em>
            </h2>
          </RevealText>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#475E7A]">
            Uma conversa passa por quatro momentos: chega, é respondida, ganha reforço humano quando precisa e termina com tudo registrado. Nada se perde no caminho.
          </p>

          <div className="matrix-story-visual mt-8" aria-label="Visualização sincronizada da etapa ativa">
            <div className="matrix-story-backdrop" aria-hidden="true">
              <motion.div className="matrix-orbit" style={{ rotate: reduced ? 0 : rotate }}>
                <i />
                <i />
                <i />
              </motion.div>
            </div>

            <motion.div
              className="relative z-10 w-full"
              style={{ y: reduced ? 0 : cardLift }}
            >
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-[#D6E2F0] pb-3">
                <div className="flex items-center gap-2">
                  {storySteps.map((step, index) => (
                    <button
                      key={step.code}
                      type="button"
                      onClick={() => setActiveIndex(index)}
                      aria-pressed={activeIndex === index}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold tracking-[0.16em] transition-colors ${
                        activeIndex === index
                          ? 'bg-[#1D4ED8] text-white'
                          : 'border border-[#D6E2F0] bg-white text-[#475E7A] hover:border-[#1D4ED8]/40 hover:text-[#0B1F3A]'
                      }`}
                    >
                      {step.code}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#0284C7]">
                  {active.code} / 04
                </span>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={active.code}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: 'easeOut' }}
                  className="rounded-2xl border border-[#D6E2F0] bg-white/95 p-5 shadow-[0_14px_34px_rgba(11,31,58,0.06)] backdrop-blur-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#1D4ED8]">
                        {active.previewMeta}
                      </span>
                      <h3 className="mt-1 font-serif text-2xl leading-[1.05] tracking-tight text-[#0B1F3A]">
                        {active.previewTitle}
                      </h3>
                    </div>
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[#D6E2F0] bg-[#EBF2FA] text-[#1D4ED8]">
                      <ActiveIcon size={18} aria-hidden="true" />
                    </span>
                  </div>

                  <dl className="mt-4 grid gap-2.5">
                    {active.previewRows.map(row => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between gap-4 rounded-xl border border-[#D6E2F0]/80 bg-[#F6F9FC] px-3.5 py-2.5 text-xs"
                      >
                        <dt className="shrink-0 font-semibold text-[#0B1F3A]">{row.label}</dt>
                        <dd className="text-right text-[#475E7A]">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </motion.div>
              </AnimatePresence>
            </motion.div>

            {!reduced && <motion.div className="matrix-story-progress" style={{ scaleX: scrollYProgress }} />}
          </div>
        </div>

        <ol className="matrix-story-list lg:col-span-7">
          {storySteps.map((step, index) => {
            const isCurrent = activeIndex === index;
            return (
              <li
                key={step.code}
                data-active={isCurrent}
                className={`matrix-story-step${isCurrent ? ' is-current' : ''}`}
              >
                <RevealText>
                  <div className="matrix-story-step-head">
                    <span className="cd-site-kicker tracking-[0.25em]">
                      Etapa {step.code} · {step.kicker}
                    </span>
                    <span className="matrix-story-step-number" aria-hidden="true">
                      {step.code}
                    </span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                  <div className="matrix-story-tags">
                    {step.tags.map(tag => (
                      <span key={tag} className="matrix-story-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <dl className="mt-4 grid gap-2 lg:hidden">
                    {step.previewRows.map(row => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between gap-4 rounded-xl border border-[#D6E2F0]/80 bg-[#F6F9FC] px-3.5 py-2.5 text-xs"
                      >
                        <dt className="shrink-0 font-semibold text-[#0B1F3A]">{row.label}</dt>
                        <dd className="text-right text-[#475E7A]">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </RevealText>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
