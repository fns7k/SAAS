import { useEffect, useState } from 'react';
import { MagneticButton } from '../motion/MagneticButton';

export function ImmersiveFooter() {
  const [time, setTime] = useState('');
  useEffect(() => {
    const format = () => new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).format(new Date());
    setTime(format());
    const id = window.setInterval(() => setTime(format()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return <footer className="signal-footer">
    <div className="footer-top">
      <span>Fim do sinal</span>
      <span>São Paulo — {time || '--:--:--'}</span>
      <span>Circle Atendimento © 2026</span>
    </div>
    <h2>Vamos<br /><em>conversar?</em></h2>
    <MagneticButton href="/site">Conhecer o Circle Atendimento</MagneticButton>
    <nav aria-label="Rodapé"><a href="#inicio">Voltar ao topo</a><a href="/login">Entrar na plataforma</a></nav>
    <div className="footer-wordmark" aria-hidden="true">Circle.</div>
  </footer>;
}
