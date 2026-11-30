import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MapPin } from 'lucide-react';
import hero from '../../assets/vitazza-folhas-1496t-vd.webp';
import { Brand } from './Brand';
import { useBrand } from './TenantBrand';

export function LoginView({ busy, error, onSubmit }: {
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [visible, setVisible] = useState(false);
  const { brand } = useBrand();
  const EyeIcon = visible ? EyeOff : Eye;

  if (brand.slug === 'circle-desk') return <main className="cd-central-login">
    <section className="cd-central-login-card">
      <div className="cd-central-brand"><span>C</span><strong>Circle Desk</strong><small>by Circle Studios</small></div>
      <div className="cd-central-copy"><p className="cd-site-kicker">Acesso à plataforma</p><h1>Entre no seu<br /><em>ambiente de trabalho.</em></h1><p>Informe o nome ou código da sua empresa para continuar.</p></div>
      <form className="cd-central-form" onSubmit={onSubmit} aria-busy={busy}><label htmlFor="login-company">Empresa</label><input id="login-company" name="company" placeholder="ex.: vitazza" autoComplete="organization" autoFocus required /><button type="submit" disabled={busy}>{busy ? 'Localizando...' : 'Continuar'} <ArrowRight size={17}/></button>{error && <p className="vz-feedback" role="alert">{error}</p>}</form>
      <p className="cd-central-help">Sua empresa ainda não está no Circle Desk? <a href="/site#planos">Conheça a plataforma</a></p>
    </section><aside className="cd-central-visual"><span className="cd-central-orbit orbit-one"/><span className="cd-central-orbit orbit-two"/><div><span className="cd-mark">C</span><strong>Circle Desk</strong><p>Uma central para toda a sua operação.</p></div></aside>
  </main>;

  return <main className="vz-login">
    <section className="vz-login-content">
      <Brand showSubtitle={false} />
      <form className="vz-login-form" onSubmit={onSubmit} aria-busy={busy}>
        <div>
          <h1>Acesse sua conta</h1>
          <p>{location.pathname === '/login' ? 'Informe sua empresa para entrar no ambiente correto.' : 'Entre com seu e-mail e senha da equipe.'}</p>
        </div>
        {location.pathname === '/login' && <><label htmlFor="login-company">Empresa</label><div className="vz-login-field"><input id="login-company" name="company" placeholder="ex.: vitazza" autoComplete="organization" required /></div></>}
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
