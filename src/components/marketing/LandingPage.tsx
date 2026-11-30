import { ArrowRight, Bot, MessageSquare, ShieldCheck, Sparkles } from 'lucide-react';

export function LandingPage() {
  return <main className="cd-landing">
    <nav className="cd-landing-nav"><strong><span className="cd-mark">C</span> Circle Desk</strong><a href="/login">Entrar <ArrowRight size={16} /></a></nav>
    <section className="cd-hero"><div><p className="cd-eyebrow">Atendimento inteligente para empresas</p><h1>Atenda melhor.<br /><em>Cresça mais.</em></h1><p className="cd-lead">Centralize conversas, equipe, IA e canais em uma única plataforma feita para a operação real da sua empresa.</p><div className="cd-actions"><a className="cd-primary" href="/login">Entrar na plataforma <ArrowRight size={17} /></a><a className="cd-secondary" href="#recursos">Conhecer recursos</a></div></div><div className="cd-hero-card"><Sparkles size={22} /><strong>Uma central para toda a empresa</strong><span>IA, atendimento humano e gestão em um só lugar.</span></div></section>
    <section id="recursos" className="cd-features"><p className="cd-eyebrow">Por que Circle Desk</p><h2>Operação simples.<br />Experiência profissional.</h2><div className="cd-feature-grid"><article><Bot /><h3>IA que ajuda de verdade</h3><p>Respostas inteligentes com sua base de conhecimento e encaminhamento humano quando necessário.</p></article><article><MessageSquare /><h3>Todos os canais conectados</h3><p>Organize conversas, contatos, setores e equipes sem perder o contexto.</p></article><article><ShieldCheck /><h3>Feito para cada empresa</h3><p>Marca, domínio, permissões e operação isolada para cada cliente.</p></article></div></section>
    <footer className="cd-landing-footer"><strong>Circle Studios</strong><span>Circle Desk · Atendimento inteligente</span></footer>
  </main>;
}
