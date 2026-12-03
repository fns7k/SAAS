import {
  BookOpen, Bot, Building2, ChartNoAxesCombined, CreditCard, FileCheck2, History,
  ArrowUpRight, ChevronDown, MessagesSquare, Package, Plug, ShieldCheck, SlidersHorizontal, X, Users, Ticket, Send, Workflow, ChartNoAxesColumn,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { UserRole } from '../../types';
import { Brand } from './Brand';
import { useBrand } from './TenantBrand';
import type { PlanAccess, PlanFeatures } from '../../api/client';
import { canAccessModule } from '../../moduleAccess';
import { useViewportEntrance } from '../../animations';

const sections = [
  { name: 'Atendimento', items: [
    { id: 'inbox', title: 'Central Humana', description: 'Acompanhe a fila, converse com clientes e organize os atendimentos.', icon: MessagesSquare },
    { id: 'contacts', title: 'Contatos e carteiras', description: 'Gerencie contatos, carteiras e etiquetas.', icon: Users },
    { id: 'tickets', title: 'Tickets', description: 'Acompanhe solicitações vinculadas aos atendimentos.', icon: Ticket },
    { id: 'calls', title: 'Webphone', description: 'Solicite chamadas pelo provedor telefônico configurado.', icon: MessagesSquare },
    { id: 'dashboard', title: 'Dashboard & Métricas', description: 'Acompanhe o volume e os resultados da operação.', icon: ChartNoAxesCombined },
    { id: 'widget', title: 'Simulador do Widget', description: 'Teste a experiência de atendimento que o cliente vê no site.', icon: Bot },
  ] },
  { name: 'Conhecimento e IA', items: [
    { id: 'webhooks', title: 'Webhooks', description: 'Gerencie endpoints e testes de entrega.', icon: Plug },
    { id: 'webhook-events', title: 'Histórico de webhooks', description: 'Consulte as tentativas de entrega dos eventos.', icon: History },
    { id: 'api-keys', title: 'API e documentação', description: 'Crie credenciais e consulte os endpoints.', icon: SlidersHorizontal },
    { id: 'agents', title: 'Galeria de agentes', description: 'Ative perfis e habilidades disponíveis.', icon: Bot },
    { id: 'replies', title: 'Respostas rápidas', description: 'Gerencie respostas rápidas e templates.', icon: Send },
    { id: 'automations', title: 'Automações', description: 'Consulte regras persistidas de automação.', icon: Workflow },
    { id: 'campaigns', title: 'Campanhas', description: 'Gerencie campanhas de WhatsApp.', icon: Send },
    { id: 'knowledge', title: 'Base de Conhecimento', description: 'Gerencie as fontes consultadas pela IA e teste a recuperação de informações (RAG).', icon: BookOpen },
    { id: 'catalog', title: 'Catálogo de Produtos', description: 'Consulte e gerencie as especificações dos produtos.', icon: Package },
    { id: 'ai-config', title: 'Configuração da IA', description: 'Ajuste o comportamento da assistente e teste suas respostas.', icon: SlidersHorizontal },
    { id: 'integrations', title: 'Canais & Integrações', description: 'Veja os canais disponíveis e teste suas conexões.', icon: Plug },
  ] },
  { name: 'Análise', items: [
    { id: 'funnels', title: 'Funil', description: 'Atendimentos por etapa atual.', icon: ChartNoAxesColumn },
    { id: 'monitor', title: 'Monitoramento', description: 'Filas e atendimentos em andamento.', icon: ChartNoAxesCombined },
    { id: 'analytics', title: 'Relacionamento e NPS', description: 'Resultados das avaliações dos clientes.', icon: ChartNoAxesCombined },
  ] },
  { name: 'Administração', items: [
    { id: 'company', title: 'Empresa', description: 'Gerencie a identidade, os setores e as regras de atendimento.', icon: Building2 },
    { id: 'finance', title: 'Painel Financeiro', description: 'Acompanhe o plano, os créditos e as faturas da conta.', icon: CreditCard },
    { id: 'privacy', title: 'Privacidade & LGPD', description: 'Acompanhe solicitações de titulares e a política de retenção.', icon: ShieldCheck },
    { id: 'audit', title: 'Trilha de Auditoria', description: 'Consulte o histórico de ações registradas na plataforma.', icon: History },
    { id: 'handover', title: 'Transferência & Entrega', description: 'Coordene transferências, entregas e acessos da equipe.', icon: FileCheck2 },
  ] },
] as const;

export type NavView = typeof sections[number]['items'][number]['id'];
const views = sections.flatMap(section => section.items.map(item => ({ ...item, section: section.name })));
export const getView = (id: NavView) => views.find(view => view.id === id)!;
export const navViews = views.map(view => view.id);
const planModules: Partial<Record<NavView,keyof PlanFeatures>> = {
  dashboard:'advancedReports', audit:'advancedReports', analytics:'advancedReports', monitor:'advancedReports',
  funnels:'advancedReports', widget:'siteChat', campaigns:'whatsappMeta', 'ai-config':'openaiAI',
};
export function viewAvailable(view: NavView, plan: PlanAccess|null|undefined) {
  const feature = planModules[view];
  return !feature || Boolean(plan?.[feature]);
}

interface SidebarProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  waitingCount?: number;
  currentRole: UserRole;
  onClose?: () => void;
  plan?:PlanAccess|null;
  platformAdmin?:boolean;
  permissions?:Record<string,boolean>;
}

export function Sidebar({ currentView, onNavigate, waitingCount, currentRole, onClose, plan, platformAdmin,permissions }: SidebarProps) {
  const sidebar = useRef<HTMLElement>(null);
  useViewportEntrance(sidebar, '.vz-nav-group > button:not(.vz-nav-section-toggle)');
  const { brand } = useBrand();
  const activeSection = sections.find(section => section.items.some(item => item.id === currentView))?.name;
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(activeSection ? [activeSection] : []));
  useEffect(() => {
    if (!activeSection) return;
    setOpenSections(previous => previous.has(activeSection) ? previous : new Set([...previous, activeSection]));
  }, [activeSection]);
  const toggleSection = (name: string) => setOpenSections(previous => {
    const next = new Set(previous);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  return (
    <aside ref={sidebar} className="vz-sidebar">
      <div className="vz-sidebar-brand">
        <Brand inverse showSubtitle={false} />
        {onClose && <button type="button" className="vz-icon-button" aria-label="Fechar menu" onClick={onClose}><X size={19} /></button>}
      </div>
      <nav className="vz-nav" aria-label="Módulos da plataforma">
        {sections.map(section => {
          const items = section.items.filter(({ id }) => viewAvailable(id, plan) &&
            canAccessModule({ role: currentRole, permissions }, id));
          if (!items.length) return null;
          return (
          <div key={section.name} className="vz-nav-group">
            <button type="button" className="vz-nav-section-toggle" onClick={() => toggleSection(section.name)} aria-expanded={openSections.has(section.name)}>
              <span>{section.name}</span><ChevronDown size={14} aria-hidden="true" />
            </button>
            {openSections.has(section.name) && items.map(({ id, title, icon: Icon }) => (
              <button type="button" key={id} onClick={() => onNavigate(id)} aria-current={currentView === id ? 'page' : undefined}>
                <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                <span>{title}</span>
                {id === 'inbox' && !!waitingCount && <span className="vz-nav-count">{waitingCount}</span>}
              </button>
            ))}
          </div>
          );
        })}
      </nav>
      {platformAdmin && <a href="/master" className="block rounded-lg border border-sidebar-border px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent">Painel Dev</a>}
      <a className="vz-sidebar-product" href="/site">
        <img src="/studios-circle.svg" alt="" width={28} height={28} />
        <span><strong>Circle Atendimento</strong><small>by Studios Circle</small></span>
        <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    </aside>
  );
}
