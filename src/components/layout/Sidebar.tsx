import {
  BookOpen, Bot, Building2, ChartNoAxesCombined, CreditCard, FileCheck2, History,
  MapPin, MessagesSquare, Package, Plug, ShieldCheck, SlidersHorizontal, X, Users, Ticket, Send, Workflow, ChartNoAxesColumn,
} from 'lucide-react';
import type { UserRole } from '../../types';
import { Brand } from './Brand';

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
    { id: 'api-keys', title: 'API e documentação', description: 'Crie credenciais e consulte os endpoints.', icon: SlidersHorizontal },
    { id: 'agents', title: 'Galeria de agentes', description: 'Ative perfis e habilidades disponíveis.', icon: Bot },
    { id: 'replies', title: 'Respostas rápidas', description: 'Gerencie respostas rápidas e templates.', icon: Send },
    { id: 'automations', title: 'Automações', description: 'Consulte regras persistidas de automação.', icon: Workflow },
    { id: 'campaigns', title: 'Campanhas', description: 'Gerencie campanhas de WhatsApp.', icon: Send },
    { id: 'knowledge', title: 'Base de Conhecimento', description: 'Gerencie as fontes consultadas pela IA e teste a recuperação de informações (RAG).', icon: BookOpen },
    { id: 'catalog', title: 'Catálogo de Produtos', description: 'Consulte e gerencie as especificações dos produtos Vitazza.', icon: Package },
    { id: 'ai-config', title: 'Configuração da IA', description: 'Ajuste o comportamento da assistente e teste suas respostas.', icon: SlidersHorizontal },
    { id: 'integrations', title: 'Canais & Integrações', description: 'Veja os canais disponíveis e teste suas conexões.', icon: Plug },
  ] },
  { name: 'Análise', items: [
    { id: 'funnels', title: 'Funil', description: 'Atendimentos por etapa atual.', icon: ChartNoAxesColumn },
    { id: 'monitor', title: 'Monitoramento', description: 'Filas e atendimentos em andamento.', icon: ChartNoAxesCombined },
    { id: 'analytics', title: 'Relacionamento e NPS', description: 'Resultados das avaliações dos clientes.', icon: ChartNoAxesCombined },
  ] },
  { name: 'Administração', items: [
    { id: 'company', title: 'Empresa', description: 'Gerencie os dados da Vitazza e as regras de atendimento.', icon: Building2 },
    { id: 'finance', title: 'Painel Financeiro', description: 'Acompanhe o plano, os créditos e as faturas da conta.', icon: CreditCard },
    { id: 'privacy', title: 'Privacidade & LGPD', description: 'Acompanhe solicitações de titulares e a política de retenção.', icon: ShieldCheck },
    { id: 'audit', title: 'Trilha de Auditoria', description: 'Consulte o histórico de ações registradas na plataforma.', icon: History },
    { id: 'handover', title: 'Transferência & Entrega', description: 'Coordene transferências, entregas e acessos da equipe.', icon: FileCheck2 },
  ] },
] as const;

export type NavView = typeof sections[number]['items'][number]['id'];
const views = sections.flatMap(section => section.items.map(item => ({ ...item, section: section.name })));
export const getView = (id: NavView) => views.find(view => view.id === id)!;

interface SidebarProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  waitingCount?: number;
  currentRole: UserRole;
  onClose?: () => void;
}

export function Sidebar({ currentView, onNavigate, waitingCount, currentRole, onClose }: SidebarProps) {
  return (
    <aside className="vz-sidebar">
      <div className="vz-sidebar-brand">
        <Brand inverse />
        {onClose && <button type="button" className="vz-icon-button" aria-label="Fechar menu" onClick={onClose}><X size={19} /></button>}
      </div>
      <nav className="vz-nav" aria-label="Módulos da plataforma">
        {sections.map(section => (
          <div key={section.name} className="vz-nav-group">
            <p>{section.name}</p>
            {section.items.filter(({ id }) => {
              if (id === 'ai-config') return currentRole === 'ADMIN' || currentRole === 'SUPERVISOR';
              return currentRole !== 'AGENT' || (id !== 'privacy' && id !== 'audit');
            }).map(({ id, title, icon: Icon }) => (
              <button type="button" key={id} onClick={() => onNavigate(id)} aria-current={currentView === id ? 'page' : undefined}>
                <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                <span>{title}</span>
                {id === 'inbox' && !!waitingCount && <span className="vz-nav-count">{waitingCount}</span>}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="vz-sidebar-foot">
        <span className="vz-location-icon"><MapPin size={16} aria-hidden="true" /></span>
        <div><strong>Mogi das Cruzes</strong><span>São Paulo, Brasil</span></div>
      </div>
    </aside>
  );
}
