import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import './index.css';
import { TenantBrand } from './components/layout/TenantBrand';

import { StartupScreen } from './components/layout/StartupScreen';
import { isHostedPlatform } from '../shared/platformHosts';

const loadApp = () => import('./App');
const App = lazy(loadApp);
const WidgetSimulator = lazy(() => import('./components/widget/WidgetSimulator').then(module => ({ default: module.WidgetSimulator })));
const WorkspaceLogin = lazy(() => import('./components/layout/LoginView').then(module => ({ default: module.WorkspaceLogin })));
const LandingPage = lazy(() => import('./components/marketing/LandingPage').then(module => ({ default: module.LandingPage })));
const EditorialApp = lazy(() => import('./EditorialApp'));
const marketingHost = isHostedPlatform(location.hostname);
const marketing = location.pathname === '/site' || (marketingHost && location.pathname === '/');
const retryParameter = '_circle_retry';
let retryingLanding = false;

function recoverLandingChunk(failure: unknown) {
  if (retryingLanding) return true;
  if (!marketing || navigator.onLine === false) return false;
  const message = failure instanceof Error ? failure.message : String(failure);
  if (!/failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload css/i.test(message)) return false;
  const url = new URL(location.href);
  if (url.searchParams.has(retryParameter)) return false;
  retryingLanding = true;
  url.searchParams.set(retryParameter, String(Date.now()));
  location.replace(url.href);
  return true;
}

function clearLandingRetry() {
  const url = new URL(location.href);
  if (!url.searchParams.has(retryParameter)) return;
  url.searchParams.delete(retryParameter);
  history.replaceState(history.state, '', url);
}

window.addEventListener('vite:preloadError', event => {
  if (recoverLandingChunk((event as Event & { payload?: unknown }).payload)) event.preventDefault();
});

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (recoverLandingChunk(error)) return;
    console.error('Falha ao renderizar o Circle Atendimento', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', gap: 12, padding: 24, color: 'var(--foreground)', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <h1 style={{ margin: 0, fontSize: 22 }}>Não foi possível abrir a plataforma</h1>
      <p style={{ maxWidth: 640, margin: 0, color: 'var(--muted-foreground)' }}>Ocorreu um erro ao iniciar a interface. Recarregue a página; se continuar, envie esta mensagem ao suporte:</p>
      <pre style={{ maxWidth: 760, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', border: '1px solid var(--border)', borderRadius: 12, padding: 14, background: 'var(--card)' }}>{this.state.error}</pre>
      <button type="button" onClick={() => location.reload()} style={{ justifySelf: 'start', border: 0, borderRadius: 9, padding: '11px 16px', background: 'var(--primary)', color: 'var(--primary-foreground)', fontWeight: 700, cursor: 'pointer' }}>Recarregar</button>
    </main>;
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('O elemento #root não foi encontrado no documento.');
const rootElement = root;

function showStartupError(message: string) {
  rootElement.replaceChildren();
  const panel = document.createElement('main');
  panel.style.cssText = 'min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;color:var(--foreground);font:14px Inter,system-ui,sans-serif';
  const title = document.createElement('h1');
  title.textContent = 'Não foi possível abrir a plataforma';
  title.style.cssText = 'margin:0;font-size:22px';
  const detail = document.createElement('pre');
  detail.textContent = message;
  detail.style.cssText = 'max-width:760px;overflow-wrap:anywhere;white-space:pre-wrap;border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--card)';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.textContent = 'Recarregar';
  reload.style.cssText = 'justify-self:start;border:0;border-radius:9px;padding:11px 16px;background:var(--primary);color:var(--primary-foreground);font-weight:700;cursor:pointer';
  reload.addEventListener('click', () => location.reload());
  panel.append(title, detail, reload);
  rootElement.append(panel);
}

window.addEventListener('error', event => {
  console.error('Falha global ao iniciar o Circle Atendimento', event.error ?? event.message);
  showStartupError(event.message || 'Erro de JavaScript sem detalhes.');
});
window.addEventListener('unhandledrejection', event => {
  const reason = event.reason;
  if (recoverLandingChunk(reason)) {
    event.preventDefault();
    return;
  }
  const message = reason instanceof Error ? reason.message : String(reason);
  console.error('Falha assíncrona não tratada no Circle Atendimento', reason);
  showStartupError(message);
});

const embedded = location.pathname === '/widget';
const workspaceLogin = /^\/login(?:\/([^/]+))?\/?$/.exec(location.pathname);
if (!embedded && !marketing && location.pathname.replace(/\/$/, '') !== '/experiencia'
    && (!workspaceLogin || workspaceLogin[1] === 'vitazza')) {
  void loadApp().catch(() => {});
}
const tenantWorkspace = <TenantBrand embedded={embedded}>
  {embedded ? <WidgetSimulator embedded /> : <App />}
</TenantBrand>;
createRoot(rootElement).render(<AppErrorBoundary><Suspense fallback={<StartupScreen message="Carregando página…" />}>
  {location.pathname.replace(/\/$/, '') === '/experiencia' ? <EditorialApp /> : marketing ? <LandingPage onReady={clearLandingRetry} /> : workspaceLogin
    ? <WorkspaceLogin companyCode={workspaceLogin[1]} localWorkspace={tenantWorkspace} />
    : tenantWorkspace}
</Suspense></AppErrorBoundary>);
