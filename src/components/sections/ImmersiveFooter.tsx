import { MagneticButton } from '../motion/MagneticButton';

export function ImmersiveFooter() {
  return <footer className="editorial-footer text-center">
    <h2>Vamos conversar?</h2><MagneticButton href="/site">Conhecer o Circle Atendimento</MagneticButton>
    <nav aria-label="Rodapé"><a href="#inicio">Voltar ao topo</a><a href="/login">Entrar na plataforma</a></nav>
    <div className="editorial-wordmark" aria-hidden="true">Circle.</div>
  </footer>;
}
