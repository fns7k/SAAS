import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight, ArrowUp, Bot, Check, ChevronRight, Headphones, LoaderCircle,
  MessageCircle, RotateCcw, ShieldCheck, Sparkles, Users,
} from 'lucide-react';
import { api } from '../../api/client';
import symbol from '../../assets/vitazza-symbol-green.png';
import type { Message, WidgetCase } from '../../types';
import './widget.css';
import { useBrand } from '../layout/TenantBrand';

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

import { useEntrance, useViewportEntrance } from '../../animations';

export function WidgetSimulator({ embedded = false, compact = false }: { embedded?: boolean; compact?: boolean }) {
  const { brand, widgetConfig } = useBrand();
  const logo = brand.logoUrl || (brand.slug === 'vitazza' ? symbol : undefined);
  const [config, setConfig] = useState(widgetConfig);
  const [session, setSession] = useState<{ conversation: WidgetCase; token?: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [pendingMessage, setPendingMessage] = useState<{ content: string; createdAt: string }>();
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [processingReply, setProcessingReply] = useState(false);
  const [error, setError] = useState('');
  const [rated, setRated] = useState(false);
  const [restoring, setRestoring] = useState(embedded);
  const widget = useRef<HTMLElement>(null);
  useEntrance(widget, '.vt-widget__brand-icon, .vt-widget__brand');
  useViewportEntrance(widget, '.vt-widget__welcome, .vt-widget__message, .vt-widget__feedback-fields');
  const log = useRef<HTMLDivElement>(null);
  const id = session?.conversation.id;
  const token = session?.token;
  const status = session?.conversation.status;
  const closed = status === 'RESOLVED' || status === 'CLOSED';
  const realtimePollMs = Math.max(1000, Math.min(config?.pollMs ?? 1200, 1200));
  // A ref keeps the polling timer stable while the transcript grows.
  const cursor = useRef<string | undefined>(undefined);
  cursor.current = messages.at(-1)?.id;

  useEffect(() => {
    let current = true;
    if (!widgetConfig) api.getWidgetConfig().then(next => {
      if (current) setConfig(next);
    }).catch(err => {
      if (current) setError(err instanceof Error ? err.message : String(err));
    });
    if (embedded) void (async () => {
      try {
        const result = await api.restoreWidget();
        if (!current || !result) return;
        setSession({ conversation: result.conversation });
        setMessages(result.messages);
        const latest = result.messages.at(-1);
        if (result.conversation.status === 'BOT_ACTIVE' && latest?.senderType === 'CUSTOMER') {
          void processReply(result.conversation.id, undefined, latest.id);
        }
      } catch { /* The visitor can start a new session. */ }
      finally { if (current) setRestoring(false); }
    })();
    return () => { current = false; };
  }, [embedded,brand.id,widgetConfig]);

  useEffect(() => {
    if (!id || busy) return;
    let live = true;
    let inFlight = false;
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || inFlight) return;
      inFlight = true;
      try {
        const result = await api.getWidgetCase(id, token, cursor.current);
        if (!live) return;
        setSession(previous => previous &&
          previous.conversation.status === result.conversation.status &&
          previous.conversation.lastMessageAt === result.conversation.lastMessageAt
          ? previous : { conversation: result.conversation, token });
        if (result.messages.length) addMessages(result.messages);
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : String(err));
      } finally { inFlight = false; }
    };
    void refresh();
    const timer = setInterval(refresh, realtimePollMs);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [id, token, busy, realtimePollMs]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, busy]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const next = await api.createWidget({ contactName: String(data.get('name')), contactEmail: String(data.get('email') || '') || undefined,
        departmentId:String(data.get('departmentId') || '') || undefined,
        consent: data.get('consent') === 'on', remember:embedded });
      setSession(next);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  function addMessages(incoming: Array<Message | null>) {
    setMessages(previous => {
      const known = new Set(previous.map(item => item.id));
      return [...previous, ...incoming.filter((item): item is Message => item !== null && !known.has(item.id))];
    });
  }

  async function processReply(conversationId: string, widgetToken: string | undefined, messageId: string) {
    setProcessingReply(true);
    try {
      const response = await api.processWidgetReply(conversationId, widgetToken, messageId);
      addMessages([response.message, response.aiReply]);
      if (response.handoffTriggered) setSession(previous =>
        previous?.conversation.id === conversationId && previous.conversation.status === 'BOT_ACTIVE' ? {
        ...previous, conversation: { ...previous.conversation, status: 'WAITING_FOR_HUMAN' },
      } : previous);
    } catch (err) {
      setError(err instanceof Error ? `Mensagem enviada, mas a resposta automática falhou: ${err.message}` :
        'Mensagem enviada, mas não foi possível gerar uma resposta automática.');
    } finally { setProcessingReply(false); }
  }

  async function send(text: string) {
    const message = text.trim();
    if (!id || !message || busy || processingReply || closed) return;
    const previousContent = content;
    setBusy(true);
    setError('');
    setContent('');
    setPendingMessage({ content: message, createdAt: new Date().toISOString() });
    try {
      const result = await api.sendWidgetMessage(id, token, message);
      addMessages([result.message, result.aiReply]);
      if (result.handoffTriggered) setSession(previous =>
        previous?.conversation.id === id && previous.conversation.status === 'BOT_ACTIVE' ? {
        ...previous, conversation: { ...previous.conversation, status: 'WAITING_FOR_HUMAN' },
      } : previous);
      setPendingMessage(undefined);
      setBusy(false);
      if (result.pendingResponse) await processReply(id, token, result.message.id);
    } catch (err) {
      setContent(value => value || previousContent);
      setError(err instanceof Error ? err.message : String(err));
    } finally { setPendingMessage(undefined); setBusy(false); }
  }

  const statusLabel = config?.enabled === false ? 'Canal desativado' :
    status === 'WAITING_FOR_HUMAN' ? 'Na fila de atendimento' :
    status === 'HUMAN_ACTIVE' || status === 'WAITING_FOR_CUSTOMER' ? 'Atendimento com a equipe' :
    closed ? 'Atendimento encerrado' : config ? 'Assistente virtual' : 'Canal web';

  async function newSession() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api.resetWidget(token);
      setSession(undefined); setMessages([]); setContent(''); setRated(false);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível iniciar outra sessão.'); }
    finally { setBusy(false); }
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id || busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api.sendWidgetFeedback(id, token, Number(data.get('rating')), String(data.get('comment') || ''));
      setRated(true);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  return (
    <section ref={widget} data-theme={brand.theme} className={`vt-widget ${embedded ? 'vt-widget--embedded' : compact ? 'vt-widget--compact' : 'vt-widget--workspace'}`}>
      {!embedded && !compact && (
        <aside className="vt-widget__guide">
          <span className="vt-widget__eyebrow"><span /> Canal web</span>
          <h2>O atendimento pela perspectiva do cliente.</h2>
          <p>Teste o chat disponível no site de {brand.name} e acompanhe a conversa pela Central Humana.</p>
          <ol className="vt-widget__steps">
            <li>
              <span className="vt-widget__step-icon"><MessageCircle size={19} aria-hidden="true" /></span>
              <div><strong>Inicie uma conversa</strong><p>Informe o nome e autorize o uso dos dados para este atendimento.</p></div>
            </li>
            <li>
              <span className="vt-widget__step-icon"><Sparkles size={19} aria-hidden="true" /></span>
              <div><strong>Teste o assistente</strong><p>Faça uma pergunta sobre a empresa ou sobre um produto do catálogo.</p></div>
            </li>
            <li>
              <span className="vt-widget__step-icon"><Users size={19} aria-hidden="true" /></span>
              <div><strong>Acompanhe a transferência</strong><p>Peça para falar com a equipe e confira a fila na Central Humana.</p></div>
            </li>
          </ol>
          <div className="vt-widget__guide-note"><ShieldCheck size={18} aria-hidden="true" /> Use dados de teste. A conversa fica registrada na Central Humana.</div>
        </aside>
      )}

      <div className="vt-widget__chat">
        <header className="vt-widget__header">
          <div className="vt-widget__brand-icon">{logo ? <img src={logo} alt="" referrerPolicy="no-referrer" /> : <MessageCircle size={21} />}</div>
          <div className="vt-widget__brand">
            <h2>Atendimento {brand.name}</h2>
            <p aria-live="polite"><span />{statusLabel}</p>
          </div>
          {session && (
            <button type="button" className="vt-widget__reset" disabled={busy || processingReply} onClick={newSession} title="Nova sessão" aria-label="Nova sessão">
              <RotateCcw size={17} aria-hidden="true" />
              <span>Nova sessão</span>
            </button>
          )}
        </header>

        {error && <p role="alert" className="vt-widget__error">{error}</p>}
        {(!config || restoring) && !error && <div className="vt-widget__notice" role="status"><LoaderCircle className="vt-widget__spin" size={18} aria-hidden="true" /> Carregando atendimento…</div>}
        {config?.enabled === false && <p className="vt-widget__notice">O widget está desativado.</p>}
        {config?.enabled && !restoring && !session && (
          <form className="vt-widget__welcome" onSubmit={start}>
            <div className="vt-widget__welcome-intro">
              <div className="vt-widget__intro-icon"><MessageCircle size={21} aria-hidden="true" /></div>
              <h3>{config.welcome.presentation || 'Como podemos ajudar?'}</h3>
              <p>{config.welcome.start || 'Preencha os dados para iniciar uma conversa.'}</p>
            </div>
            <label className="vt-widget__field">Nome<input name="name" autoComplete="name" required maxLength={255} placeholder="Seu nome" /></label>
            <label className="vt-widget__field">
              <span>E-mail <small>(opcional)</small></span>
              <input name="email" type="email" autoComplete="email" maxLength={255} placeholder="voce@exemplo.com" />
            </label>
            {config.departments.length > 0 && <label className="vt-widget__field">
              <span>Setor <small>(opcional)</small></span>
              <select name="departmentId" className="vz-form-field rounded-lg border p-2"><option value="">Atendimento geral</option>
                {config.departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
            </label>}
            <div className="vt-widget__consent">
              <label>
                <input name="consent" type="checkbox" required />
                <span>Autorizo o uso dos dados informados para este atendimento. As mensagens podem ser processadas pela IA e pela equipe de {brand.name}.</span>
              </label>
              {config.privacyUrl && <a href={config.privacyUrl} target="_blank" rel="noreferrer">Política de privacidade <ChevronRight size={13} aria-hidden="true" /></a>}
            </div>
            <button type="submit" className="vt-widget__button vt-widget__start" disabled={busy}>
              {busy ? 'Iniciando…' : 'Iniciar atendimento'}
              {busy ? <LoaderCircle className="vt-widget__spin" size={16} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
            </button>
          </form>
        )}

        {session && (
          <>
            {!embedded && <div className="vt-widget__protocol"><span>Protocolo</span> <span>{id}</span></div>}
            <div ref={log} role="log" tabIndex={0} aria-label="Histórico" className="vt-widget__log">
              {messages.length === 0 && !pendingMessage && <p className="vt-widget__log-empty">Envie uma mensagem para começar.</p>}
              {messages.map(message => {
                const client = message.senderType === 'CUSTOMER';
                return (
                  <article key={message.id} className={`vt-widget__message ${client ? 'vt-widget__message--client' : ''}`}>
                    {!client && <span className="vt-widget__message-icon">
                      {message.senderType === 'BOT' ? <Bot size={16} aria-hidden="true" /> : <MessageCircle size={15} aria-hidden="true" />}
                    </span>}
                    <div className="vt-widget__bubble">
                      <div className="vt-widget__message-meta">
                        <strong>{message.senderName}</strong>
                        <time dateTime={message.createdAt}>{timeFormat.format(new Date(message.createdAt))}</time>
                      </div>
                      <p>{message.content}</p>
                      {message.sourcesCited && message.sourcesCited.length > 0 && (
                        <ul className="vt-widget__sources" aria-label="Fontes consultadas">
                          {message.sourcesCited.map((source, index) => <li key={`${source.documentId}-${index}`}>{source.sourceUrl ?
                            <a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.title}</a> : source.title}</li>)}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
              {pendingMessage && <article className="vt-widget__message vt-widget__message--client vt-widget__message--pending">
                <div className="vt-widget__bubble">
                  <div className="vt-widget__message-meta"><strong>Você</strong>
                    <time dateTime={pendingMessage.createdAt}>{timeFormat.format(new Date(pendingMessage.createdAt))}</time></div>
                  <p>{pendingMessage.content}</p>
                </div>
              </article>}
            </div>
            {!closed && config?.enabled && <div className="vt-widget__composer">
              <div className="vt-widget__sending" role="status">
                {(pendingMessage || processingReply) && <>
                  <LoaderCircle className="vt-widget__spin" size={14} aria-hidden="true" />
                  {processingReply ? 'Preparando resposta…' : 'Enviando mensagem…'}
                </>}
              </div>
              <form onSubmit={event => { event.preventDefault(); void send(content); }}>
                <input aria-label="Mensagem" placeholder="Digite sua mensagem…" value={content} onChange={event => setContent(event.target.value)} maxLength={8000} required />
                <button type="submit" className="vt-widget__button vt-widget__send" disabled={busy || processingReply || !content.trim()} aria-label="Enviar">
                  <ArrowUp size={20} aria-hidden="true" />
                </button>
              </form>
              {status === 'BOT_ACTIVE' && <button type="button" disabled={busy || processingReply} className="vt-widget__handoff"
                onClick={() => void send('Quero falar com um atendente humano.')}>
                <Headphones size={15} aria-hidden="true" /> Falar com a equipe
              </button>}
            </div>}
            {closed && !rated && <form className="vt-widget__feedback" onSubmit={submitFeedback}>
              <h3>Como foi o atendimento?</h3>
              <div className="vt-widget__feedback-fields">
                <label className="vt-widget__field">NPS (0 a 10)<select name="rating">{Array.from({ length: 11 }, (_, n) => 10 - n).map(n => <option key={n}>{n}</option>)}</select></label>
                <label className="vt-widget__field">Comentário<input name="comment" maxLength={4000} /></label>
              </div>
              <button type="submit" disabled={busy} className="vt-widget__button">{busy ? 'Enviando…' : 'Avaliar'}</button>
            </form>}
            {rated && <p role="status" className="vt-widget__notice"><Check size={18} aria-hidden="true" /> Avaliação registrada.</p>}
          </>
        )}
      </div>
    </section>
  );
}
