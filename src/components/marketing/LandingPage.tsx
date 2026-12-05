import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Globe2,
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
import { SmoothScroll } from '../motion/SmoothScroll';
import { MagneticButton } from '../motion/MagneticButton';
import { RevealText } from '../motion/RevealText';
import { ParallaxLayer } from '../motion/ParallaxLayer';
import { MatrixArchitecture } from './MatrixArchitecture';
import { MatrixStory } from './MatrixStory';
import { aiCreditPackageCodes, aiCreditPackages, type AICreditPackageCode } from '../../../shared/aiCreditPackages';
import { marketingPlans, marketingPlanSlugs, type MarketingPlanSlug } from '../../../shared/marketingPlans';
import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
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
const legacySetupFees: Record<string, number> = { profissional: 29900 };
const planOrder = marketingPlanSlugs;
type PlanSlug = MarketingPlanSlug;
type MarketingPlan = Plan & { slug: PlanSlug };

const planTaglines: Record<PlanSlug, string> = {
  profissional: 'Para operações que precisam de atendimento omnichannel completo, com IA e equipe humana no mesmo lugar.',
  enterprise: 'Para empresas que exigem marca 100% própria, domínio dedicado, volume ampliado e implantação assistida.',
};

const planBenefits: Record<PlanSlug, string[]> = {
  profissional: [
    'Widget leve sob demanda + WhatsApp Cloud API',
    'IA treinada na sua base de conhecimento (RAG)',
    'Franquia mensal de créditos de IA',
    'Central Humana com transbordo imediato',
    'Histórico completo das conversas',
    'Métricas de atendimento',
  ],
  enterprise: [
    'White-Label completo: marca 100% própria',
    'Domínio ou subdomínio dedicado',
    'Identidade visual e widget personalizados por empresa',
    'Múltiplos setores e atendentes',
    'Volume ampliado de créditos de IA',
    'API e Webhooks dedicados',
    'Implantação assistida pelo nosso time',
  ],
};

const whiteLabelTenants = [
  {
    id: 'exemplo',
    name: 'Empresa Exemplo',
    domain: 'exemplo.circleatendimento.com.br',
    slug: '/login/exemplo',
    badge: 'Tecnologia · endereço próprio',
    accent: '#0B1F3A',
    surface: '#EBF2FA',
  },
  {
    id: 'horizonte',
    name: 'Clínica Horizonte',
    domain: 'atendimento.clinicahorizonte.com.br',
    slug: '/login/horizonte',
    badge: 'Saúde · endereço próprio',
    accent: '#1D4ED8',
    surface: '#EBF2FA',
  },
  {
    id: 'lumiere',
    name: 'Atelier Lumière',
    domain: 'concierge.atelierlumiere.com.br',
    slug: '/login/lumiere',
    badge: 'Varejo · sua marca',
    accent: '#0284C7',
    surface: '#E0F2FE',
  },
] as const;

const comparisonRows = [
  {
    label: 'Mensalidade',
    hint: 'Valor mensal do plano',
    values: { profissional: 'R$ 400/mês', enterprise: 'A partir de R$ 999/mês ou sob cotação' },
  },
  {
    label: 'Canais de atendimento',
    hint: 'Widget leve carregado sob demanda e WhatsApp oficial',
    values: { profissional: 'Widget + WhatsApp Cloud API', enterprise: 'Widget personalizado + WhatsApp Cloud API' },
  },
  {
    label: 'IA com a sua base de conhecimento',
    hint: 'Respostas com base nos seus documentos e catálogo (RAG)',
    values: { profissional: true, enterprise: true },
  },
  {
    label: 'Créditos de IA por mês',
    hint: 'Cada resposta automática consome créditos',
    values: { profissional: 'Franquia mensal', enterprise: 'Volume ampliado' },
  },
  {
    label: 'Central Humana',
    hint: 'Transbordo imediato para a equipe, com todo o histórico',
    values: { profissional: true, enterprise: true },
  },
  {
    label: 'Histórico e métricas',
    hint: 'Acompanhamento das conversas e da operação',
    values: { profissional: true, enterprise: true },
  },
  {
    label: 'Setores e atendentes',
    hint: 'Como as conversas são divididas entre equipes',
    values: { profissional: 'Até 10 atendentes e 10 setores', enterprise: 'Múltiplos setores e atendentes' },
  },
  {
    label: 'White-Label completo',
    hint: 'Marca, identidade visual e widget 100% da sua empresa',
    values: { profissional: false, enterprise: true },
  },
  {
    label: 'Domínio ou subdomínio dedicado',
    hint: 'O endereço que o seu cliente acessa para falar com você',
    values: { profissional: false, enterprise: true },
  },
  {
    label: 'API e Webhooks dedicados',
    hint: 'Integração com os sistemas que você já usa',
    values: { profissional: false, enterprise: true },
  },
  {
    label: 'Implantação assistida',
    hint: 'Nosso time configura o ambiente com você',
    values: { profissional: 'Ativação guiada', enterprise: 'Assistida e dedicada' },
  },
] as const;

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const centsCurrency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
const formatCents = (cents: number) => (cents % 100 ? centsCurrency : currency).format(cents / 100);
const faqs = [
  ['Sou leigo em tecnologia. Consigo usar?', 'Sim — e é justamente por isso que existe a implantação assistida. A gente cria o ambiente, instala o chat no seu site, conecta o WhatsApp e treina a IA com o seu material. Você só acompanha e aprova.'],
  ['Preciso trocar o meu site?', 'Não. Você cola uma única linha de código no seu site e o chat aparece com a sua marca. O seu site continua exatamente como está.'],
  ['Como a IA sabe o que responder?', 'Ela usa os documentos e o catálogo de produtos da sua empresa como material de consulta. Responde somente com base nisso — e, quando não encontra a resposta, não inventa.'],
  ['E se a IA não souber responder?', 'A conversa passa automaticamente para uma pessoa da sua equipe, com todo o histórico. O cliente não precisa repetir nada.'],
  ['O que são os créditos de IA?', 'É a forma de medir o quanto a IA respondeu: cada resposta automática consome créditos. Todo plano inclui uma cota mensal que renova. Se acabar, você compra recargas extras que não expiram.'],
  ['O WhatsApp é oficial?', 'Sim. A conexão é feita pelo canal oficial do WhatsApp, com o número da sua empresa — o mesmo tipo de conta verificada usada por grandes empresas, sem risco de bloqueio.'],
  ['Meus dados ficam seguros?', 'Sim. Cada empresa tem um espaço separado: ninguém vê os dados de outra. O acesso é por perfil, cada atendimento fica registrado e seguimos a LGPD (a lei de proteção de dados).'],
  ['Preciso de equipe técnica?', 'Não. Nosso time configura tudo com você. Se você tiver alguém de tecnologia, também é possível conectar com os seus sistemas por API — uma forma padrão de um programa conversar com outro.'],
];
const navigation = [
  ['#recursos', 'Arquitetura'],
  ['#white-label', 'White-Label'],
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
        <p>Nosso time entra em contato para montar o seu ambiente e planejar a implantação com você.</p>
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
    <form
      className={compact ? 'cd-lead-form cd-lead-form-inline' : 'cd-lead-form'}
      data-lenis-prevent={compact ? undefined : true}
      onSubmit={submit}
      aria-busy={busy}
    >
      {onClose && (
        <button type="button" className="cd-close" onClick={onClose} aria-label="Fechar">
          <X size={20} aria-hidden="true" />
        </button>
      )}
      <p className="cd-site-kicker tracking-[0.25em]">Fale com nosso time</p>
      <h2>Solicitar implantação</h2>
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
              {marketingPlans[plan.slug].leadLabel}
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
  const [scrolled, setScrolled] = useState(false);
  const orderedPlans = planOrder.map(slug => plans.find(plan => plan.slug === slug)).filter(isMarketingPlan);

  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const { scrollYProgress: heroScroll } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const heroArtY = useTransform(heroScroll, [0, 1], [0, 90]);
  const heroArtScale = useTransform(heroScroll, [0, 1], [1, 1.05]);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 16);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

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
        data-scrolled={scrolled || menuOpen}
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
                Solicitar implantação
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

          <div className="matrix-hero-orbit" aria-hidden="true">
            <motion.div
              className="matrix-hero-orbit-inner"
              style={reduced ? undefined : { y: heroArtY, scale: heroArtScale }}
            >
              <span className="matrix-orbit-ring ring-one" />
              <span className="matrix-orbit-ring ring-two" />
              <span className="matrix-orbit-ring ring-three" />
              <span className="matrix-orbit-node node-one" />
              <span className="matrix-orbit-node node-two" />
              <span className="matrix-orbit-node node-three" />
              <span className="matrix-orbit-node node-four" />
              <span className="matrix-orbit-core" />
            </motion.div>
          </div>

          <div className="matrix-hero-shell">
            <RevealText>
              <p className="cd-site-kicker tracking-[0.25em]">
                Plataforma matriz · IA + Central Humana + White-Label
              </p>
              <h1 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
                Seu atendimento
                <br />
                nunca para.
                <br />
                <em className="italic font-normal text-[#1D4ED8]">Com a sua marca.</em>
              </h1>
              <p className="matrix-hero-sub">
                Atenda em escala sem misturar nada: cada empresa roda no seu próprio espaço, com
                conversas, equipe e dados isolados por <code>tenant_id</code>. A IA responde na hora,
                a Central Humana assume quando precisa — e a sua marca aparece em tudo.
              </p>
            </RevealText>

            <div className="cd-site-hero-actions">
              <MagneticButton onClick={() => openLead()}>Solicitar implantação</MagneticButton>
              <a className="cd-button cd-button-quiet" href="#recursos">
                Explorar a arquitetura <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>

            <div className="cd-trust">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>Isolamento por tenant_id · LGPD · API &amp; Webhooks</span>
            </div>
          </div>

          <a className="matrix-scroll" href="#como-funciona">
            <span>Role para explorar</span>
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
                <p className="cd-site-kicker tracking-[0.25em]">White-Label · marca própria</p>
                <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">
                  Seu ambiente.
                  <br />
                  Sua identidade.
                </h2>
              </RevealText>
              <p className="mt-4 text-[15px] leading-relaxed text-[#475E7A]">
                Quem entra pelo seu endereço encontra a identidade da sua empresa. O modelo
                white-label permite personalizar o logo, as cores e a saudação, além de usar
                um domínio próprio.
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
                  <span>Acesso separado para a sua equipe</span>
                </span>
              </div>

              <div className="mt-7 rounded-2xl border border-[#D6E2F0] bg-[#F6F9FC] p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#475E7A]">
                  Veja com a sua marca
                </p>
                <p className="mt-1 text-xs text-[#475E7A]">Escolha uma empresa de exemplo:</p>
                <div className="mt-3 flex flex-wrap items-center gap-0.5 sm:gap-1" role="group" aria-label="Alternar empresa de exemplo">
                  {whiteLabelTenants.map((tenant, index) => (
                    <button
                      key={tenant.id}
                      type="button"
                      aria-pressed={activeTenantIndex === index}
                      onClick={() => setActiveTenantIndex(index)}
                      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-1.5 text-[10px] font-semibold transition-colors sm:gap-1 sm:px-2 ${
                        activeTenantIndex === index
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : 'border-[#D6E2F0] bg-white text-[#0B1F3A] hover:border-[#1D4ED8]/50'
                      }`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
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

                <div className="rounded-2xl border border-[#D6E2F0] bg-white p-5 sm:p-6">
                  <div className="flex items-center gap-3">
                    <span
                      className="grid h-11 w-11 flex-none place-items-center rounded-xl text-sm font-bold text-white"
                      style={{ backgroundColor: activeTenant.accent }}
                      aria-hidden="true"
                    >
                      {activeTenant.name.split(' ').map(word => word[0]).slice(0, 2).join('')}
                    </span>
                    <div className="min-w-0">
                      <strong className="block truncate text-sm text-[#0B1F3A]">{activeTenant.name}</strong>
                      <span className="text-[11px] text-[#475E7A]">Atendimento online · resposta na hora</span>
                    </div>
                    <span
                      className="ml-auto flex-none rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em]"
                      style={{ backgroundColor: activeTenant.surface, color: activeTenant.accent }}
                    >
                      Sua marca
                    </span>
                  </div>

                  <div className="mt-4 rounded-2xl px-4 py-3.5" style={{ backgroundColor: activeTenant.surface }}>
                    <p className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: activeTenant.accent }}>
                      Saudação da empresa
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[#0B1F3A]">“Olá! Como posso ajudar hoje?”</p>
                  </div>

                  <ul className="mt-4 grid gap-2.5 text-xs text-[#475E7A]">
                    <li className="flex items-start gap-2">
                      <Check size={14} className="mt-0.5 flex-none text-[#1D4ED8]" aria-hidden="true" />
                      <span>Logo, cores e saudação da sua empresa</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="mt-0.5 flex-none text-[#1D4ED8]" aria-hidden="true" />
                      <span>O cliente não vê a marca Circle em lugar nenhum</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="mt-0.5 flex-none text-[#1D4ED8]" aria-hidden="true" />
                      <span>Acesso separado para a sua equipe</span>
                    </li>
                  </ul>

                  <p className="mt-4 border-t border-[#D6E2F0] pt-3 text-[11px] leading-relaxed text-[#475E7A]">
                    Troque a empresa de exemplo e veja a identidade mudar na hora — é assim que o seu cliente vê.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* PLANOS & COMPARATIVO */}
        <section id="planos" className="cd-site-section" tabIndex={-1}>
          <div className="cd-section-heading flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between" data-reveal>
            <div>
              <p className="cd-site-kicker tracking-[0.25em]">Planos · implantação assistida</p>
              <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">Dois planos. Operação completa.</h2>
            </div>
            <p className="max-w-md text-[15px] leading-relaxed text-[#475E7A]">
              Atendimento omnichannel com IA e Central Humana no Profissional. Marca 100% própria, domínio dedicado e implantação assistida no Enterprise / White-Label.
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
                    <h3>{marketingPlans[plan.slug].title}</h3>
                    {plan.slug === 'profissional' && <span className="cd-plan-badge">Mais escolhido</span>}
                  </header>
                  <p className="mt-2 text-xs leading-relaxed text-[#475E7A]">{planTaglines[plan.slug]}</p>
                  <div className="cd-price">
                    {marketingPlans[plan.slug].startingAt && <span className="cd-price-prefix">A partir de</span>}
                    <span className="cd-price-amount">
                      {currency.format(marketingPlans[plan.slug].monthlyPriceCents / 100)}
                      {marketingPlans[plan.slug].startingAt ? '+' : ''} <small>/mês</small>
                    </span>
                  </div>
                  <p className="cd-plan-setup text-sm text-[#475E7A]">
                    {plan.setupFeeCents != null
                      ? `Configuração única: ${formatCents(plan.setupFeeCents)}${plan.slug === 'enterprise' ? ' · ou sob cotação personalizada' : ''}`
                      : plan.slug === 'enterprise'
                        ? 'Ou sob cotação personalizada, com implantação assistida'
                        : 'Configuração sob consulta'}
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
                    {plan.slug === 'enterprise' ? 'Solicitar proposta' : 'Contratar Profissional'}{' '}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </article>
              ))
            ) : (
              <p role="status" className="text-sm text-[#475E7A]">
                Os planos ainda não estão publicados. Solicite uma implantação para conversar com nossa equipe.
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
                    <th className="px-6 py-3.5 font-semibold text-[#1D4ED8]">Profissional</th>
                    <th className="px-6 py-3.5 font-semibold text-[#0B1F3A]">Enterprise / White-Label</th>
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
            <p className="cd-site-kicker tracking-[0.25em]">Sem susto no fim do mês</p>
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
              <p className="cd-site-kicker tracking-[0.25em]">Implantação assistida</p>
              <h2 className="mt-3 font-serif text-4xl font-normal leading-[0.95] tracking-tight text-[#0B1F3A] sm:text-5xl">
                Pronto para atender com a sua marca?
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[#475E7A]">
                Preencha os dados e nosso time configura tudo com você — sem você precisar entender de tecnologia: o ambiente, o chat no site, o WhatsApp e o treinamento da IA.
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
          <p className="cd-site-kicker tracking-[0.25em]">Studios Circle · plataforma matriz</p>
          <h2 className="font-serif text-[#0B1F3A] leading-[0.95] tracking-tight">Vamos colocar o seu atendimento no ar?</h2>
          <MagneticButton onClick={() => openLead()}>Solicitar implantação</MagneticButton>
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
            <a href="/widget">Testar o chat ao vivo</a>
            <button type="button" onClick={() => openLead()}>
              Solicitar implantação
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
          <Modal className="cd-lead-dialog" label="Solicitar implantação" onClose={closeModal}>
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
