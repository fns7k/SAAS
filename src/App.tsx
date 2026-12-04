import { lazy, Suspense, useRef, useState, useEffect, type FormEvent } from 'react';
import { CalendarDays } from 'lucide-react';
import { Navbar, type AIStatus } from './components/layout/Navbar';
import { Sidebar, getView, navViews, viewAvailable, type NavView } from './components/layout/Sidebar';
import { LoginView } from './components/layout/LoginView';
import { Modal } from './components/layout/Modal';
import { StartupScreen } from './components/layout/StartupScreen';
import { api, ApiError, type PlanAccess } from './api/client';
import type { User } from './types';
import hero from './assets/vitazza-folhas-1496t-vd.webp';
import { useBrand } from './components/layout/TenantBrand';
import { canAccessModule, isManager } from './moduleAccess';
import { useScrollReveal } from './components/layout/useScrollReveal';

const InboxView = lazy(() => import('./components/inbox/InboxView').then(module => ({ default: module.InboxView })));
const WidgetSimulator = lazy(() => import('./components/widget/WidgetSimulator').then(module => ({ default: module.WidgetSimulator })));
const DashboardView = lazy(() => import('./components/dashboard/DashboardView').then(module => ({ default: module.DashboardView })));
const KnowledgeView = lazy(() => import('./components/knowledge/KnowledgeView').then(module => ({ default: module.KnowledgeView })));
const CatalogView = lazy(() => import('./components/catalog/CatalogView').then(module => ({ default: module.CatalogView })));
const AIConfigView = lazy(() => import('./components/ai-config/AIConfigView').then(module => ({ default: module.AIConfigView })));
const IntegrationsView = lazy(() => import('./components/integrations/IntegrationsView').then(module => ({ default: module.IntegrationsView })));
const PrivacyView = lazy(() => import('./components/privacy/PrivacyView').then(module => ({ default: module.PrivacyView })));
const AuditView = lazy(() => import('./components/audit/AuditView').then(module => ({ default: module.AuditView })));
const HandoverView = lazy(() => import('./components/docs/HandoverView').then(module => ({ default: module.HandoverView })));
const CompanyView = lazy(() => import('./components/company/CompanyView').then(module => ({ default: module.CompanyView })));
const FinanceView = lazy(() => import('./components/finance/FinanceView').then(module => ({ default: module.FinanceView })));
const WorkspaceView = lazy(() => import('./components/workspace/WorkspaceView').then(module => ({ default: module.WorkspaceView })));
const MasterView = lazy(() => import('./components/platform/MasterView').then(module => ({ default: module.MasterView })));

const checkingAI: AIStatus = { label: 'OpenAI', detail: 'Consultando status da IA', state: 'unknown' };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
const BACKGROUND_REFRESH_MS = 30_000;

export default function App() {
  const shell = useRef<HTMLDivElement>(null);
  const { brand, initialSession } = useBrand();
  const master = ['/master','/dev'].includes(location.pathname.replace(/\/$/,''));
  const [requestedView, setView] = useState<NavView>('inbox');
  const [user, setUser] = useState<User | null>();
  const [users, setUsers] = useState<User[]>([]);
  const [waiting, setWaiting] = useState<number>();
  const [aiStatus, setAIStatus] = useState(checkingAI);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [plan,setPlan] = useState<PlanAccess|null>();
  const userId = user?.id;
  const inboxAccess = Boolean(user && canAccessModule(user, 'inbox'));
  const staffDirectoryAccess = Boolean(user && (inboxAccess || canAccessModule(user, 'handover')));
  useScrollReveal(shell, `${userId ?? ''}:${requestedView}`);

  const [sessionCheck, setSessionCheck] = useState(0);
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    let active = true;
    const session = sessionCheck === 0 && initialSession ? initialSession : api.me();
    session.then(profile => { if (active) setUser(profile); }).catch(err => {
      if (!active) return;
      if (err instanceof ApiError && err.status === 401) setUser(null);
      else setSessionError('Não foi possível verificar sua sessão. Tente novamente.');
    });
    return () => { active = false; };
  }, [initialSession, sessionCheck]);

  useEffect(() => {
    if (!userId || master) return;
    let current = true;
    let inFlight = false;
    if (staffDirectoryAccess) api.getUsers().then(data => { if (current) setUsers(data); }).catch(() => {});
    const refresh = async (checkSession = true) => {
      if (inFlight) return;
      inFlight = true;
      try {
        const contract = api.getPlan().then(value => { if (current) setPlan(value); });
        const [queue, health, , profile] = await Promise.allSettled([
          inboxAccess ? api.getQueueCount() : Promise.resolve(undefined),
          api.getHealth(), contract, checkSession ? api.me() : Promise.resolve(undefined),
        ]);
        if (!current) return;
        if (profile.status === 'fulfilled' && profile.value) setUser(profile.value);
        else if (profile.status === 'rejected' && profile.reason instanceof ApiError && profile.reason.status === 401) setUser(null);
        if (queue.status === 'fulfilled') setWaiting(queue.value?.count);
        else {
          setWaiting(undefined);
        }
        if (health.status === 'fulfilled') {
          const { aiStatus: status, aiModel } = health.value;
          setAIStatus(status === 'CONFIGURED' ? { label: 'OpenAI configurada', detail: `${aiModel} · credencial configurada`, state: 'configured' } :
            { label: status === 'DISABLED' ? 'IA desativada' : 'IA sem credencial', detail: status === 'DISABLED' ? 'OpenAI desativada' : 'OpenAI sem credencial', state: 'disabled' });
        } else setAIStatus({ label: 'Status da IA indisponível', detail: 'Status da OpenAI indisponível', state: 'unknown' });
      } finally { inFlight = false; }
    };
    void refresh(false);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = setInterval(refreshWhenVisible, BACKGROUND_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [userId, inboxAccess, staffDirectoryAccess, master]);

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
      setUser((await api.login(String(form.get('email')), String(form.get('password')))).user);
    }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  if (user === undefined) return sessionError ?
    <main className="vz-module-card m-6"><p role="alert">{sessionError}</p>
      <button type="button" className="vz-primary-button mt-3" onClick={() => {
        setSessionError(''); setSessionCheck(attempt => attempt + 1);
      }}>Tentar novamente</button>
    </main> : <StartupScreen message="Verificando sessão…" />;
  if (!user) return <LoginView onSubmit={login} busy={busy} error={error} />;
  if (master) return user.platformAdmin ? <Suspense fallback={<StartupScreen message="Carregando Painel Dev…" />}><MasterView onLogout={async () => { await api.logout(); setUser(null); }} /></Suspense>
    : <main className="vz-module-card m-6"><p role="alert">O Painel Dev é restrito à administração da plataforma.</p><a href="/" className="underline">Voltar ao atendimento</a></main>;

  const availableViews = navViews.filter(module => canAccessModule(user, module) && viewAvailable(module, plan));
  const view = availableViews.includes(requestedView) ? requestedView : availableViews[0] ?? 'inbox';
  const hasViews = availableViews.length > 0;
  const managerAccess = isManager(user.role);
  const workspaceLookups = {
    inboxAccess,
    contactsAccess: availableViews.includes('contacts'),
    departmentsAccess: user.permissions?.['company.read'] === true,
  };

  const pages = {
    inbox: <InboxView currentUser={user} users={users} pollMs={1500} />,
    widget: <WidgetSimulator />,
    dashboard: <DashboardView />,
    knowledge: <KnowledgeView canEdit={managerAccess} />,
    catalog: <CatalogView canEdit={managerAccess} />,
    'ai-config': <AIConfigView canManageCredits={user.role === 'ADMIN'} />,
    integrations: <IntegrationsView canConfigure={user.role === 'ADMIN'} />,
    privacy: <PrivacyView currentUser={user} />,
    audit: <AuditView />,
    handover: <HandoverView currentUser={user} users={users} deliveriesAvailable={Boolean(plan?.orderManagement)}
      internalAvailable={Boolean(plan?.internalDepartments)} inboxAccess={inboxAccess}
      onUserCreated={profile => setUsers(previous => [...previous.filter(item => item.id !== profile.id), ...(profile.isActive ? [profile] : [])])} />,
    company: <CompanyView canEdit={Boolean(user.permissions?.['company.write'])} administrator={user.role === 'ADMIN'} plan={plan} />,
    finance: <FinanceView canEdit={Boolean(user.permissions?.['billing.write'])} />,
    contacts: <WorkspaceView moduleId="contacts" canManage={managerAccess} />,
    tickets: <WorkspaceView moduleId="tickets" canManage={managerAccess} {...workspaceLookups} />,
    calls: <WorkspaceView moduleId="calls" canManage={managerAccess} {...workspaceLookups} />,
    replies: <WorkspaceView moduleId="replies" canManage={managerAccess} />,
    automations: <WorkspaceView moduleId="automations" canManage={managerAccess} {...workspaceLookups} />,
    campaigns: <WorkspaceView moduleId="campaigns" canManage={managerAccess} {...workspaceLookups} />,
    funnels: <WorkspaceView moduleId="funnels" />,
    monitor: <WorkspaceView moduleId="monitor" />,
    analytics: <WorkspaceView moduleId="analytics" />,
    webhooks: <WorkspaceView moduleId="webhooks" canManage={user.permissions?.['integrations.write'] === true} />,
    'webhook-events': <WorkspaceView moduleId="webhook-events" />,
    'api-keys': <WorkspaceView moduleId="api-keys" canManage={user.permissions?.['integrations.write'] === true} />,
    agents: <WorkspaceView moduleId="agents" canManage={user.permissions?.['company.write'] === true} />,
  };

  function navigate(next: NavView) {
    if (!availableViews.includes(next)) return;
    setView(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }

  const navProps = { currentView: view, currentRole: user.role, waitingCount: waiting, onNavigate: navigate, plan,
    platformAdmin:user.platformAdmin,permissions:user.permissions };
  const page = getView(view);
  const inbox = hasViews && view === 'inbox';

  return <div ref={shell} className="vz-shell">
    <a className="vz-skip" href="#main-content">Ir para o conteúdo</a>
    <div className="vz-sidebar-desktop"><Sidebar {...navProps} /></div>
    {menuOpen && <Modal label="Menu da plataforma" className="vz-drawer" onClose={() => setMenuOpen(false)}>
      <Sidebar {...navProps} onClose={() => setMenuOpen(false)} />
    </Modal>}
    <div className="vz-workspace">
      <Navbar currentUser={user} currentView={view} aiStatus={aiStatus} waiting={waiting}
        onOpenMenu={() => setMenuOpen(true)} onQueue={() => navigate('inbox')} availableViews={availableViews}
        onNavigate={navigate} onLogout={async () => {
      try { await api.logout(); setUser(null); setView('inbox'); setUsers([]); setWaiting(undefined); setAIStatus(checkingAI); setError(''); }
      catch (err) { setError(err instanceof Error ? err.message : String(err)); }
      }} />
      <main className="vz-main" id="main-content">
        {error && <p role="alert" className="vz-feedback">{error}</p>}
        <header className={inbox ? 'vz-page-heading vz-inbox-hero' : 'vz-page-heading'}>
          {inbox && brand.slug === 'vitazza' && <img src={hero} alt="" width={1200} height={800} />}
          <div className="vz-heading-copy">
            {inbox && <p className="vz-heading-date"><CalendarDays size={14} aria-hidden="true" /> {dateFormat.format(new Date())}</p>}
            <h1>{hasViews ? page.title : 'Acesso ao painel'}</h1>
            {hasViews && <p>{page.description}</p>}
          </div>
        </header>
        <div key={view} className="vz-page-content" data-view={hasViews ? view : undefined}>
          {hasViews ? <Suspense fallback={<p role="status" className="vz-module-card">Carregando módulo…</p>}>{pages[view]}</Suspense> : <p className="vz-module-card">{plan === undefined ? 'Verificando os módulos disponíveis…' :
            'Seu perfil não tem acesso aos módulos disponíveis. Fale com a administração da empresa.'}</p>}
        </div>
      </main>
    </div>
  </div>;
}
