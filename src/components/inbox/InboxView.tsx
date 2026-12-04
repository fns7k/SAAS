import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRightLeft, BookOpen, ChevronRight, CircleCheck, Clock3, Inbox, Info, ListFilter, LockKeyhole, MessageCircle, MessagesSquare, PanelRight, Search, Send, Sparkles, StickyNote, UserRound } from 'lucide-react';
import { api } from '../../api/client';
import { TransferFields } from './TransferFields';
import type { ChannelType, Conversation, ConversationStatus, Disposition, HandoffReasonType, User } from '../../types';
import { useViewportEntrance } from '../../animations';
import './inbox.css';

const statuses: Record<ConversationStatus, string> = {
  BOT_ACTIVE: 'Com a IA', WAITING_FOR_HUMAN: 'Na fila', HUMAN_ACTIVE: 'Em atendimento',
  WAITING_FOR_CUSTOMER: 'Aguardando cliente', RESOLVED: 'Resolvido', CLOSED: 'Encerrado',
};
const statusStyles: Record<ConversationStatus, string> = {
  BOT_ACTIVE: 'ai', WAITING_FOR_HUMAN: 'queue', HUMAN_ACTIVE: 'active',
  WAITING_FOR_CUSTOMER: 'queue', RESOLVED: 'done', CLOSED: 'done',
};
const channels: Record<ChannelType, string> = { WIDGET: 'Chat do site', WHATSAPP: 'WhatsApp', EMAIL: 'E-mail', API: 'API' };
const handoffReasons: Record<HandoffReasonType, string> = {
  EXPLICIT_REQUEST: 'Solicitação do cliente', LOW_CONFIDENCE: 'Baixa confiança da IA',
  COMPLAINT_OR_DAMAGE: 'Reclamação ou avaria', WHOLESALE_NEGOTIATION: 'Negociação de atacado',
  SENSITIVE_DATA: 'Dados sensíveis', UNRESOLVED_DISPUTE: 'Pendência sem resolução',
  OUT_OF_SCOPE: 'Fora do escopo da IA', AUTOMATION_RULE: 'Regra de automação', AI_UNAVAILABLE: 'IA indisponível', AI_CREDITS_EXHAUSTED: 'Créditos de IA esgotados',
};
const filters = [['ALL', 'Todas'], ['WAITING_FOR_HUMAN', 'Na fila'], ['OPEN', 'Em aberto'], ['BOT_ACTIVE', 'IA'], ['DONE', 'Resolvidas']] as const;
const panes = [['queue', 'Fila', Inbox], ['chat', 'Conversa', MessageCircle], ['case', 'Detalhes', PanelRight]] as const;
const time = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function queueTime(value: string) {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function ContactAvatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = (words[0]?.[0] ?? '') + (words.length > 1 ? words.at(-1)?.[0] ?? '' : '');
  return <span className="vit-inbox-avatar" aria-hidden="true">{initials ? initials.toLocaleUpperCase('pt-BR') : <UserRound size={18} />}</span>;
}

function StatusBadge({ status }: { status: ConversationStatus }) {
  return <span className="vit-inbox-badge" data-tone={statusStyles[status]}>{statuses[status]}</span>;
}

function EmptyChat({ loading, failed, retry }: { loading: boolean; failed: boolean; retry: () => void }) {
  if (loading && !failed) return <div className="vit-inbox-empty" role="status"><span className="vit-inbox-spinner" />Carregando histórico…</div>;
  return <div className="vit-inbox-empty vit-inbox-empty--hero">
    <div className="vit-inbox-empty-art" aria-hidden="true">
      <div className="vit-inbox-empty-orbit" />
      <div className="vit-inbox-empty-icon"><MessagesSquare size={39} strokeWidth={1.55} /></div>
      <span className="vit-inbox-art-sparkle"><Sparkles size={16} /></span>
      <span className="vit-inbox-art-dot" />
    </div>
    <h4>{failed ? 'Não foi possível abrir a conversa' : 'Nenhuma conversa selecionada'}</h4>
    <p>{failed ? 'Tente carregar o histórico novamente.' : 'Selecione uma conversa na fila para acompanhar o atendimento.'}</p>
    {failed && <button className="vit-inbox-button" type="button" onClick={retry}>Tentar novamente</button>}
  </div>;
}

export function InboxView({ currentUser, users, pollMs }: { currentUser: User; users: User[]; pollMs: number }) {
  const inbox = useRef<HTMLElement>(null);
  const realtimePollMs = Math.max(1000, Math.min(pollMs, 1500));
  useViewportEntrance(inbox, [
    '.vit-inbox-message', '.vit-inbox-list > li', '.vit-inbox-chat-header',
    '.vit-inbox-case-profile', '.vit-inbox-case-group', '.vit-inbox-empty-art',
    '.vit-inbox-composer', '.vit-inbox-note',
  ].join(','));
  const [list, setList] = useState<Conversation[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [sectors,setSectors] = useState<string[]>([]);
  const [dispositions,setDispositions] = useState<Disposition[]>([]);
  const [closingStatus,setClosingStatus] = useState<ConversationStatus|null>(null);
  const [dispositionId,setDispositionId] = useState('');
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof api.getConversation>>>();
  const [tab, setTab] = useState<'case'|'notes'>('case');
  const canReadNotes = currentUser.permissions?.['notes.read'] === true;
  const canWriteNotes = currentUser.permissions?.['notes.write'] === true;
  const canOpenNotes = canReadNotes || canWriteNotes;
  const notesOpen = canOpenNotes && tab === 'notes';
  const canReadContact = currentUser.permissions?.['contacts.read_sensitive'] === true;
  const [pane, setPane] = useState<(typeof panes)[number][0]>('queue');
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [detailFailure, setDetailFailure] = useState<{ id: string; message: string }>();
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const transcript = useRef<HTMLDivElement>(null);
  const selection = useRef('');
  selection.current = selected;
  const afterMessageId = detail?.conversation.id === selected ? detail.messages.at(-1)?.id : undefined;
  // Kept in a ref so a new message does not rebuild the polling effect and restart its timer.
  const cursor = useRef<string | undefined>(undefined);
  cursor.current = afterMessageId;

  useEffect(() => {
    api.getDepartments().then(departments => setSectors(departments.map(item => item.name))).catch(() => {});
    api.getDispositions().then(setDispositions).catch(error => setActionError(error instanceof Error ? error.message : 'Não foi possível carregar as tabulações.'));
  },[]);

  useEffect(() => {
    let live = true;
    let pending = false;
    const load = async () => {
      if (document.visibilityState !== 'visible' || pending) return;
      pending = true;
      try {
        const conversations = await api.getConversations({ status: filter === 'ALL' ? undefined : filter, search, department:sector||undefined });
        if (!live) return;
        setListError('');
        setList(conversations);
        setSelected(previous => conversations.some(item => item.id === previous) ? previous : conversations[0]?.id ?? '');
      } catch (err) { if (live) setListError(err instanceof Error ? err.message : String(err)); }
      finally { pending = false; if (live) setLoading(false); }
    };
    const delay = search ? setTimeout(load, 200) : undefined;
    if (!search) void load();
    const timer = setInterval(load, realtimePollMs);
    document.addEventListener('visibilitychange', load);
    return () => {
      live = false;
      clearTimeout(delay);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [filter, search, refresh, realtimePollMs, sector]);

  useEffect(() => {
    if (!selected || busy) return;
    let live = true;
    let pending = false;
    const load = async () => {
      if (document.visibilityState !== 'visible' || pending) return;
      pending = true;
      const after = cursor.current;
      try {
        const data = await api.getConversation(selected, after);
        if (live) {
          setDetail(previous => {
            const existing = after && previous?.conversation.id === selected ? previous.messages : [];
            const known = new Set(existing.map(message => message.id));
            return {
              ...data,
              messages: after ? [...existing, ...data.messages.filter(message => !known.has(message.id))] : data.messages,
              internalNotes: data.internalNotes,
            };
          });
          setDetailFailure(undefined);
        }
      } catch (err) { if (live) setDetailFailure({ id: selected, message: err instanceof Error ? err.message : String(err) }); }
      finally { pending = false; }
    };
    void load();
    const timer = setInterval(load, realtimePollMs);
    document.addEventListener('visibilitychange', load);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [selected, refresh, realtimePollMs, busy]);

  const active = detail?.conversation.id === selected ? detail : undefined;
  const lastMessage = active?.messages.at(-1)?.id;
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [selected, lastMessage, pane]);

  async function run(action: () => Promise<unknown>, form?: HTMLFormElement) {
    if (busy) return;
    const id = selected;
    setBusy(true); setActionError('');
    try {
      await action();
      form?.reset();
      const data = await api.getConversation(id);
      if (selection.current === id) setDetail({
        ...data,
        messages: Array.isArray(data.messages) ? data.messages : [],
        internalNotes: Array.isArray(data.internalNotes) ? data.internalNotes : [],
      });
      setRefresh(previous => previous + 1);
    } catch (err) { setActionError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<unknown>) {
    event.preventDefault();
    const form = event.currentTarget;
    void run(() => action(new FormData(form)), form);
  }

  async function removeConversation(item: Conversation) {
    if (busy || !window.confirm(`Excluir a conversa de ${item.contactName}? O histórico e as notas internas serão apagados permanentemente.`)) return;
    setBusy(true);
    setActionError('');
    try {
      await api.deleteConversation(item.id);
      setList(previous => previous.filter(entry => entry.id !== item.id));
      setSelected(previous => previous === item.id ? '' : previous);
      setDetail(previous => previous?.conversation.id === item.id ? undefined : previous);
      setRefresh(previous => previous + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível excluir a conversa.');
    } finally {
      setBusy(false);
    }
  }

  const c = active?.conversation;
  const writable = currentUser.role !== 'AUDITOR';
  const ongoing = c && !['RESOLVED','CLOSED'].includes(c.status);
  const human = c && ['HUMAN_ACTIVE','WAITING_FOR_CUSTOMER'].includes(c.status);
  const canManage = writable && (!c?.assignedUserId || c.assignedUserId === currentUser.id || currentUser.role !== 'AGENT');
  const detailError = detailFailure?.id === selected ? detailFailure.message : '';
  const confidence = c?.confidenceScore == null ? undefined : Math.round(c.confidenceScore * 100);
  const canReply = human && c.assignedUserId === currentUser.id && writable;
  const hasFilters = search.trim() || filter !== 'ALL';

  function selectConversation(id: string) {
    setSelected(id);
    setTab('case');
    setActionError('');
    setClosingStatus(null);
    setPane('chat');
  }

  return <section ref={inbox} className="vit-inbox" aria-label="Caixa de entrada">
    {(actionError || detailError) && <div role="alert" className="vit-inbox-error"><Info size={17} />{actionError || detailError}</div>}

    <div className="vit-inbox-mobile">
      {panes.map(([value, label, Icon]) =>
        <button key={value} type="button" aria-pressed={pane === value} onClick={() => setPane(value)}>
          <Icon size={16} />{label}
        </button>
      )}
    </div>

    <div className="vit-inbox-grid" data-pane={pane}>
      <section className="vit-inbox-pane vit-inbox-queue" aria-labelledby="inbox-queue-heading">
        <div className="vit-inbox-queue-tools">
          <div className="vit-inbox-pane-heading">
            <span className="vit-inbox-heading-icon"><Inbox size={17} /></span>
            <h3 id="inbox-queue-heading">Caixa de entrada</h3>
            {!loading && !listError && <span className="vit-inbox-count" aria-label={list.length + ' conversas'}>{list.length}</span>}
          </div>
          <label className="vit-inbox-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Buscar conversas" placeholder="Buscar conversas…" maxLength={255}
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label className="text-sm">Setor<select className="vz-form-field ml-2 rounded-lg border p-1" value={sector} onChange={event => setSector(event.target.value)}>
            <option value="">Todos os setores</option>
            {[...new Set([...sectors,...list.map(item => item.department).filter((name): name is string => Boolean(name))])].sort()
              .map(item => <option value={item} key={item}>{item}</option>)}
          </select></label>
          <div className="vit-inbox-filters" role="group" aria-label="Filtrar por status">
            <ListFilter size={15} aria-hidden="true" />
            {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value}
              onClick={() => setFilter(value)}>{label}</button>)}
          </div>
        </div>
        <div className="vit-inbox-scroll vit-inbox-queue-body">
          {loading && <div className="vit-inbox-queue-skeleton" role="status" aria-label="Carregando conversas">
            {[0, 1, 2].map(key => <span key={key} />)}
          </div>}
          {listError && <div className="vit-inbox-queue-empty" role="alert">
            <Info size={21} /><strong>Falha ao carregar a fila</strong>
            <p>{listError}</p>
            <button className="vit-inbox-link" type="button" onClick={() => setRefresh(previous => previous + 1)}>Tentar novamente</button>
          </div>}
          {!loading && !listError && list.length === 0 && <div className="vit-inbox-queue-empty">
            <Inbox size={23} strokeWidth={1.55} />
            <strong>{hasFilters ? 'Nenhum resultado' : 'Nenhuma conversa'}</strong>
            <p>{hasFilters ? 'Tente outro termo ou filtro.' : 'Os atendimentos recebidos aparecerão aqui.'}</p>
            {hasFilters && <button className="vit-inbox-link" type="button" onClick={() => { setFilter('ALL'); setSearch(''); }}>Limpar filtros</button>}
          </div>}
          <ul className="vit-inbox-list">{list.map(item => <li key={item.id}>
            <button type="button" aria-pressed={selected === item.id} className="vit-inbox-list-item" onClick={() => selectConversation(item.id)}>
              <ContactAvatar name={item.contactName} />
              <div className="min-w-0">
                <strong className="vit-inbox-truncate" title={item.contactName}>{item.contactName}</strong>
                <span className="vit-inbox-list-subject vit-inbox-truncate">{item.subject || channels[item.channel]}</span>
                <div className="vit-inbox-badges">
                  <StatusBadge status={item.status} />
                  {item.priority === 'URGENT' && <span className="vit-inbox-badge" data-tone="danger">Urgente</span>}
                  {item.priority === 'HIGH' && <span className="vit-inbox-badge" data-tone="queue">Prioridade alta</span>}
                </div>
              </div>
              <time dateTime={item.lastMessageAt} title={time(item.lastMessageAt)}>{queueTime(item.lastMessageAt)}</time>
            </button>
          </li>)}</ul>
        </div>
      </section>

      <section className="vit-inbox-pane vit-inbox-chat" aria-label="Conversa">
        {c && active ? <Fragment key={c.id}>
          <header className="vit-inbox-chat-header">
            <div className="vit-inbox-contact">
              <ContactAvatar name={c.contactName} />
              <div className="min-w-0">
                <h3 className="vit-inbox-truncate" title={c.contactName}>{c.contactName}</h3>
                <div className="vit-inbox-contact-meta">{channels[c.channel]}<span aria-hidden="true">·</span><StatusBadge status={c.status} /></div>
              </div>
            </div>
            {canManage && <div className="vit-inbox-actions" aria-label="Ações da conversa">
              {closingStatus ? <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
                event.preventDefault();
                void run(() => api.updateStatus(c.id,closingStatus,dispositionId || undefined));
                setClosingStatus(null);
              }}>
                <label className="sr-only" htmlFor="conversation-disposition">Tabulação</label>
                <select id="conversation-disposition" className="vit-inbox-field" value={dispositionId} onChange={event => setDispositionId(event.target.value)}>
                  <option value="">Sem tabulação</option>
                  {dispositions.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <button className="vit-inbox-button" disabled={busy}>Confirmar encerramento</button>
                <button type="button" className="vit-inbox-secondary" disabled={busy} onClick={() => setClosingStatus(null)}>Cancelar</button>
              </form> : <>
                {ongoing && c.assignedUserId !== currentUser.id && <button type="button" className="vit-inbox-button" disabled={busy} onClick={() => void run(() => api.takeControl(c.id))}><UserRound size={15} /> Assumir Agora</button>}
                {human && <button type="button" className="vit-inbox-secondary" disabled={busy} onClick={() => void run(() => api.returnToBot(c.id))}><Sparkles size={14} /> Devolver à IA</button>}
                {ongoing && <button type="button" className="vit-inbox-secondary" disabled={busy} onClick={() => { setDispositionId(c.dispositionId ?? ''); setClosingStatus('RESOLVED'); }}><CircleCheck size={14} /> Resolver</button>}
                {c.status === 'RESOLVED' && <button type="button" className="vit-inbox-secondary" disabled={busy} onClick={() => { setDispositionId(c.dispositionId ?? ''); setClosingStatus('CLOSED'); }}>Encerrar</button>}
                {!ongoing && <button type="button" className="vit-inbox-secondary" disabled={busy} onClick={() => void run(() => api.returnToBot(c.id))}><Sparkles size={14} /> Reabrir com IA</button>}
              </>}
            </div>}
          </header>
          <div ref={transcript} role="log" aria-label="Histórico da conversa" className="vit-inbox-scroll vit-inbox-transcript" tabIndex={0}>
            {active.messages.length === 0 && <div className="vit-inbox-empty"><MessageCircle size={25} />Nenhuma mensagem recebida.</div>}
            {active.messages.map(message => <article key={message.id} className="vit-inbox-message" data-sender={message.senderType}>
              <div className="vit-inbox-message-meta">
                {message.senderType === 'BOT' && <Sparkles size={13} />}
                {message.isInternal && <LockKeyhole size={13} aria-label="Mensagem interna" />}
                <strong>{message.senderName}</strong><time dateTime={message.createdAt}>{time(message.createdAt)}</time>
              </div>
              <p>{message.content}</p>
              {!!message.sourcesCited?.length && <div className="vit-inbox-sources">
                <span><BookOpen size={13} /> Fontes consultadas</span>
                <ul>{message.sourcesCited.map(source => <li key={source.documentId + source.title}>
                  {source.sourceUrl ? <a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.title}</a> : source.title}
                </li>)}</ul>
              </div>}
            </article>)}
          </div>
          {canReply ? <form className="vit-inbox-composer" onSubmit={event => submit(event, data => api.sendMessage(c.id, String(data.get('message'))))}>
            <textarea className="vit-inbox-field" name="message" aria-label="Resposta ao cliente" placeholder="Escreva uma resposta…" rows={2} required maxLength={8000} />
            <button className="vit-inbox-button" disabled={busy}>Enviar <Send size={14} /></button>
          </form> : <p className="vit-inbox-chat-hint">
            {ongoing ? <Info size={15} /> : <CircleCheck size={15} />}
            {!ongoing ? 'Atendimento finalizado.' : human && c.assignedUserName ? 'Em atendimento por ' + c.assignedUserName + '.' :
              canManage ? 'Assuma a conversa para responder ao cliente.' : 'Esta conversa está disponível para consulta.'}
          </p>}
        </Fragment> : <>
          <div className="vit-inbox-pane-heading vit-inbox-flat-heading"><span className="vit-inbox-heading-icon"><MessageCircle size={17} /></span><h3>Conversa</h3></div>
          <EmptyChat loading={Boolean(selected)} failed={Boolean(detailError)} retry={() => setRefresh(previous => previous + 1)} />
        </>}
      </section>

      <aside className="vit-inbox-pane vit-inbox-case" aria-label="Detalhes do atendimento">
        <div className="vit-inbox-pane-heading vit-inbox-flat-heading">
          <span className="vit-inbox-heading-icon"><PanelRight size={17} /></span>
          <h3>Detalhes do caso</h3>
        </div>
        {c && active ? <Fragment key={c.id}>
          <div className="vit-inbox-case-tabs" role="group" aria-label="Detalhes e notas">
            <button type="button" aria-pressed={!notesOpen} onClick={() => setTab('case')}>Ficha</button>
            {canOpenNotes && <button type="button" aria-pressed={notesOpen} onClick={() => setTab('notes')}>
              <StickyNote size={14} /> Notas {canReadNotes && <span>{active.internalNotes.length}</span>}
            </button>}
          </div>
          <div className="vit-inbox-scroll vit-inbox-case-body">
            {!notesOpen ? <>
              <div className="vit-inbox-case-profile">
                <ContactAvatar name={c.contactName} />
                <div className="min-w-0"><strong className="vit-inbox-truncate" title={c.contactName}>{c.contactName}</strong>
                  {canReadContact && <span className="vit-inbox-truncate" title={c.contactEmail || undefined}>
                    {c.contactEmail || 'E-mail não informado'}
                  </span>}</div>
              </div>
              {currentUser.platformAdmin && <button type="button" className="vit-inbox-secondary vit-inbox-delete"
                disabled={busy} onClick={() => void removeConversation(c)}>Excluir conversa</button>}
              <div className="vit-inbox-case-group">
                <h4><UserRound size={14} /> Contato</h4>
                <dl>
                  {canReadContact && <>
                    <div><dt>Telefone</dt><dd>{c.contactPhone || 'Não informado'}</dd></div>
                  </>}
                  <div><dt>Consentimento</dt><dd>{c.consentAt ? time(c.consentAt) + (c.consentVersion ? ' · v' + c.consentVersion : '') : 'Sem registro'}</dd></div>
                </dl>
              </div>
              <div className="vit-inbox-case-group">
                <h4><MessageCircle size={14} /> Atendimento</h4>
                <dl>
                  <div><dt>Canal</dt><dd>{channels[c.channel]}</dd></div>
                  {c.subject && <div><dt>Assunto</dt><dd>{c.subject}</dd></div>}
                  <div><dt>Departamento</dt><dd>{c.department}</dd></div>
                  <div><dt>Responsável</dt><dd>{c.assignedUserName || 'Sem responsável'}</dd></div>
                </dl>
              </div>
              {(c.detectedIntent || typeof confidence === 'number' || c.handoffReason) && <div className="vit-inbox-case-group">
                <h4><Sparkles size={14} /> Triagem da IA</h4>
                <dl>
                  {c.detectedIntent && <div><dt>Intenção</dt><dd>{c.detectedIntent}</dd></div>}
                  {typeof confidence === 'number' && <div><dt>Confiança da IA</dt><dd>{confidence}%</dd></div>}
                  {c.handoffReason && <div><dt>Motivo do encaminhamento</dt><dd>{handoffReasons[c.handoffReason] || c.handoffReason}</dd></div>}
                </dl>
              </div>}
              {ongoing && canManage && <details className="vit-inbox-transfer">
                <summary><ArrowRightLeft size={15} /> Transferir conversa <ChevronRight size={15} className="vit-inbox-transfer-arrow" /></summary>
                <form key={c.department + ':' + (c.assignedUserId || '')} onSubmit={event => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  void run(() => api.transfer(c.id, String(data.get('department')), String(data.get('assignee') || '') || null));
                }}>
                  <TransferFields conversation={c} users={users} busy={busy} />
                </form>
              </details>}
            </> : <>
              <p className="vit-inbox-private"><LockKeyhole size={14} /> Apenas a equipe vê estas notas.</p>
              {writable && canWriteNotes && <form className="vit-inbox-note-form" onSubmit={event => submit(event, data => api.addInternalNote(c.id, String(data.get('note'))))}>
                <textarea className="vit-inbox-field" aria-label="Nota interna" name="note" placeholder="Escreva uma nota interna…" required maxLength={8000} rows={3} />
                <button className="vit-inbox-button" disabled={busy}>Adicionar nota</button>
              </form>}
              {canReadNotes && active.internalNotes.length === 0 && <p className="vit-inbox-no-notes">Nenhuma nota registrada.</p>}
              {canReadNotes && active.internalNotes.map(note => <article className="vit-inbox-note" key={note.id}>
                <strong>{note.authorName}</strong><p>{note.content}</p>
                <time dateTime={note.createdAt}><Clock3 size={12} /> {time(note.createdAt)}</time>
              </article>)}
            </>}
          </div>
        </Fragment> : <div className="vit-inbox-case-empty"><PanelRight size={23} strokeWidth={1.55} /><p>O perfil do contato, a triagem e as notas aparecem ao abrir uma conversa.</p></div>}
      </aside>
    </div>
  </section>;
}
