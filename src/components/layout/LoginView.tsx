import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MapPin } from 'lucide-react';
import hero from '../../assets/vitazza-folhas-1496t-vd.webp';
import { Brand } from './Brand';

export function LoginView({ busy, error, onSubmit }: {
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [visible, setVisible] = useState(false);
  const EyeIcon = visible ? EyeOff : Eye;

  return <main className="vz-login">
    <section className="vz-login-content">
      <Brand />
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
      <p className="vz-login-foot"><LockKeyhole size={14} aria-hidden="true" /> Acesso da equipe Vitazza</p>
    </section>
    <figure className="vz-login-visual">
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
    </figure>
  </main>;
}
