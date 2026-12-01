import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Bot, Check, ChevronDown, MessageSquare, Palette, Send, ShieldCheck, Sparkles, Users } from 'lucide-react';

type Plan = {
  id:string; slug:string; name:string; monthlyPriceCents:number; setupFeeCents?:number|null; monthlyAICredits:number;
  maxAgents:number|null; maxDepartments:number|null; siteChat:boolean; whatsappMeta:boolean; customDomain:boolean;
};

type ExtraPackageCode = 'credits-3000'|'credits-10000';
const extraPackages:Array<{code:ExtraPackageCode;credits:number;priceCents:number}> = [
  {code:'credits-3000',credits:3000,priceCents:4900},
  {code:'credits-10000',credits:10000,priceCents:12900},
];
const legacySetupFees:Record<string,number> = {essencial:14900,profissional:29900};
const planOrder = ['essencial','profissional','enterprise'] as const;
type PlanSlug = (typeof planOrder)[number];
type MarketingPlan = Plan & {slug:PlanSlug};
const planTitles:Record<PlanSlug,string> = {
  essencial:'Essencial', profissional:'Profissional', enterprise:'Enterprise',
};
const planBenefits:Record<PlanSlug,string[]> = {
  essencial:[
    '3.000 Créditos de IA/mês','Até 3 atendentes','Até 3 setores',
    'Widget no site com logo e cores da empresa','Subdomínio empresa.circledesk.com.br',
    'Base de conhecimento básica','Encaminhamento automático para atendimento humano',
  ],
  profissional:[
    '10.000 Créditos de IA/mês','Até 10 atendentes','Até 10 setores, incluindo setores internos',
    'WhatsApp Oficial (Meta)','Domínio próprio: atendimento.empresa.com.br',
    'Catálogo de produtos conectado à IA','Respostas rápidas','Relatórios',
  ],
  enterprise:[
    '50.000 Créditos de IA/mês','Atendentes e setores ilimitados','White-Label completo',
    'Automações, Campanhas e Webhooks/API','Auditoria e LGPD',
    'Suporte dedicado de implantação',
  ],
};
const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
const features = [
  ['Chat Web Incorporável','Instale em uma linha e atenda no seu site.',MessageSquare],
  ['IA com conhecimento da empresa','Catálogo, documentos e transbordo humano.',Bot],
  ['Central humana multi-setor','Filas, notas internas e histórico completo.',Users],
  ['WhatsApp Oficial','Centralize o WhatsApp Meta no painel.',Send],
  ['White-Label e domínio próprio','Sua logo, cores e endereço exclusivo.',Palette],
  ['Gestão e auditoria','Indicadores, pedidos e privacidade.',ShieldCheck],
] as const;
const faqs = [
  ['Preciso trocar meu site?','Não. O widget é instalado com uma única linha de código.'],
  ['Posso usar meu próprio domínio?','Sim. Cada empresa pode usar subdomínio ou domínio próprio conforme o plano.'],
  ['Como funciona a IA?','Ela consulta os documentos e produtos da empresa e encaminha para humanos quando necessário.'],
  ['O WhatsApp é oficial?','Sim, pela plataforma oficial da Meta e credenciais da própria empresa.'],
];

function isPlan(value:unknown): value is Plan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Record<string,unknown>;
  return typeof plan.id === 'string' && typeof plan.slug === 'string' && typeof plan.name === 'string'
    && typeof plan.monthlyPriceCents === 'number' && typeof plan.monthlyAICredits === 'number'
    && (plan.setupFeeCents === undefined || typeof plan.setupFeeCents === 'number' || plan.setupFeeCents === null)
    && (typeof plan.maxAgents === 'number' || plan.maxAgents === null)
    && (typeof plan.maxDepartments === 'number' || plan.maxDepartments === null)
    && typeof plan.siteChat === 'boolean' && typeof plan.whatsappMeta === 'boolean'
    && typeof plan.customDomain === 'boolean';
}

function isMarketingPlan(plan:Plan|undefined):plan is MarketingPlan {
  return Boolean(plan && planOrder.some(slug=>slug===plan.slug));
}

export function LandingPage() {
  const [plans,setPlans] = useState<Plan[]>([]);
  const [plansLoading,setPlansLoading] = useState(true);
  const [plansError,setPlansError] = useState('');
  const [faq,setFaq] = useState<number|null>(null);
  const [modal,setModal] = useState(false);
  const [selectedPlanSlug,setSelectedPlanSlug] = useState('');
  const [selectedExtraPackage,setSelectedExtraPackage] = useState<ExtraPackageCode|''>('');
  const [sent,setSent] = useState(false);
  const [busy,setBusy] = useState(false);
  const [leadError,setLeadError] = useState('');
  const orderedPlans = planOrder.map(slug=>plans.find(plan=>plan.slug===slug)).filter(isMarketingPlan);

  function openLead(planSlug = '', packageCode:ExtraPackageCode|'' = '') {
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
      const data:unknown = await response.json();
      if (!Array.isArray(data) || !data.every(isPlan)) throw new Error('A resposta de planos está inválida.');
      setPlans(data.map(plan=>({
        ...plan,
        monthlyPriceCents:plan.slug==='enterprise'&&plan.monthlyPriceCents===0 ? 69900 : plan.monthlyPriceCents,
        setupFeeCents:plan.setupFeeCents === undefined ? (legacySetupFees[plan.slug] ?? null) : plan.setupFeeCents,
      })));
    } catch (failure) {
      setPlansError(failure instanceof Error ? failure.message : 'Não foi possível carregar os planos.');
    } finally { setPlansLoading(false); }
  }

  useEffect(() => { void loadPlans(); }, []);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (!data.planSlug) delete data.planSlug;
    if (!data.extraPackage) delete data.extraPackage;
    setBusy(true);
    setLeadError('');
    try {
      const response = await fetch('/api/v1/public/leads',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as {error?:string};
        throw new Error(result.error || 'Não foi possível enviar agora. Tente novamente.');
      }
      setSent(true);
    } catch (failure) {
      setLeadError(failure instanceof Error ? failure.message : 'Não foi possível enviar agora. Tente novamente.');
    } finally { setBusy(false); }
  }

  function closeModal() {
    setModal(false);
    setSelectedPlanSlug('');
    setSelectedExtraPackage('');
    setSent(false);
    setLeadError('');
  }

  return <main className="cd-site">
    <header className="cd-site-header">
      <a className="cd-site-logo" href="#inicio"><span>C</span> Circle Desk <small>by Circle Studios</small></a>
      <nav><a href="#recursos">Recursos</a><a href="#como-funciona">Como funciona</a><a href="#planos">Planos</a><a href="#faq">FAQ</a></nav>
      <div className="cd-site-actions"><a href="/login">Entrar</a><button onClick={()=>openLead()}>Solicitar demonstração</button></div>
    </header>
    <section id="inicio" className="cd-site-hero">
      <div>
        <p className="cd-site-kicker">Atendimento omnichannel com inteligência</p>
        <h1>Atenda com IA.<br/><span>Conquiste com pessoas.</span></h1>
        <p>O Circle Desk reúne chat, WhatsApp, equipe humana e conhecimento da sua empresa em uma central simples de operar.</p>
        <div className="cd-site-hero-actions"><button onClick={()=>openLead()}>Começar agora <ArrowRight size={17}/></button><a href="#como-funciona">Ver demonstração <ArrowRight size={17}/></a></div>
        <div className="cd-trust"><ShieldCheck size={16}/> Dados isolados por empresa · White-Label</div>
      </div>
      <div className="cd-mockup"><div className="cd-mockup-top"><i/><i/><i/><b>Central Humana</b></div><div className="cd-mockup-body"><aside><i/><i/><i/><i/></aside><div><small>ATENDIMENTO EM ANDAMENTO</small><h3>Como podemos ajudar?</h3><div className="cd-chat-line"/><div className="cd-chat-line short"/><div className="cd-chat-card"><Bot size={16}/> IA respondeu com base no catálogo</div></div></div></div>
    </section>
    <section className="cd-site-strip"><div><strong>Menos espera.</strong><span>Respostas mais rápidas.</span></div><div><strong>24/7 com IA.</strong><span>Humano quando importa.</span></div><div><strong>Uma operação.</strong><span>Todos os setores conectados.</span></div></section>
    <section id="recursos" className="cd-site-section">
      <p className="cd-site-kicker">Tudo em um só lugar</p><h2>Uma plataforma que acompanha<br/>o ritmo da sua empresa.</h2>
      <div className="cd-feature-grid-light">{features.map(([title,description,Icon])=><article key={title}><span><Icon size={20}/></span><h3>{title}</h3><p>{description}</p></article>)}</div>
    </section>
    <section id="como-funciona" className="cd-site-section cd-how">
      <p className="cd-site-kicker">Como funciona</p><h2>Do primeiro acesso ao atendimento<br/>em poucos passos.</h2>
      <div className="cd-steps"><div><b>01</b><h3>Crie sua empresa</h3><p>Personalize logo, cores, setores e equipe.</p></div><div><b>02</b><h3>Conecte seu conhecimento</h3><p>Adicione documentos, produtos e canais.</p></div><div><b>03</b><h3>Atenda e cresça</h3><p>IA e equipe trabalham juntas.</p></div></div>
    </section>
    <section id="planos" className="cd-site-section">
      <p className="cd-site-kicker">Planos para cada momento</p><h2>Comece do seu jeito.</h2>
      <div className="cd-plans" aria-busy={plansLoading}>
        {plansLoading ? <p role="status">Carregando planos...</p> : plansError ?
          <div role="alert"><p>{plansError}</p><button type="button" onClick={()=>void loadPlans()}>Tentar novamente</button></div> :
          orderedPlans.length ? orderedPlans.map(plan=><article key={plan.id} className={plan.slug==='profissional'?'featured':''}>
            {plan.slug==='profissional'&&<label>Mais escolhido</label>}
            <h3>{planTitles[plan.slug]}</h3>
            <div className="cd-price">{plan.slug==='enterprise'?'A partir de ':''}{currency.format(plan.monthlyPriceCents/100)}<small>/mês</small></div>
            <p className="cd-plan-setup text-sm text-slate-600">{plan.setupFeeCents == null ? 'Implantação sob consulta' :
              `Implantação única: ${currency.format(plan.setupFeeCents/100)}`}</p>
            <ul>{planBenefits[plan.slug].map(benefit=><li key={benefit}><Check size={15}/><span>{benefit}</span></li>)}</ul>
            <button onClick={()=>openLead(plan.slug)}>{plan.slug==='enterprise'?'Falar com vendas':'Contratar '+(plan.slug==='essencial'?'Essencial':'Profissional')} <ArrowRight size={16}/></button>
          </article>) : <p role="status">Os planos ainda não estão publicados. Solicite uma demonstração para conversar com nossa equipe.</p>}
      </div>
      {!plansLoading&&!plansError&&orderedPlans.length>0&&<div className="cd-plan-extras mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-slate-600">
        <p>Quando o saldo mensal acabar, é possível comprar recargas avulsas de Créditos de IA. Os créditos extras não expiram.</p>
        <p>Os valores exibidos são mensais. A plataforma não oferece contratação anual neste momento; consulte a equipe sobre condições de implantação em contratos anuais.</p>
      </div>}
      <div id="creditos-extras" className="mt-10 rounded-2xl border border-blue-100 bg-blue-50 p-6">
        <p className="cd-site-kicker">Créditos que não expiram</p>
        <h3 className="mt-2 text-2xl font-bold">Pacotes Extras de Créditos de IA</h3>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">Ao terminar o saldo mensal, os créditos extras entram automaticamente no consumo. Eles não expiram e são usados depois da franquia mensal.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {extraPackages.map(pack=><article key={pack.code} className="rounded-xl border border-blue-100 bg-white p-5">
            <h4 className="font-bold">+{pack.credits.toLocaleString('pt-BR')} Créditos de IA</h4>
            <p className="mt-2 text-2xl font-extrabold text-blue-700">{currency.format(pack.priceCents/100)}</p>
            <p className="text-sm text-slate-600">Recarga única · não expira</p>
            <button type="button" className="mt-4 w-full" onClick={()=>openLead('',pack.code)}>Solicitar pacote <ArrowRight size={16}/></button>
          </article>)}
        </div>
      </div>
    </section>
    <section id="faq" className="cd-site-section cd-faq">
      <p className="cd-site-kicker">Perguntas frequentes</p><h2>Você pergunta.<br/>A gente explica.</h2>
      {faqs.map(([question,answer],index)=><button className="cd-faq-item" key={question} aria-expanded={faq===index} onClick={()=>setFaq(faq===index?null:index)}>
        <span><strong>{question}</strong>{faq===index&&<em>{answer}</em>}</span><ChevronDown size={18}/>
      </button>)}
    </section>
    <footer className="cd-site-footer">
      <div><a className="cd-site-logo" href="#inicio"><span>C</span> Circle Desk</a><p>Atendimento inteligente para empresas.</p></div>
      <div><strong>Circle Studios</strong><a href="/login">Entrar na plataforma</a><a href="#recursos">Recursos</a></div>
      <div><strong>Acessos</strong><a href="https://app.circledesk.com.br">app.circledesk.com.br</a><a href="https://widget.circledesk.com.br">widget.circledesk.com.br</a></div>
      <small>© {new Date().getFullYear()} Circle Studios</small>
    </footer>
    {modal&&<div className="cd-lead-overlay"><form className="cd-lead-form" onSubmit={submit}>
      <button type="button" className="cd-close" onClick={closeModal} aria-label="Fechar">×</button>
      {sent ? <><Sparkles size={30}/><h2>Recebemos seu interesse!</h2><p>Nosso time entrará em contato.</p><button type="button" onClick={closeModal}>Fechar</button></> :
        <><p className="cd-site-kicker">Fale com nosso time</p><h2>Solicite uma demonstração</h2>
          {leadError&&<p role="alert">{leadError}</p>}
          <input name="name" placeholder="Seu nome" required maxLength={160}/>
          <input name="company" placeholder="Nome da empresa" required maxLength={160}/>
          <input name="whatsapp" placeholder="WhatsApp" required maxLength={40}/>
          <input name="email" type="email" placeholder="E-mail corporativo" required/>
          <select name="planSlug" value={selectedPlanSlug} onChange={event=>{setSelectedPlanSlug(event.target.value);setSelectedExtraPackage('');}}><option value="">Plano de interesse</option>{orderedPlans.map(plan=><option value={plan.slug} key={plan.id}>{plan.name}</option>)}</select>
          <select name="extraPackage" value={selectedExtraPackage} onChange={event=>{setSelectedExtraPackage(event.target.value as ExtraPackageCode|'');if(event.target.value)setSelectedPlanSlug('');}}>
            <option value="">Pacote extra (opcional)</option>{extraPackages.map(pack=><option key={pack.code} value={pack.code}>+{pack.credits.toLocaleString('pt-BR')} créditos · {currency.format(pack.priceCents/100)}</option>)}
          </select>
          <textarea name="message" placeholder="Conte sobre sua operação" rows={3} maxLength={4000}/>
          <button disabled={busy}>{busy?'Enviando...':'Enviar solicitação'} <ArrowRight size={16}/></button>
        </>}
    </form></div>}
  </main>;
}
