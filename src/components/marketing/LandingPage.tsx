import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  Globe2,
  Headphones,
  LoaderCircle,
  Lock,
  Menu,
  MessageSquare,
  Minus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { LandingDemo } from './LandingDemo';
import { SmoothScroll } from '../motion/SmoothScroll';
import { MagneticButton } from '../motion/MagneticButton';
import { RevealText } from '../motion/RevealText';
import { ParallaxLayer } from '../motion/ParallaxLayer';
import { MatrixArchitecture } from './MatrixArchitecture';
import { MatrixStory } from './MatrixStory';
import { aiCreditPackageCodes, aiCreditPackages, type AICreditPackageCode } from '../../../shared/aiCreditPackages';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import './landing.css';
import './matrix.css';

const Modal = lazy(() => import('../layout/Modal').then(module => ({ default: module.Modal })));

type Plan = {
  id: string;
  slug: string;
  name: string;
  monthlyPriceCents: number;
  setupFeeCents?: number | null;
  monthlyAICredits: number;
  maxAgents: number | null;
  maxDepartments: number | null;
  siteChat: boolean;
  whatsappMeta: boolean;
  customDomain: boolean;
  advancedReports?: boolean;
  internalDepartments?: boolean;
};

const extraPackages = aiCreditPackageCodes.map(code => ({ code, ...aiCreditPackages[code] }));
const legacySetupFees: Record<string, number> = { essencial: 14900, profissional: 29900 };
const planOrder = ['essencial', 'profissional', 'enterprise'] as const;
type PlanSlug = (typeof planOrder)[number];
type MarketingPlan = Plan & { slug: PlanSlug };

const planTitles: Record<PlanSlug, string> = {
  essencial: 'Essencial',
  profissional: 'Profissional',
  enterprise: 'Enterprise',
};

const planTaglines: Record<PlanSlug, string> = {
  essencial: 'Para começar a atender melhor sem mexer no seu site.',
  profissional: 'Para vender e atender no site e no WhatsApp com a sua marca.',
  enterprise: 'Para operações grandes, com integrações e acompanhamento dedicado.',
};

const planBenefits: Record<PlanSlug, string[]> = {
  essencial: [
    '3.000 créditos de IA por mês',
    'Até 3 atendentes ao mesmo tempo',
    'Até 3 setores (times)',
    'Chat no site com a sua marca',
    'Endereço próprio da empresa',
    'Base de conhecimento básica',
    'Conversa passa para uma pessoa quando precisa',
  ],
  profissional: [
    '10.000 créditos de IA por mês',
    'Até 10 atendentes ao mesmo tempo',
    'Até 10 setores, incluindo times internos',
    'WhatsApp oficial conectado',
    'Seu domínio: atendimento.suaempresa.com.br',
    'IA treinada no seu catálogo de produtos',
    'Respostas rápidas para perguntas frequentes',
    'Relatórios de atendimento',
  ],
  enterprise: [
    '50.000 créditos de IA por mês',
    'Atendentes e times ilimitados',
    'Sua marca em tudo (white-label completo)',
    'Automações, campanhas, webhooks e API',
    'Auditoria e conformidade com a LGPD',
    'Suporte dedicado de implantação',
  ],
};

const whiteLabelTenants = [
  {
    id: 'horizonte',
    name: 'Clínica Horizonte',
    domain: 'atendimento.clinicahorizonte.com.br',
    slug: '/login/horizonte',
    badge: 'Saúde · domínio próprio',
    accent: '#1D4ED8',
    surface: '#EBF2FA',
  },
  {
    id: 'lumiere',
    name: 'Atelier Lumière',
    domain: 'concierge.atelierlumiere.com.br',
    slug: '/login/lumiere',
    badge: 'Varejo · marca própria',
    accent: '#0284C7',
    surface: '#E0F2FE',
  },
  {
    id: 'exemplo',
    name: 'Empresa Exemplo',
    domain: 'exemplo.circleatendimento.com.br',
    slug: '/login/exemplo',
    badge: 'Tecnologia · subdomínio próprio',
    accent: '#0B1F3A',
    surface: '#EBF2FA',
  },
] as const;

const comparisonRows = [
  {
    label: 'Respostas de IA por mês',
    hint: 'Créditos inclusos na mensalidade',
    values: { essencial: '3.000', profissional: '10.000', enterprise: '50.000' },
  },
  {
    label: 'Atendentes ao mesmo tempo',
    hint: 'Pessoas da sua equipe atendendo juntas',
    values: { essencial: 'Até 3', profissional: 'Até 10', enterprise: 'Ilimitados' },
  },
  {
    label: 'Times (setores)',
    hint: 'Como as conversas são divididas entre áreas',
    values: { essencial: 'Até 3', profissional: 'Até 10 + internos', enterprise: 'Ilimitados' },
  },
  {
    label: 'Chat com a sua marca no site',
    hint: 'Logo, cores e saudação da sua empresa',
    values: { essencial: true, profissional: true, enterprise: true },
  },
  {
    label: 'WhatsApp oficial',
    hint: 'Número verificado da sua empresa, sem risco de bloqueio',
    values: { essencial: false, profissional: true, enterprise: true },
  },
  {
    label: 'Endereço próprio',
    hint: 'Onde você e sua equipe acessam a plataforma',
    values: { essencial: 'Subdomínio', profissional: 'Domínio próprio', enterprise: 'Domínio próprio' },
  },
  {
    label: 'IA treinada no seu catálogo',
    hint: 'A IA responde com base nos seus produtos e documentos',
    values: { essencial: 'Base básica', profissional: true, enterprise: true },
  },
  {
    label: 'Integrações e automações',
    hint: 'Conexão com CRM, ERP e outros sistemas',
    values: { essencial: false, profissional: 'Relatórios', enterprise: 'Completo' },
  },
  {
    label: 'Segurança e LGPD',
    hint: 'Histórico de acessos e privacidade dos dados',
    values: { essencial: true, profissional: true, enterprise: 'Avançado + implantação dedicada' },
  },
] as const;

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const faqs = [
  ['Preciso trocar o meu site?', 'Não. Você cola uma única linha de código no seu site e o chat aparece com a sua marca. O seu site continua exatamente como está.'],
  ['Como a IA sabe o que responder?', 'Ela é treinada com os documentos e o catálogo de produtos da sua empresa. Responde somente com base nesse material — e quando não encontra a resposta, não inventa.'],
  ['E se a IA não souber responder?', 'A conversa passa automaticamente para uma pessoa da sua equipe, com todo o histórico. O cliente não precisa repetir nada.'],
  ['O que são os créditos de IA?', 'São a medida de uso da inteligência artificial: cada resposta consome créditos. Todo plano inclui uma cota mensal que renova. Se acabar, você compra recargas extras que não expiram.'],
  ['O WhatsApp é oficial?', 'Sim. Usamos a API oficial da Meta (WhatsApp Cloud API) com o número da sua empresa — o mesmo canal verificado que grandes empresas usam, sem risco de bloqueio.'],
  ['Meus dados ficam seguros?', 'Sim. Cada empresa tem um espaço separado: ninguém vê os dados de outro cliente. O acesso é por perfil, tudo fica registrado e seguimos a LGPD.'],
  ['Preciso de equipe técnica?', 'Não. Nosso time configura tudo com você. Se você tiver um desenvolvedor, ele também pode integrar com os seus sistemas via API e webhooks.'],
];
const navigation = [
  ['#como-funciona', 'Como funciona'],
  ['#recursos', 'Por dentro'],
  ['#white-label', 'Sua marca'],
  ['#planos', 'Planos'],
] as const;

function isPlan(value: unknown): value is Plan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Record<string, unknown>;
  return (
    typeof plan.id === 'string' &&
    typeof plan.slug === 'string' &&
    typeof plan.name === 'string' &&
    typeof plan.monthlyPriceCents === 'number' &&
    typeof plan.monthlyAICredits === 'number' &&
    (plan.setupFeeCents === undefined || typeof plan.setupFeeCents === 'number' || plan.setupFeeCents === null) &&
    (typeof plan.maxAgents === 'number' || plan.maxAgents === null) &&
    (typeof plan.maxDepartments === 'number' || plan.maxDepartments === null) &&
    typeof plan.siteChat === 'boolean' &&
    typeof plan.whatsappMeta === 'boolean' &&
    typeof plan.customDomain === 'boolean'
  );
}

function isMarketingPlan(plan: Plan | undefined): plan is MarketingPlan {
  return Boolean(plan && planOrder.some(slug => slug === plan.slug));
}

function LeadCaptureForm({
  orderedPlans,
  selectedPlanSlug,
  selectedExtraPackage,
  onPlanChange,
  onExtraPackageChange,
  onSuccess,
  onClose,
  compact = false,
}: {
  orderedPlans: MarketingPlan[];
  selectedPlanSlug: string;
  selectedExtraPackage: AICreditPackageCode | '';
  onPlanChange: (slug: string) => void;
  onExtraPackageChange: (code: AICreditPackageCode | '') => void;
  onSuccess?: () => void;
  onClose?: () => void;
  compact?: boolean;
}) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leadError, setLeadError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (!data.planSlug) delete data.planSlug;
    if (!data.extraPackage) delete data.extraPackage;
    setBusy(true);
    setLeadError('');
    try {
      const response = await fetch('/api/v1/public/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(result.error || 'Não foi possível enviar agora. Tente novamente.');
      }
      setSent(true);
      form.reset();
      onSuccess?.();
    } catch (failure) {
      setLeadError(failure instanceof Error ? failure.message : 'Não foi possível enviar agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="cd-lead-success" role="status" aria-live="polite">
        <Sparkles size={30} aria-hidden="true" />
        <h2>Recebemos seu interesse!</h2>
        <p>Nosso time entra em contato para montar o seu ambiente e marcar a demonstração.</p>
        {onClose ? (
          <button className="cd-button" type="button" onClick={onClose}>
            Fechar
          </button>
        ) : (
          <button className="cd-button cd-button-quiet" type="button" onClick={() => setSent(false)}>
            Enviar outra solicitação
          </button>
        )}
      </div>
    );
  }

  return (
    <form className={compact ? 'cd-lead-form cd-lead-form-inline' : 'cd-lead-form'} data-lenis-prevent onSubmit={submit} aria-busy={busy}>
      {onClose && (
        <button type="button" className="cd-close" onClick={onClose} aria-label="Fechar">
          <X size={20} aria-hidden="true" />
        </button>
      )}
      <p className="cd-site-kicker tracking-[0.25em]">Fale com nosso time</p>
      <h2>Solicitar demonstração</h2>
      {leadError && <p role="alert">{leadError}</p>}
      <div className={compact ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3'}>
        <input name="name" aria-label="Seu nome" placeholder="Seu nome" required maxLength={160} />
        <input name="company" aria-label="Nome da empresa" placeholder="Nome da empresa" required maxLength={160} />
        <input name="whatsapp" aria-label="WhatsApp" placeholder="WhatsApp com DDD" required maxLength={40} />
        <input name="email" aria-label="E-mail corporativo" type="email" placeholder="E-mail corporativo" required />
      </div>
      <div className={compact ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3'}>
        <select
          name="planSlug"
          aria-label="Plano de interesse"
          value={selectedPlanSlug}
          onChange={event => {
            onPlanChange(event.target.value);
            if (event.target.value) onExtraPackageChange('');
          }}
        >
          <option value="">Plano de interesse</option>
          {orderedPlans.map(plan => (
            <option value={plan.slug} key={plan.id}>
              {planTitles[plan.slug] ?? plan.name}
            </option>
          ))}
        </select>
        <select
          name="extraPackage"
          aria-label="Pacote extra opcional"
          value={selectedExtraPackage}
          onChange={event => {
            const value = event.target.value as AICreditPackageCode | '';
            onExtraPackageChange(value);
            if (value) onPlanChange('');
          }}
        >
          <option value="">Pacote extra (opcional)</option>
          {extraPackages.map(pack => (
            <option key={pack.code} value={pack.code}>
              +{pack.credits.toLocaleString('pt-BR')} créditos · {currency.format(pack.priceCents / 100)}
            </option>
          ))}
        </select>
      </div>
      <textarea
        name="message"
        aria-label="Conte sobre sua operação"
        placeholder="Conte como você atende hoje: site, WhatsApp, volume de mensagens e o que quer melhorar"
        rows={compact ? 3 : 3}
        maxLength={4000}
      />
      <button className="cd-button" type="submit" disabled={busy}>
        {busy ? <LoaderCircle className="cd-spinner" size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
        {busy ? 'Enviando...' : 'Enviar solicitação'}
      </button>
    </form>
  );
}

export function LandingPage({ onReady }: { onReady?: () => void } = {}) {
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState('');
  const menuButton = useRef<HTMLButtonElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState(false);
  const [selectedPlanSlug, setSelectedPlanSlug] = useState('');
  const [selectedExtraPackage, setSelectedExtraPackage] = useState<AICreditPackageCode | ''>('');
  const [activeTenantIndex, setActiveTenantIndex] = useState(0);
  const orderedPlans = planOrder.map(slug => plans.find(plan => plan.slug === slug)).filter(isMarketingPlan);
  const mockup = useRef<HTMLDivElement>(null);

  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const { scrollYProgress: heroScroll } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const heroCardY = useTransform(heroScroll, [0, 1], [0, -34]);
  const heroSecondaryCardY = useTransform(heroScroll, [0, 1], [0, 22]);

  const activeTenant = whiteLabelTenants[activeTenantIndex];

  function openLead(planSlug = '', packageCode: AICreditPackageCode | '' = '') {
    setSelectedPlanSlug(planSlug);
    setSelectedExtraPackage(packageCode);
    setModal(true);
  }

  async function loadPlans() {
    setPlansLoading(true);
    setPlansError('');
    try {
      const response = await fetch('/api/v1/public/plans');
      if (!response.ok) throw new Error('Não foi possível carregar os planos.');
      const data: unknown = await response.json();
      if (!Array.isArray(data) || !data.every(isPlan)) throw new Error('A resposta de planos está inválida.');
      setPlans(
        data.map(plan => ({
          ...plan,
          monthlyPriceCents: plan.slug === 'enterprise' && plan.monthlyPriceCents === 0 ? 69900 : plan.monthlyPriceCents,
          setupFeeCents: plan.setupFeeCents === undefined ? (legacySetupFees[plan.slug] ?? null) : plan.setupFeeCents,
        })),
      );
    } catch (failure) {
      setPlansError(failure instanceof Error ? failure.message : 'Não foi possível carregar os planos.');
    } finally {
      setPlansLoading(false);
    }
  }

  useEffect(() => {
    void loadPlans();
  }, []);

  function closeModal() {
    setModal(false);
    setSelectedPlanSlug('');
    setSelectedExtraPackage('');
  }

  return (
    <div className="cd-site cd-matrix overflow-x-hidden" id="inicio" tabIndex={-1}>
      <SmoothScroll touchAnchors />
      <div className="matrix-grain pointer-events-none" aria-hidden="true" />
      {!reduced && <motion.div className="matrix-reading-bar" style={{ scaleX: scrollYProgress }} aria-hidden="true" />}

      <header
        className="cd-site-header"
        onKeyDown={event => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}
      >
        <div className="cd-header-inner">
          <a className="cd-site-logo" href="#inicio" onClick={() => setMenuOpen(false)}>
            <img src="/studios-circle.svg" alt="" width={36} height={36} />
            <span>
              Circle Atendimento<small>by Studios Circle</small>
            </span>
          </a>
          <a className="matrix-mobile-login" href="/login">
            Entrar
          </a>
          <button
            type="button"
            className="cd-menu-toggle"
            ref={menuButton}
            aria-controls="cd-navigation"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Fechar navegação' : 'Abrir navegação'}
            onClick={() => setMenuOpen(open => !open)}
          >
            {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
          <div className="cd-navigation" id="cd-navigation" data-open={menuOpen}>
            <nav aria-label="Navegação principal">
              {navigation.map(([href, label]) => (
                <a key={href} href={href} onClick={() => setMenuOpen(false)}>
                  {label}
                </a>
              ))}
            </nav>
            <div className="cd-site-actions">
              <a className="cd-button cd-button-quiet" href="/login">
                Entrar
              </a>
              <MagneticButton
                onClick={() => {
                  setMenuOpen(false);
                  openLead();
                }}
              >
                Solicitar demonstração
              </MagneticButton>
            </div>
          </div>
        </div>
      </header>

      <main>
        {/* HERO FULL-SCREEN */}
        <section ref={heroRef} className="cd-site-hero matrix-hero">
          <div className="matrix-hero-texture" aria-hidden="true">
            <ParallaxLayer>
              <div className="matrix-blueprint" />
            </ParallaxLayer>
          </div>

          <div className="matrix-hero-shell mx-auto grid w-full max-w-[1220px] items-center gap-12 lg:grid-cols-12 lg:gap-10">
            <div className="cd-site-hero-copy lg:col-span-7">
              <RevealText>
                <p className="cd-site-kicker tracking-[0.25em]">
                  Atendimento 24h · Site, WhatsApp e gente de verdade
                </p>
                <h1 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
                  Seu atendimento
                  <br />
                  nunca para.
                  <br />
                  <em className="italic font-normal text-[#1D4ED8]">Com a sua marca.</em>
                </h1>
                <p className="mt-5 max-w-xl text-[17px] leading-[1.7] text-[#475E7A]">
                  A IA responde na hora, no site e no WhatsApp, 24 horas por dia. Quando o assunto pede uma pessoa, sua equipe entra com a conversa inteira em mãos. Tudo com a sua marca e o seu domínio.
                </p>
              </RevealText>

              <div className="cd-site-hero-actions">
                <MagneticButton onClick={() => openLead()}>Solicitar demonstração</MagneticButton>
                <a className="cd-button cd-button-quiet" href="#como-funciona">
                  Ver como funciona <ArrowRight size={15} aria-hidden="true" />
                </a>
              </div>

              <div className="cd-trust">
                <ShieldCheck size={16} aria-hidden="true" />
                <span>Sem trocar o seu site · WhatsApp oficial · Seus dados separados por empresa</span>
              </div>
            </div>

            {/* Floating product showcase: a real conversation, in plain language */}
            <div className="matrix-hero-editorial-panel lg:col-span-5" aria-hidden="true">
              <motion.div style={{ y: reduced ? 0 : heroCardY }} className="matrix-hero-blueprint-card matrix-hero-chat">
                <div className="matrix-chat-head">
                  <span className="matrix-chat-brand">
                    <i />
                    Clínica Horizonte
                  </span>
                  <span className="matrix-chat-status">Atendimento online</span>
                </div>

                <div className="matrix-chat-thread">
                  <div className="matrix-chat-bubble is-client">
                    <small>Cliente · 09:41</small>
                    Oi! Vocês atendem convênio Unimed?
                  </div>

                  <div className="matrix-chat-bubble is-ai">
                    <small>
                      <Bot size={12} /> Atendimento inteligente · agora
                    </small>
                    Sim, atendemos Unimed e mais 12 convênios. Quer que eu veja horários para esta semana?
                    <span className="matrix-chat-source">
                      <Check size={11} /> Resposta baseada nos documentos da clínica
                    </span>
                  </div>

                  <div className="matrix-chat-handoff">
                    <Headphones size={16} />
                    <div>
                      <strong>Ana, da sua equipe, assumiu</strong>
                      <span>Com o histórico completo — o cliente não repete nada</span>
                    </div>
                  </div>
                </div>
              </motion.div>

              <motion.div
                style={{ y: reduced ? 0 : heroSecondaryCardY }}
                className="matrix-hero-float-note"
              >
                <Lock size={14} className="text-[#0284C7]" />
                <span>Dados separados por empresa · LGPD</span>
              </motion.div>
            </div>
          </div>

          <a className="matrix-scroll" href="#como-funciona">
            <span>Veja como funciona</span>
            <span className="matrix-scroll-line" aria-hidden="true" />
          </a>
        </section>

        {/* SCROLLYTELLING EM DUAS COLUNAS */}
        <MatrixStory />

        {/* VITRINE INTERATIVA 3D + HOTSPOTS */}
        <MatrixArchitecture />

        {/* WHITE-LABEL */}
        <section id="white-label" className="cd-site-section matrix-white-label-section" tabIndex={-1}>
          <div className="matrix-white-label lg:grid lg:grid-cols-12 lg:items-center lg:gap-14">
            <div className="lg:col-span-5">
              <RevealText>
                <p className="cd-site-kicker tracking-[0.25em]">Sua marca, do começo ao fim</p>
                <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
                  Seu ambiente.
                  <br />
                  Sua identidade.
                </h2>
              </RevealText>
              <p className="mt-4 text-[15px] leading-relaxed text-[#475E7A]">
                Quem entra pelo seu endereço vê a sua empresa — não a nossa. Logo, cores, saudação e o jeito de falar são seus. A tecnologia fica nos bastidores: é o que o mercado chama de white-label.
              </p>

              <div className="matrix-identity mt-6">
                <span>
                  <Globe2 size={16} aria-hidden="true" />
                  <span>{activeTenant.domain}</span>
                </span>
                <span>
                  <MessageSquare size={16} aria-hidden="true" />
                  <span>Chat no site com o seu logo, as suas cores e a sua saudação</span>
                </span>
                <span>
                  <Lock size={16} aria-hidden="true" />
                  <span>Acesso separado para a sua equipe em {activeTenant.slug}</span>
                </span>
              </div>

              <div className="mt-7 rounded-2xl border border-[#D6E2F0] bg-[#F6F9FC] p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#475E7A]">
                  Veja com a sua marca
                </p>
                <p className="mt-1 text-xs text-[#475E7A]">Escolha uma empresa de exemplo:</p>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Alternar empresa de exemplo">
                  {whiteLabelTenants.map((tenant, index) => (
                    <button
                      key={tenant.id}
                      type="button"
                      aria-pressed={activeTenantIndex === index}
                      onClick={() => setActiveTenantIndex(index)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                        activeTenantIndex === index
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : 'border-[#D6E2F0] bg-white text-[#0B1F3A] hover:border-[#1D4ED8]/50'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: activeTenantIndex === index ? '#FFFFFF' : tenant.accent }}
                        aria-hidden="true"
                      />
                      {tenant.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="matrix-preview lg:col-span-7">
              <div className="rounded-3xl border border-[#D6E2F0] bg-[#EBF2FA]/70 p-4 sm:p-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D6E2F0] bg-white px-4 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-[#0B1F3A] sm:text-xs">
                    <span
                      className="h-2.5 w-2.5 flex-none rounded-full"
                      style={{ backgroundColor: activeTenant.accent }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-all leading-snug">https://{activeTenant.domain}</span>
                  </div>
                  <span className="rounded-full border border-[#D6E2F0] bg-[#F6F9FC] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#0284C7]">
                    {activeTenant.badge}
                  </span>
                </div>
                <div className="matrix-tenant-bar" style={{ backgroundColor: activeTenant.surface }}>
                  <strong>{activeTenant.name}</strong>
                  <span>Acesso da sua equipe · {activeTenant.slug}</span>
                </div>
                <LandingDemo mockup={mockup} tenantName={activeTenant.name} accentColor={activeTenant.accent} />
              </div>
            </div>
          </div>
        </section>

        {/* PLANOS & COMPARATIVO */}
        <section id="planos" className="cd-site-section" tabIndex={-1}>
          <div className="cd-section-heading flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between" data-reveal>
            <div>
              <p className="cd-site-kicker tracking-[0.25em]">Planos para cada momento</p>
              <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">Comece do seu jeito.</h2>
            </div>
            <p className="max-w-md text-[15px] leading-relaxed text-[#475E7A]">
              Preço mensal claro, sem taxa escondida. Você começa com o que precisa hoje e cresce quando quiser — sempre com um ambiente só seu.
            </p>
          </div>

          <div className="cd-plans mt-8" aria-busy={plansLoading}>
            {plansLoading ? (
              <p role="status" className="text-sm text-[#475E7A]">
                Carregando planos...
              </p>
            ) : plansError ? (
              <div role="alert" className="rounded-2xl border border-[#D6E2F0] bg-[#F6F9FC] p-6">
                <p className="text-sm text-[#0B1F3A]">{plansError}</p>
                <button className="cd-button mt-3" type="button" onClick={() => void loadPlans()}>
                  Tentar novamente
                </button>
              </div>
            ) : orderedPlans.length ? (
              orderedPlans.map(plan => (
                <article key={plan.id} data-reveal className={plan.slug === 'profissional' ? 'featured' : ''}>
                  <header className="cd-plan-heading">
                    <h3>{planTitles[plan.slug]}</h3>
                    {plan.slug === 'profissional' && <span className="cd-plan-badge">Mais escolhido</span>}
                  </header>
                  <p className="mt-2 text-xs leading-relaxed text-[#475E7A]">{planTaglines[plan.slug]}</p>
                  <div className="cd-price">
                    {plan.slug === 'enterprise' && <span className="cd-price-prefix">A partir de</span>}
                    <span className="cd-price-amount">
                      {currency.format(plan.monthlyPriceCents / 100)} <small>/mês</small>
                    </span>
                  </div>
                  <p className="cd-plan-setup text-sm text-[#475E7A]">
                    {plan.setupFeeCents == null
                      ? 'Configuração sob consulta'
                      : `Configuração única: ${currency.format(plan.setupFeeCents / 100)}`}
                  </p>
                  <ul>
                    {planBenefits[plan.slug].map(benefit => (
                      <li key={benefit}>
                        <Check size={15} aria-hidden="true" />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="cd-button cd-plan-action" onClick={() => openLead(plan.slug)}>
                    {plan.slug === 'enterprise' ? 'Falar com vendas' : 'Contratar ' + planTitles[plan.slug]}{' '}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </article>
              ))
            ) : (
              <p role="status" className="text-sm text-[#475E7A]">
                Os planos ainda não estão publicados. Solicite uma demonstração para conversar com nossa equipe.
              </p>
            )}
          </div>

          {/* Comparativo de Planos (Desktop) */}
          <div className="mt-12 hidden overflow-hidden rounded-2xl border border-[#D6E2F0] bg-white md:block">
            <div className="border-b border-[#D6E2F0] bg-[#F6F9FC] px-6 py-4">
              <p className="cd-site-kicker tracking-[0.25em]">Comparação simples</p>
              <h3 className="mt-1 font-serif text-2xl font-normal tracking-tight text-[#0B1F3A]">
                O que muda de um plano para o outro
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D6E2F0] bg-[#F6F9FC]/60 text-xs uppercase tracking-[0.18em] text-[#475E7A]">
                    <th className="px-6 py-3.5 font-semibold">O que você recebe</th>
                    <th className="px-6 py-3.5 font-semibold text-[#0B1F3A]">Essencial</th>
                    <th className="px-6 py-3.5 font-semibold text-[#1D4ED8]">Profissional</th>
                    <th className="px-6 py-3.5 font-semibold text-[#0B1F3A]">Enterprise</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6E2F0]">
                  {comparisonRows.map(row => (
                    <tr key={row.label} className="transition-colors hover:bg-[#F6F9FC]/80">
                      <th scope="row" className="px-6 py-3.5 font-medium text-[#0B1F3A]">
                        {row.label}
                        <span className="mt-0.5 block text-[11px] font-normal leading-snug text-[#475E7A]">
                          {row.hint}
                        </span>
                      </th>
                      {planOrder.map(slug => {
                        const cell = row.values[slug];
                        return (
                          <td
                            key={slug}
                            className={`px-6 py-3.5 ${slug === 'profissional' ? 'bg-[#EBF2FA]/35 font-medium text-[#0B1F3A]' : 'text-[#475E7A]'}`}
                          >
                            {cell === true ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8]">
                                <Check size={15} aria-hidden="true" /> Incluso
                              </span>
                            ) : cell === false ? (
                              <span className="inline-flex items-center text-[#475E7A]/60" aria-label="Não incluído">
                                <Minus size={15} aria-hidden="true" />
                              </span>
                            ) : (
                              <span>{cell}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-[#D6E2F0] bg-[#F6F9FC] px-6 py-3 text-[11px] leading-relaxed text-[#475E7A]">
              <strong className="font-semibold text-[#0B1F3A]">Crédito de IA</strong> é a medida de uso da
              inteligência artificial: cada resposta consome créditos. A cota do plano renova todo mês e as
              recargas extras não expiram.
            </p>
          </div>

          {!plansLoading && !plansError && orderedPlans.length > 0 && (
            <div data-reveal className="cd-plan-extras mt-6 rounded-2xl border border-[#D6E2F0] bg-[#F6F9FC] p-5 text-sm text-[#475E7A]">
              <p>Quando a cota do mês acabar, você pode comprar recargas de IA avulsas. Elas não expiram.</p>
              <p className="mt-1">
                Os valores são mensais. Não há contratação anual no momento; fale com a equipe sobre condições especiais.
              </p>
            </div>
          )}

          <div id="creditos-extras" className="mt-10 rounded-3xl border border-[#D6E2F0] bg-[#F6F9FC] p-6 sm:p-8">
            <p className="cd-site-kicker tracking-[0.25em]">Se a IA responder muito</p>
            <h3 className="mt-2 font-serif text-3xl font-normal tracking-tight text-[#0B1F3A]">
              Recargas de IA que não expiram
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#475E7A]">
              Acabou a cota do mês? Você compra créditos extras uma única vez. Eles não vencem e entram em uso automaticamente — o atendimento não para.
            </p>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              {extraPackages.map(pack => (
                <article key={pack.code} className="rounded-2xl border border-[#D6E2F0] bg-white p-6" data-reveal>
                  <h4 className="text-base font-bold text-[#0B1F3A]" data-reveal-detail>
                    +{pack.credits.toLocaleString('pt-BR')} créditos de IA
                  </h4>
                  <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#1D4ED8]">
                    {currency.format(pack.priceCents / 100)}
                  </p>
                  <p className="mt-1 text-sm text-[#475E7A]">Recarga única · não expira</p>
                  <button type="button" className="cd-button cd-plan-action mt-5" onClick={() => openLead('', pack.code)}>
                    Solicitar pacote <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="cd-site-section cd-faq" tabIndex={-1}>
          <div className="cd-section-heading" data-reveal>
            <p className="cd-site-kicker tracking-[0.25em]">Perguntas frequentes</p>
            <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
              Você pergunta.
              <br />
              A gente explica.
            </h2>
          </div>
          {faqs.map(([question, answer]) => (
            <details className="cd-faq-item" key={question} name="cd-faq" data-reveal>
              <summary>
                {question}
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>

        {/* LEAD INLINE SECTION */}
        <section id="implantacao" className="cd-site-section matrix-lead-section" tabIndex={-1}>
          <div className="grid gap-10 rounded-3xl border border-[#D6E2F0] bg-[#EBF2FA]/75 p-6 sm:p-10 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="lg:col-span-5">
              <p className="cd-site-kicker tracking-[0.25em]">A gente monta com você</p>
              <h2 className="mt-3 font-serif text-4xl font-normal leading-[0.95] tracking-tight text-[#0B1F3A] sm:text-5xl">
                Pronto para atender com a sua marca?
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[#475E7A]">
                Preencha os dados e nosso time entra em contato para configurar tudo com você: o ambiente, o chat no site, o WhatsApp e o treinamento da IA.
              </p>
              <ul className="mt-6 grid gap-2.5 text-sm text-[#0B1F3A]">
                <li className="flex items-center gap-2.5">
                  <Check size={16} className="text-[#1D4ED8]" aria-hidden="true" />
                  <span>Criamos o seu ambiente e o seu endereço próprio</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check size={16} className="text-[#1D4ED8]" aria-hidden="true" />
                  <span>Instalamos o chat no seu site e conectamos o WhatsApp oficial</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check size={16} className="text-[#1D4ED8]" aria-hidden="true" />
                  <span>Treinamos a IA com os seus documentos e produtos</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check size={16} className="text-[#1D4ED8]" aria-hidden="true" />
                  <span>Acompanhamos os primeiros atendimentos com o seu time</span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-[#D6E2F0] bg-white p-6 shadow-[0_18px_45px_rgba(11,31,58,0.06)] lg:col-span-7">
              <LeadCaptureForm
                compact
                orderedPlans={orderedPlans}
                selectedPlanSlug={selectedPlanSlug}
                selectedExtraPackage={selectedExtraPackage}
                onPlanChange={setSelectedPlanSlug}
                onExtraPackageChange={setSelectedExtraPackage}
              />
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER IMERSIVO */}
      <footer className="cd-site-footer">
        <div className="matrix-footer-cta text-center">
          <p className="cd-site-kicker tracking-[0.25em]">Studios Circle</p>
          <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">Vamos colocar o seu atendimento no ar?</h2>
          <MagneticButton onClick={() => openLead()}>Solicitar demonstração</MagneticButton>
        </div>
        <div className="cd-footer-inner">
          <div className="cd-footer-brand" data-reveal>
            <a className="cd-site-logo" href="#inicio">
              <img src="/studios-circle.svg" alt="" width={36} height={36} />
              <span>
                Circle Atendimento<small>by Studios Circle</small>
              </span>
            </a>
            <p>Atendimento com IA e gente de verdade, com a marca da sua empresa do primeiro contato ao pós-venda.</p>
          </div>
          <nav aria-label="Produto" data-reveal>
            <strong>Produto</strong>
            {navigation.map(([href, label]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
          <nav aria-label="Acessos" data-reveal>
            <strong>Acessos</strong>
            <a href="/login">Entrar na plataforma</a>
            <a href="/widget">Widget de atendimento</a>
            <button type="button" onClick={() => openLead()}>
              Solicitar demonstração
            </button>
          </nav>
          <div className="cd-footer-bottom" data-reveal>
            <small>© {new Date().getFullYear()} Studios Circle</small>
            <a href="#inicio">
              Voltar ao topo <ArrowUp size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="matrix-wordmark-wrap overflow-hidden">
          <div className="matrix-wordmark" aria-hidden="true">
            CIRCLE ATENDIMENTO
          </div>
        </div>
      </footer>

      {modal && (
        <Suspense
          fallback={
            <p className="cd-lead-loading" role="status">
              Abrindo formulário…
            </p>
          }
        >
          <Modal className="cd-lead-dialog" label="Solicitar demonstração" onClose={closeModal}>
            <LeadCaptureForm
              orderedPlans={orderedPlans}
              selectedPlanSlug={selectedPlanSlug}
              selectedExtraPackage={selectedExtraPackage}
              onPlanChange={setSelectedPlanSlug}
              onExtraPackageChange={setSelectedExtraPackage}
              onClose={closeModal}
            />
          </Modal>
        </Suspense>
      )}
    </div>
  );
}
