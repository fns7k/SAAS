import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MapPin } from 'lucide-react';
import { api } from '../../api/client';
import hero from '../../assets/vitazza-folhas-1496t-vd.webp';
import { Brand } from './Brand';
import { useBrand } from './TenantBrand';
import { useEntrance } from '../../animations';
import './workspace-login.css';

async function companyLoginUrl(company: string) {
  const { host, localLogin, platformLoginUrl } = await api.getTenantAccess(company);
  if (localLogin) return null;
  if (platformLoginUrl) return platformLoginUrl;
  if (!host) throw new Error('O endereço de acesso desta empresa está indisponível.');
  const port = host.endsWith('.localhost') && location.port ? ':' + location.port : '';
  return location.protocol + '//' + host + port + '/tenant-login';
}

const companyLookupError = (failure: unknown) =>
  failure instanceof Error ? failure.message : 'Não foi possível localizar a empresa.';
const companyCodePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function WorkspaceLogin({ companyCode, localWorkspace }: { companyCode?: string; localWorkspace: ReactNode }) {
  const page = useRef<HTMLElement>(null);
  useEntrance(page, 'section > .cd-workspace-brand, section > h1, section > p, section > form');
  const [error, setError] = useState('');
  const [showLocalWorkspace, setShowLocalWorkspace] = useState(false);

  useEffect(() => { document.title = 'Entrar | Circle Atendimento'; }, []);

  useEffect(() => {
    if (!companyCode) return;
    let active = true;
    void (async () => {
      try {
        const company = decodeURIComponent(companyCode).toLowerCase();
        if (!companyCodePattern.test(company))
          throw new Error('O código da empresa neste link é inválido.');
        const url = await companyLoginUrl(company);
        if (!active) return;
        if (url === null) setShowLocalWorkspace(true);
        else location.replace(url);
      } catch (failure) {
        if (active) setError(failure instanceof URIError ? 'O código da empresa neste link é inválido.' : companyLookupError(failure));
      }
    })();
    return () => { active = false; };
  }, [companyCode]);

  function openCompanyLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const company = String(form.get('company') || '').trim().toLowerCase();
    if (!companyCodePattern.test(company)) {
      setError('Informe um código de empresa válido.');
      return;
    }
    location.assign('/login/' + company);
  }

  if (showLocalWorkspace) return localWorkspace;

  return <main ref={page} className="cd-workspace-login">
    <section aria-labelledby="workspace-title">
      <div className="cd-workspace-brand"><img src="/studios-circle.svg" alt="" width="36" height="36" /> Circle Atendimento by Studios Circle</div>
      <h1 id="workspace-title">{companyCode ? 'Acesso da empresa' : 'Encontre sua empresa'}</h1>
      {companyCode ? <>
        <p role={error ? 'alert' : 'status'}>{error || 'Abrindo a tela de login da sua equipe…'}</p>
        {error && <a className="mt-4 inline-block" href="/login">Procurar empresa</a>}
      </> : <>
        <p>Digite o código da sua empresa para abrir a tela de login da sua equipe.</p>
        <form onSubmit={openCompanyLink}>
          <label htmlFor="login-company">Empresa</label>
          <input id="login-company" name="company" placeholder="Código da empresa" autoComplete="organization" required />
          {error && <p className="vz-feedback" role="alert">{error}</p>}
          <button type="submit">Continuar <ArrowRight size={17} aria-hidden="true" /></button>
        </form>
        <a href="/site">Conheça o Circle Atendimento</a>
      </>}
    </section>
    <footer>Studios Circle</footer>
  </main>;
}

export function LoginView({ busy, error, onSubmit }: {
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const page = useRef<HTMLElement>(null);
  useEntrance(page, '.vz-login-content, .vz-login-visual');
  const [visible, setVisible] = useState(false);
  const { brand, panelTheme } = useBrand();
  const EyeIcon = visible ? EyeOff : Eye;

  return <main ref={page} className="vz-login">
    <section className="vz-login-content">
      <Brand inverse={panelTheme === 'dark'} showSubtitle={false} />
      <form className="vz-login-form" onSubmit={onSubmit} aria-busy={busy}>
        <div>
          <h1>Acesse sua conta</h1>
          <p>Entre com seu e-mail e senha da equipe.</p>
        </div>
        <label htmlFor="login-email">E-mail</label>
        <div className="vz-login-field">
          <Mail size={18} aria-hidden="true" />
          <input id="login-email" name="email" type="email" placeholder="seu@email.com" autoComplete="username" required />
        </div>
        <label htmlFor="login-password">Senha</label>
        <div className="vz-login-field">
          <LockKeyhole size={18} aria-hidden="true" />
          <input id="login-password" name="password" type={visible ? 'text' : 'password'} placeholder="Digite sua senha" autoComplete="current-password" required />
          <button type="button" className="vz-icon-button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}>
            <EyeIcon size={18} aria-hidden="true" />
          </button>
        </div>
        {error && <p role="alert" className="vz-feedback">{error}</p>}
        <button type="submit" className="vz-primary-button vz-login-submit" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar na plataforma'} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </form>
      <p className="vz-login-foot"><LockKeyhole size={14} aria-hidden="true" /> Equipe {brand.name}</p>
    </section>
    {brand.slug === 'vitazza' ? <figure className="vz-login-visual">
      <div className="vz-login-showcase">
        <span className="vz-showcase-kicker">Catálogo Vitazza</span>
        <p className="vz-showcase-title">Mix Ideal</p>
        <div className="vz-showcase-stage">
          <img src={hero} alt="Centro de mesa Folhas em vidro verde translúcido" width={1200} height={800} fetchPriority="high" />
        </div>
      </div>
      <figcaption>
        <strong>Centro de mesa Folhas</strong>
        <span><MapPin size={14} aria-hidden="true" /> Mogi das Cruzes, SP</span>
      </figcaption>
    </figure> : <div className="vz-login-visual vz-tenant-login-brand"><Brand inverse showSubtitle={false} /></div>}
  </main>;
}
