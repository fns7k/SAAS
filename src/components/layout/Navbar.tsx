import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bell, ChevronDown, ChevronRight, FlaskConical, LogOut, Menu, Copy, Check, Phone } from 'lucide-react';
import type { User } from '../../types';
import { Brand } from './Brand';
import { getView, type NavView } from './Sidebar';

export type GeminiStatus = { label: string; detail: string; state: 'configured' | 'disabled' | 'unknown' };

const roles: Record<User['role'], string> = { ADMIN: 'Administrador', SUPERVISOR: 'Supervisor', AGENT: 'Operador', AUDITOR: 'Auditor' };

export function Navbar({ currentUser, currentView, aiStatus, waiting, onOpenMenu, onQueue, onLogout, onOpenWidgetModal, onNavigate }: {
  currentUser: User;
  currentView: NavView;
  aiStatus: GeminiStatus;
  waiting?: number;
  onOpenMenu: () => void;
  onQueue: () => void;
  onLogout: () => void;
  onOpenWidgetModal?: () => void;
  onNavigate?: (view: NavView) => void;
}) {
  const header = useRef<HTMLElement>(null);
  const [account,setAccount]=useState<{name:string;id:string;canSwitch:boolean}>();
  const [channels,setChannels]=useState<{channel:string;enabled:boolean;configured:boolean;connected:boolean;active:number;total:number}[]>([]);
  const [channelsUnavailable,setChannelsUnavailable]=useState(false);
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    void fetch('/api/v1/account').then(r=>r.ok?r.json():undefined).then(data=>{
      if(data&&typeof data.name==='string'&&typeof data.id==='string')setAccount(data);
    }).catch(()=>{});
    void fetch('/api/v1/channel-status').then(async r=>{
      if(!r.ok)throw new Error('Não foi possível consultar os canais.');
      const data:unknown=await r.json();
      if(!Array.isArray(data))throw new Error('Resposta de canais inválida.');
      setChannels(data);
      setChannelsUnavailable(false);
    }).catch(()=>{
      setChannels([]);
      setChannelsUnavailable(true);
    });
  },[]);
  useEffect(() => {
    function closeMenus(event: PointerEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      header.current?.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(menu => {
        if (event instanceof PointerEvent && event.target instanceof Node && menu.contains(event.target)) return;
        menu.open = false;
        if (event instanceof KeyboardEvent && menu.contains(document.activeElement)) menu.querySelector('summary')?.focus();
      });
    }
    document.addEventListener('pointerdown', closeMenus);
    document.addEventListener('keydown', closeMenus);
    return () => {
      document.removeEventListener('pointerdown', closeMenus);
      document.removeEventListener('keydown', closeMenus);
    };
  }, []);

  const initials = currentUser.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const view = getView(currentView);
  return <header className="vz-navbar" ref={header}>
    <div className="vz-mobile-brand">
      <button className="vz-icon-button" type="button" onClick={onOpenMenu} aria-label="Abrir menu"><Menu size={21} /></button>
      <Brand />
    </div>
    <div className="vz-breadcrumb" aria-label="Localização na plataforma">
      <span>{view.section}</span><ChevronRight size={14} aria-hidden="true" /><strong>{view.title}</strong>
    </div>
    <div className="vz-nav-actions">
      <details className="vz-popover"><summary className="vz-simulator-button">Canais <ChevronDown size={14}/></summary><div className="vz-popover-panel"><strong>Status dos canais</strong>{channelsUnavailable?<p role="status">Status dos canais indisponível.</p>:channels.length===0?<p role="status">Carregando status dos canais…</p>:channels.map(channel=><p key={channel.channel} className="flex items-center justify-between gap-3"><span>{channel.channel}</span><small>{channel.active}/{channel.total} · {channel.connected?'Conectado':channel.configured?'Desconectado':'Não configurado'}</small></p>)}<button type="button" onClick={()=>onNavigate?.('calls')}><Phone size={15}/> Webphone</button><button type="button" onClick={()=>onNavigate?.('integrations')}><ArrowUpRight size={15}/> Configurar canais</button></div></details>
      <span className="vz-ai-status" data-state={aiStatus.state} role="status" aria-label={aiStatus.detail} title={aiStatus.detail}>
        <span aria-hidden="true" /> <span className="vz-ai-label">{aiStatus.label}</span>
      </span>
      {onOpenWidgetModal && <button className="vz-simulator-button" type="button" aria-label="Abrir simulador do widget" onClick={onOpenWidgetModal}>
        <FlaskConical size={16} aria-hidden="true" /><span>Simular widget</span>
      </button>}
      <details className="vz-popover">
        <summary className="vz-icon-button vz-bell" aria-label={waiting ? `Notificações. ${waiting} em espera` : 'Notificações'}>
          <Bell size={19} aria-hidden="true" />{!!waiting && <i aria-hidden="true" />}
        </summary>
        <div className="vz-popover-panel">
          <strong>Notificações da fila</strong>
          <p>{waiting === undefined ? 'O status da fila está indisponível.' : waiting === 0 ? 'Nenhuma conversa aguarda atendimento.' :
            waiting === 1 ? '1 conversa aguarda atendimento.' : `${waiting} conversas aguardam atendimento.`}</p>
          <button type="button" onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            onQueue();
          }}>Abrir Central Humana <ArrowUpRight size={15} aria-hidden="true" /></button>
        </div>
      </details>
      <details className="vz-popover vz-profile">
        <summary aria-label={`Perfil de ${currentUser.name}`}>
          <span className="vz-avatar" aria-hidden="true">{initials || 'V'}</span>
          <span className="vz-profile-name"><strong>{currentUser.name}</strong><small>{roles[currentUser.role]}</small></span>
          <ChevronDown size={14} className="vz-profile-chevron" aria-hidden="true" />
        </summary>
        <div className="vz-popover-panel">
          <strong>{account?.name||'Conta da empresa'}</strong>
          <p>ID {account?.id||'—'} <button type="button" aria-label="Copiar ID da conta" onClick={()=>{if(account)void navigator.clipboard.writeText(account.id).then(()=>setCopied(true));}}>{copied?<Check size={14}/>:<Copy size={14}/>}</button></p>
          <strong>{currentUser.name}</strong>
          <p>{currentUser.department} · {roles[currentUser.role]}</p>
          <button type="button" onClick={()=>onNavigate?.('company')}>Conta</button><button type="button" onClick={()=>onNavigate?.('finance')}>Painel financeiro</button><button type="button" onClick={()=>onNavigate?.('handover')}>Cadastrar usuários</button><button type="button" onClick={()=>onNavigate?.('audit')}>Logs</button><button type="button" onClick={()=>onNavigate?.('integrations')}>Segurança</button><button type="button" onClick={()=>onNavigate?.('dashboard')}>Lançamentos e atualizações</button>
          <button type="button" onClick={onLogout}><LogOut size={16} aria-hidden="true" /> Sair da conta</button>
        </div>
      </details>
    </div>
  </header>;
}
