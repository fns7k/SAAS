import { useState, useEffect, type FormEvent } from 'react';
import { CalendarDays, FlaskConical, LoaderCircle, X } from 'lucide-react';
import { Navbar, type AIStatus } from './components/layout/Navbar';
import { Sidebar, getView, viewAvailable, type NavView } from './components/layout/Sidebar';
import { LoginView } from './components/layout/LoginView';
import { Modal } from './components/layout/Modal';
import { InboxView } from './components/inbox/InboxView';
import { WidgetSimulator } from './components/widget/WidgetSimulator';
import { DashboardView } from './components/dashboard/DashboardView';
import { KnowledgeView } from './components/knowledge/KnowledgeView';
import { CatalogView } from './components/catalog/CatalogView';
import { AIConfigView } from './components/ai-config/AIConfigView';
import { IntegrationsView } from './components/integrations/IntegrationsView';
import { PrivacyView } from './components/privacy/PrivacyView';
import { AuditView } from './components/audit/AuditView';
import { HandoverView } from './components/docs/HandoverView';
import { CompanyView } from './components/company/CompanyView';
import { FinanceView } from './components/finance/FinanceView';
import { api, ApiError, type PlanAccess } from './api/client';
import type { User } from './types';
import hero from './assets/vitazza-folhas-1496t-vd.webp';
import { WorkspaceView } from './components/workspace/WorkspaceView';
import { useBrand } from './components/layout/TenantBrand';
import { MasterView } from './components/platform/MasterView';

const checkingAI: AIStatus = { label: 'OpenAI', detail: 'Consultando status da IA', state: 'unknown' };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });

export default function App() {
  const { brand } = useBrand();
  const master = ['/master','/dev'].includes(location.pathname.replace(/\/$/,''));
  const [view, setView] = useState<NavView>('inbox');
  const [user, setUser] = useState<User | null>();
  const [users, setUsers] = useState<User[]>([]);
  const [waiting, setWaiting] = useState<number>();
  const [pollMs, setPollMs] = useState(5000);
  const [aiStatus, setAIStatus] = useState(checkingAI);
  const [widget, setWidget] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [plan,setPlan] = useState<PlanAccess|null>();

  useEffect(() => {
    api.me().then(setUser).catch(err => {
      setUser(null);
      if (!(err instanceof ApiError && err.status === 401)) setError(err.message);
    });
    api.getWidgetConfig().then(data => setPollMs(data.pollMs)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user || master) return;
    let current = true;
    let inFlight = false;
    api.getUsers().then(data => { if (current) setUsers(data); }).catch(() => {});
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const [queue, health, contract] = await Promise.allSettled([
          api.getConversations({ status: 'WAITING_FOR_HUMAN' }), api.getHealth(), api.getPlan(),
        ]);
        if (!current) return;
        if (contract.status === 'fulfilled') setPlan(contract.value);
        if (queue.status === 'fulfilled') setWaiting(queue.value.length);
        else {
          setWaiting(undefined);
          if (queue.reason instanceof ApiError && queue.reason.status === 401) setUser(null);
        }
        if (health.status === 'fulfilled') {
          const { aiStatus: status, aiModel } = health.value;
          setAIStatus(status === 'CONFIGURED' ? { label: 'OpenAI configurada', detail: `${aiModel} · credencial configurada`, state: 'configured' } :
            { label: status === 'DISABLED' ? 'IA desativada' : 'IA sem credencial', detail: status === 'DISABLED' ? 'OpenAI desativada' : 'OpenAI sem credencial', state: 'disabled' });
        } else setAIStatus({ label: 'Status da IA indisponível', detail: 'Status da OpenAI indisponível', state: 'unknown' });
      } finally { inFlight = false; }
    };
    void refresh();
    const timer = setInterval(refresh, pollMs);
    return () => { current = false; clearInterval(timer); };
  }, [user, pollMs, master]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    function closeDrawer(event: MediaQueryListEvent) { if (event.matches) setMenuOpen(false); }
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      const company = String(form.get('company') || '').trim().toLowerCase();
      if (location.pathname === '/login' && company) {
        const response = await fetch('/api/v1/public/tenants/' + encodeURIComponent(company) + '/access');
        const data = await response.json();
        if (response.ok && data.localLogin === true) {
          location.assign('/tenant-login');
          return;
        }
        if (response.ok && data.platformLoginUrl) {
          location.assign(data.platformLoginUrl);
          return;
        }
        if (!response.ok || !data.host) throw new Error(data.error || 'Não foi possível localizar essa empresa.');
        const target = data.host + (data.host.endsWith('.localhost') && location.port ? ':' + location.port : '');
        location.assign(location.protocol + '//' + target + '/tenant-login');
        return;
      }
      setUser((await api.login(String(form.get('email')), String(form.get('password')))).user);
    }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  if (user === undefined) return <p className="vz-session-loading" role="status"><LoaderCircle size={20} className="animate-spin" /> Verificando sessão…</p>;
  if (!user) return <LoginView onSubmit={login} busy={busy} error={error} />;
  if (master) return user.platformAdmin ? <MasterView onLogout={async () => { await api.logout(); setUser(null); }} />
    : <main className="vz-module-card m-6"><p role="alert">O Painel Dev é restrito à administração da plataforma.</p><a href="/" className="underline">Voltar ao atendimento</a></main>;

  const pages = {
    inbox: <InboxView currentUser={user} users={users} pollMs={pollMs} />,
    widget: <WidgetSimulator />,
    dashboard: <DashboardView />,
    knowledge: <KnowledgeView canEdit={user.role === 'ADMIN' || user.role === 'SUPERVISOR'} />,
    catalog: <CatalogView canEdit={user.role === 'ADMIN' || user.role === 'SUPERVISOR'} />,
    'ai-config': <AIConfigView canManageCredits={user.role === 'ADMIN'} />,
    integrations: <IntegrationsView canConfigure={user.role === 'ADMIN'} />,
    privacy: <PrivacyView currentUser={user} />,
    audit: <AuditView />,
    handover: <HandoverView currentUser={user} users={users} deliveriesAvailable={Boolean(plan?.orderManagement)}
      internalAvailable={Boolean(plan?.internalDepartments)}
      onUserCreated={profile => setUsers(previous => [...previous.filter(item => item.id !== profile.id), ...(profile.isActive ? [profile] : [])])} />,
    company: <CompanyView canEdit={Boolean(user.permissions?.['company.write'])} administrator={user.role === 'ADMIN'} plan={plan} />,
    finance: <FinanceView canEdit={Boolean(user.permissions?.['billing.write'])} />,
    contacts: <WorkspaceView moduleId="contacts" canManage={user.role === 'ADMIN' || user.role === 'SUPERVISOR'} />,
    tickets: <WorkspaceView moduleId="tickets" />,
    calls: <WorkspaceView moduleId="calls" />,
    replies: <WorkspaceView moduleId="replies" />,
    automations: <WorkspaceView moduleId="automations" />,
    campaigns: <WorkspaceView moduleId="campaigns" />,
    funnels: <WorkspaceView moduleId="funnels" />,
    monitor: <WorkspaceView moduleId="monitor" />,
    analytics: <WorkspaceView moduleId="analytics" />,
    webhooks: <WorkspaceView moduleId="webhooks" />,
    'webhook-events': <WorkspaceView moduleId="webhook-events" />,
    'api-keys': <WorkspaceView moduleId="api-keys" />,
    agents: <WorkspaceView moduleId="agents" />,
  };

  function navigate(next: NavView) {
    setView(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }

  const navProps = { currentView: view, currentRole: user.role, waitingCount: waiting, onNavigate: navigate, plan,
    platformAdmin:user.platformAdmin,permissions:user.permissions };
  const page = getView(view);
  const inbox = view === 'inbox';

  return <div className="vz-shell">
    <a className="vz-skip" href="#main-content">Ir para o conteúdo</a>
    <div className="vz-sidebar-desktop"><Sidebar {...navProps} /></div>
    {menuOpen && <Modal label="Menu da plataforma" className="vz-drawer" onClose={() => setMenuOpen(false)}>
      <Sidebar {...navProps} onClose={() => setMenuOpen(false)} />
    </Modal>}
    <div className="vz-workspace">
      <Navbar currentUser={user} currentView={view} aiStatus={aiStatus} waiting={waiting}
        onOpenMenu={() => setMenuOpen(true)} onQueue={() => navigate('inbox')}
        onNavigate={navigate}
        onOpenWidgetModal={plan?.siteChat ? () => setWidget(true) : undefined} onLogout={async () => {
      try { await api.logout(); setUser(null); setView('inbox'); setWidget(false); setUsers([]); setWaiting(undefined); setAIStatus(checkingAI); setError(''); }
      catch (err) { setError(err instanceof Error ? err.message : String(err)); }
      }} />
      <main className="vz-main" id="main-content">
        {error && <p role="alert" className="vz-feedback">{error}</p>}
        <header className={inbox ? 'vz-page-heading vz-inbox-hero' : 'vz-page-heading'}>
          {inbox && brand.slug === 'vitazza' && <img src={hero} alt="" width={1200} height={800} />}
          <div className="vz-heading-copy">
            {inbox && <p className="vz-heading-date"><CalendarDays size={14} aria-hidden="true" /> {dateFormat.format(new Date())}</p>}
            <h1>{page.title}</h1>
            <p>{page.description}</p>
          </div>
        </header>
        <div className="vz-page-content" data-view={view}>{viewAvailable(view,plan) ? pages[view] : <p className="vz-module-card">Recurso indisponível no plano contratado.</p>}</div>
      </main>
    </div>
    {widget && plan?.siteChat && <Modal label="Simular Widget do Site" className="vz-widget-modal" onClose={() => setWidget(false)}>
      <header>
        <h2><FlaskConical size={18} aria-hidden="true" /> Simulador do Widget</h2>
        <button type="button" className="vz-icon-button" aria-label="Fechar simulador" onClick={() => setWidget(false)}><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="vz-widget-modal-content"><WidgetSimulator compact /></div>
    </Modal>}
  </div>;
}
