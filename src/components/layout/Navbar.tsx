import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bell, Building2, ChevronDown, ChevronRight, ClipboardList, CreditCard, LogOut, Menu, Copy, Check, Phone, Settings2, ShieldCheck, Sparkles, UsersRound } from 'lucide-react';
import type { User } from '../../types';
import { Brand } from './Brand';
import { getView, type NavView } from './Sidebar';

export type AIStatus = { label: string; detail: string; state: 'configured' | 'disabled' | 'unknown' };

const roles: Record<User['role'], string> = { ADMIN: 'Administrador', SUPERVISOR: 'Supervisor', AGENT: 'Atendente', AUDITOR: 'Auditor' };
const profileLinks = [
  { view: 'company', title: 'Conta', icon: Building2 },
  { view: 'finance', title: 'Painel financeiro', icon: CreditCard },
  { view: 'handover', title: 'Cadastrar usuários', icon: UsersRound },
  { view: 'audit', title: 'Logs', icon: ClipboardList },
  { view: 'integrations', title: 'Segurança', icon: ShieldCheck },
  { view: 'dashboard', title: 'Lançamentos e atualizações', icon: Sparkles },
] as const;

export function Navbar({ currentUser, currentView, aiStatus, waiting, onOpenMenu, onQueue, onLogout, onNavigate, availableViews }: {
  currentUser: User;
  currentView: NavView;
  aiStatus: AIStatus;
  waiting?: number;
  onOpenMenu: () => void;
  onQueue: () => void;
  onLogout: () => void;
  onNavigate: (view: NavView) => void;
  availableViews: readonly NavView[];
}) {
  const header = useRef<HTMLElement>(null);
  const [account,setAccount]=useState<{name:string;id:string;canSwitch:boolean}>();
  const [channels,setChannels]=useState<{channel:string;enabled:boolean;configured:boolean;connected:boolean;active:number;total:number}[]>([]);
  const [channelsUnavailable,setChannelsUnavailable]=useState(false);
  const [copied,setCopied]=useState(false);
  const queueAvailable = availableViews.includes('inbox');
  useEffect(()=>{
    void fetch('/api/v1/account').then(r=>r.ok?r.json():undefined).then(data=>{
      if(data&&typeof data.name==='string'&&typeof data.id==='string')setAccount(data);
    }).catch(()=>{});
  }, []);
  useEffect(()=>{
    if (!queueAvailable) return;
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
  },[queueAvailable]);
  useEffect(() => {
    function closeMenus(event: PointerEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      header.current?.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(menu => {
        if (event instanceof PointerEvent && event.target instanceof Node && menu.contains(event.target)) return;
        const restoreFocus = event instanceof KeyboardEvent && menu.contains(document.activeElement);
        menu.open = false;
        if (restoreFocus) menu.querySelector('summary')?.focus();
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
  function openPage(button: HTMLButtonElement, target: NavView) {
    button.closest('details')?.removeAttribute('open');
    onNavigate(target);
  }

  return <header className="vz-navbar" ref={header}>
    <div className="vz-mobile-brand">
      <button className="vz-icon-button" type="button" onClick={onOpenMenu} aria-label="Abrir menu"><Menu size={21} /></button>
      <Brand />
    </div>
    {!!availableViews.length && <div className="vz-breadcrumb" aria-label="Localização na plataforma">
      <span>{view.section}</span><ChevronRight size={14} aria-hidden="true" /><strong>{view.title}</strong>
    </div>}
    <div className="vz-nav-actions">
      {queueAvailable && <details className="vz-popover">
        <summary className="vz-channels-trigger">Canais <ChevronDown size={14} aria-hidden="true" /></summary>
        <div className="vz-popover-panel">
          <strong className="vz-popover-title">Status dos canais</strong>
          {channelsUnavailable ? <p role="status">Status dos canais indisponível.</p> :
            channels.length === 0 ? <p role="status">Carregando status dos canais…</p> :
            <ul className="vz-channel-list">{channels.map(channel => <li key={channel.channel}>
              <span>{channel.channel}</span>
              <small data-connected={channel.connected}>{channel.active}/{channel.total} · {channel.connected ? 'Conectado' :
                channel.configured ? 'Desconectado' : 'Não configurado'}</small>
            </li>)}</ul>}
          <div className="vz-popover-actions">
            {availableViews.includes('calls') && <button type="button" onClick={event => openPage(event.currentTarget, 'calls')}><Phone size={16} aria-hidden="true" /> Webphone</button>}
            {availableViews.includes('integrations') && <button type="button" onClick={event => openPage(event.currentTarget, 'integrations')}><Settings2 size={16} aria-hidden="true" /> Configurar canais</button>}
          </div>
        </div>
      </details>}
      <span className="vz-ai-status" data-state={aiStatus.state} role="status" aria-label={aiStatus.detail} title={aiStatus.detail}>
        <span aria-hidden="true" /> <span className="vz-ai-label">{aiStatus.label}</span>
      </span>
      {queueAvailable && <details className="vz-popover">
        <summary className="vz-icon-button vz-bell" aria-label={waiting ? `Notificações. ${waiting} em espera` : 'Notificações'}>
          <Bell size={19} aria-hidden="true" />{!!waiting && <i aria-hidden="true" />}
        </summary>
        <div className="vz-popover-panel">
          <strong className="vz-popover-title">Notificações da fila</strong>
          <p>{waiting === undefined ? 'O status da fila está indisponível.' : waiting === 0 ? 'Nenhuma conversa aguarda atendimento.' :
            waiting === 1 ? '1 conversa aguarda atendimento.' : `${waiting} conversas aguardam atendimento.`}</p>
          <button type="button" onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            onQueue();
          }}>Abrir Central Humana <ArrowUpRight size={15} aria-hidden="true" /></button>
        </div>
      </details>}
      <details className="vz-popover vz-profile">
        <summary aria-label={`Perfil de ${currentUser.name}`}>
          <span className="vz-avatar" aria-hidden="true">{initials || 'V'}</span>
          <span className="vz-profile-name"><strong>{currentUser.name}</strong><small>{roles[currentUser.role]}</small></span>
          <ChevronDown size={14} className="vz-profile-chevron" aria-hidden="true" />
        </summary>
        <div className="vz-popover-panel">
          <div className="vz-popover-account">
            <strong className="vz-popover-title">{account?.name || 'Conta da empresa'}</strong>
            {account && <div className="vz-account-id">
              <span>ID <code>{account.id}</code></span>
              <button type="button" className="vz-copy-id" aria-label={copied ? 'ID copiado' : 'Copiar ID da conta'}
                title={copied ? 'ID copiado' : 'Copiar ID da conta'} onClick={() => {
                  void navigator.clipboard.writeText(account.id).then(() => setCopied(true)).catch(() => setCopied(false));
                }}>
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              </button>
            </div>}
          </div>
          <div className="vz-popover-user">
            <strong>{currentUser.name}</strong>
            <p>{currentUser.department} · {roles[currentUser.role]}</p>
          </div>
          <div className="vz-popover-actions">
            {profileLinks.filter(link => availableViews.includes(link.view) &&
              (link.view !== 'handover' || currentUser.role === 'ADMIN')).map(({ view: target, title, icon: Icon }) => <button key={target} type="button"
              onClick={event => openPage(event.currentTarget, target)}><Icon size={16} aria-hidden="true" />{title}</button>)}
            <button className="vz-logout-action" type="button" onClick={onLogout}><LogOut size={16} aria-hidden="true" /> Sair da conta</button>
          </div>
        </div>
      </details>
    </div>
  </header>;
}
