import { useEffect, useState, type FormEvent } from 'react';
import type { Conversation, Department } from '../../types';
import { CsvImportPanel } from '../imports/CsvImportPanel';
import { integrationApiScopes, integrationProductsPath } from '../../../shared/integrationApi';
import { phoneNumberPattern } from '../../../shared/phone';

const webhookEvents = [
  'CONVERSATION_CREATED','CONVERSATION_HANDOFF_TRIGGERED','CONVERSATION_STATUS_CHANGED',
  'CONVERSATION_TAKEN_BY_AGENT','CONVERSATION_TRANSFERRED','CUSTOMER_MESSAGE_RECEIVED',
  'AGENT_MESSAGE_SENT','CONTACT_CREATED','CONTACT_UPDATED','TICKET_CREATED','TICKET_UPDATED',
  'DELIVERY_CREATED','DELIVERY_UPDATED',
];

const modules = [
  { id: 'contacts', title: 'Contatos', fields: ['name', 'email', 'phone'] },
  { id: 'wallets', title: 'Carteiras', fields: ['name'] },
  { id: 'tags', title: 'Etiquetas', fields: ['name', 'color'] },
  { id: 'replies', title: 'Respostas rápidas', fields: ['name', 'content'] },
  { id: 'templates', title: 'Templates WhatsApp', fields: ['name', 'body'] },
  { id: 'tickets', title: 'Tickets', fields: [] },
  { id: 'campaigns', title: 'Campanhas WhatsApp', fields: [] },
  { id: 'automations', title: 'Automação de conversas', fields: [] },
  { id: 'skills', title: 'Habilidades dos operadores', fields: [] },
  { id: 'funnels', title: 'Funil de atendimentos', fields: [] },
  { id: 'monitor', title: 'Monitoramento', fields: [] },
  { id: 'analytics', title: 'Relacionamento e NPS', fields: [] },
  { id: 'calls', title: 'Webphone', fields: [] },
  { id: 'webhooks', title: 'Webhooks', fields: [] },
  { id: 'webhook-events', title: 'Histórico de webhooks', fields: [] },
  { id: 'api-keys', title: 'Chaves de API', fields: [] },
  { id: 'agents', title: 'Galeria de agentes', fields: [] },
] as const;

const contactImportFields = [
  { key: 'name', label: 'Nome', required: true, aliases: ['nome do lead', 'nome completo', 'lead', 'contato'] },
  { key: 'email', label: 'E-mail', aliases: ['e-mail', 'email do lead'] },
  { key: 'phone', label: 'Telefone', aliases: ['celular', 'whatsapp', 'telefone celular', 'phone number'] },
  { key: 'companyName', label: 'Empresa', aliases: ['nome da empresa', 'company', 'company name'] },
  { key: 'documentCpfCnpj', label: 'CPF/CNPJ', aliases: ['cpf', 'cnpj', 'documento', 'document'] },
  { key: 'isBusiness', label: 'Pessoa jurídica', aliases: ['tipo de pessoa', 'pessoa juridica', 'is business'] },
];

type Row = Record<string, unknown> & { id?: string };
type Lookups = {
  conversations: Conversation[];
  contacts: Row[];
  departments: Department[];
  templates: Row[];
  wallets: Row[];
  tags: Row[];
};

const emptyLookups: Lookups = { conversations: [], contacts: [], departments: [], templates: [], wallets: [], tags: [] };
const input = 'mt-1.5 min-h-11 w-full rounded-[10px] border border-[#dce5dd] px-3 text-sm text-[#152720]';
const button = 'min-h-9 rounded-[10px] border border-[#dce5dd] bg-white px-3 py-1.5 text-xs font-semibold text-[#176548] disabled:opacity-50';

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as { error?: string; message?: string };
  if (!response.ok) throw new Error(result.error || result.message || `A solicitação falhou (${response.status}).`);
  return result as T;
}

function uuid(value: unknown) {
  return typeof value === 'string' ? value.replace(/^conv-/, '') : '';
}

function format(value: unknown) {
  if (value == null || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function WorkspaceView({ moduleId, canManage = false }: { moduleId: string; canManage?: boolean }) {
  const module = modules.find(item => item.id === moduleId) ?? modules[0];
  const [rows, setRows] = useState<Row[]>([]);
  const [lookups, setLookups] = useState<Lookups>(emptyLookups);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createdToken, setCreatedToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Row>();
  const [importOpen, setImportOpen] = useState(false);

  async function load() {
    const records = await request<Row[]>(`/api/v1/workspace/${module.id}`);
    const next = { ...emptyLookups };
    if (['tickets','calls'].includes(module.id)) {
      const [conversations,contacts] = await Promise.all([
        request<Conversation[]>('/api/v1/conversations'),
        request<Row[]>('/api/v1/workspace/contacts'),
      ]);
      next.conversations = conversations;
      next.contacts = contacts;
      if (module.id === 'tickets') {
        const departments = await request<Department[]>('/api/v1/company/departments');
        next.departments = departments;
      }
    } else if (module.id === 'campaigns') {
      const [templates,wallets,tags] = await Promise.all([
        request<Row[]>('/api/v1/workspace/templates'),
        request<Row[]>('/api/v1/workspace/wallets'),
        request<Row[]>('/api/v1/workspace/tags'),
      ]);
      next.templates = templates.filter(item => item.provider_status === 'APPROVED');
      next.wallets = wallets;
      next.tags = tags;
    } else if (module.id === 'automations') {
      next.departments = await request<Department[]>('/api/v1/company/departments');
    }
    setRows(records);
    setLookups(next);
  }

  useEffect(() => {
    let active = true;
    setError(''); setNotice(''); setCreatedToken(''); setEditing(undefined); setImportOpen(false);
    void load().catch(failure => {
      if (active) setError(failure instanceof Error ? failure.message : 'Falha ao carregar os registros.');
    });
    return () => { active = false; };
  }, [module.id]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const body: Record<string, unknown> = Object.fromEntries(data);
    let path = `/api/v1/workspace/${module.id}`;
    if (module.id === 'contacts') {
      body.email = String(body.email ?? '').trim() || undefined;
      body.phone = String(body.phone ?? '').trim() || undefined;
    } else if (module.id === 'calls') {
      body.contactId = String(body.contactId ?? '') || undefined;
    } else if (module.id === 'api-keys') {
      path = '/api/v1/api-keys';
      body.scopes = data.getAll('scopes').map(String);
      body.expiresAt = body.expiresAt ? new Date(String(body.expiresAt)).toISOString() : undefined;
    } else if (module.id === 'webhooks') {
      if (!data.getAll('events').length) {
        setError('Selecione pelo menos um evento para o webhook.');
        return;
      }
      path = '/api/v1/webhooks';
      body.events = data.getAll('events').map(String);
    } else if (module.id === 'campaigns') {
      const scheduledAt = String(body.scheduledAt ?? '');
      body.templateId = body.templateId || null;
      body.walletId = body.walletId || null;
      body.tagId = body.tagId || null;
      body.scheduledAt = scheduledAt ? new Date(scheduledAt).toISOString() : undefined;
    } else if (module.id === 'automations') {
      body.enabled = data.has('enabled');
    } else if (typeof body.events === 'string') {
      body.events = body.events.split(',').map(value => value.trim()).filter(Boolean);
    }

    setBusy(true); setError(''); setNotice(''); setCreatedToken('');
    try {
      const result = await request<{ token?: string }>(path,'POST',body);
      setCreatedToken(result.token ?? '');
      setNotice(module.id === 'api-keys'
        ? 'Chave criada. Copie e guarde o token agora; ele não será mostrado novamente.'
        : 'Registro salvo no PostgreSQL.');
      form.reset();
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }

  async function action(path: string, method = 'POST', body?: unknown, direct = false) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request(direct ? path : `/api/v1/workspace/${path}`,method,body);
      setNotice('Ação concluída e registrada.');
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Ação não concluída.'); }
    finally { setBusy(false); }
  }

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing?.id || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/api/v1/workspace/contacts/${editing.id}`,'PATCH',{
        name:String(form.get('name') ?? '').trim(),
        ...(editing.email !== '••••••' ? { email:String(form.get('email') ?? '').trim() || null } : {}),
        ...(editing.phone !== '••••••' ? { phone:String(form.get('phone') ?? '').trim() || null } : {}),
        blocked:form.has('blocked'),
      });
      await request(`/api/v1/workspace/contacts/${editing.id}/relations`,'POST',{
        walletIds:form.getAll('walletIds').map(String),
        tagIds:form.getAll('tagIds').map(String),
      });
      setEditing(undefined); setNotice('Contato e vínculos atualizados.'); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar o contato.'); }
    finally { setBusy(false); }
  }

  async function submitCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const scheduledAt = String(data.get('scheduledAt') ?? '');
    const body = {
      name:String(data.get('name') ?? '').trim(),
      templateId:String(data.get('templateId') ?? '') || null,
      walletId:String(data.get('walletId') ?? '') || null,
      tagId:String(data.get('tagId') ?? '') || null,
      scheduledAt:scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
    };
    if (!body.templateId) { setError('Selecione um template aprovado pela Meta.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/v1/workspace/campaigns','POST',body);
      form.reset(); setNotice(body.scheduledAt ? 'Campanha agendada.' : 'Campanha criada.'); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível criar a campanha.'); }
    finally { setBusy(false); }
  }

  async function submitAutomation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/v1/workspace/automations','POST',{
        name:String(data.get('name') ?? '').trim(), keyword:String(data.get('keyword') ?? '').trim(),
        departmentId:String(data.get('departmentId') ?? ''), enabled:data.has('enabled'),
      });
      form.reset(); setNotice('Regra salva.'); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a regra.'); }
    finally { setBusy(false); }
  }

  const classes = 'grid gap-3 rounded-2xl border border-[#e0e7e0] bg-white p-5 sm:grid-cols-2';
  return <section className="space-y-4">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-[#e7f3eb] p-3 text-sm text-[#176548]">{notice}</p>}
    {createdToken && <div className="rounded-xl border border-[#d5e9dc] bg-[#e7f3eb] p-4">
      <label className="block text-sm font-semibold text-[#152720]">Token exibido uma única vez
        <input readOnly value={createdToken} className="mt-2 min-h-11 w-full rounded-[10px] border border-[#dce5dd] bg-white px-3 font-mono text-xs" onFocus={event => event.currentTarget.select()} />
      </label>
      <button type="button" className="mt-2 text-sm font-semibold text-[#176548] underline" onClick={() => void navigator.clipboard.writeText(createdToken).then(() => setNotice('Token copiado.')).catch(() => setError('Não foi possível copiar o token.'))}>Copiar token</button>
    </div>}
    {module.id === 'contacts' && canManage && <>
      <button type="button" className={button} aria-expanded={importOpen} onClick={() => setImportOpen(value => !value)}>
        {importOpen ? 'Fechar importação' : 'Importar contatos por CSV'}
      </button>
      {importOpen && <CsvImportPanel title="Importar contatos (RD Station ou CSV)" fields={contactImportFields}
        onPreview={records => request('/api/v1/workspace/contacts/import/preview','POST',records)}
        onImport={async records => {
          const result = await request<{created:number;updated:number;skipped:number}>('/api/v1/workspace/contacts/import','POST',records);
          void load().catch(failure => setError(failure instanceof Error ? failure.message : 'Importação concluída, mas a lista não foi atualizada.'));
          return result;
        }} />}
    </>}

    {module.id === 'calls' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-[#5d7065]">Telefone<input name="phone" type="tel" inputMode="tel" pattern={phoneNumberPattern} placeholder="+5511999999999" className={input} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">Direção<select name="direction" className={input}><option value="OUTBOUND">Saída</option><option value="INBOUND">Entrada</option></select></label>
      <label className="text-xs font-semibold text-[#5d7065]">Conversa (opcional)<select name="conversationId" className={input}><option value="">Sem conversa vinculada</option>{lookups.conversations.map(item => <option key={item.id} value={uuid(item.id)}>{item.contactName} · {item.id}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#5d7065]">Contato (opcional)<select name="contactId" className={input}><option value="">Sem contato vinculado</option>{lookups.contacts.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Solicitar chamada</button>
      <p className="text-xs text-[#5d7065] sm:col-span-2">A chamada requer um provedor HTTPS configurado no servidor.</p>
    </form>}

    {module.id === 'tickets' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-[#5d7065]">Conversa<select name="conversationId" className={input} required><option value="">Selecione</option>{lookups.conversations.map(item => <option key={item.id} value={uuid(item.id)}>{item.contactName} · {item.id}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#5d7065]">Setor<select name="department" className={input} required><option value="">Selecione</option>{lookups.departments.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#5d7065]">Título<input name="title" className={input} maxLength={255} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">Prioridade<select name="priority" className={input}><option value="NORMAL">Normal</option><option value="LOW">Baixa</option><option value="HIGH">Alta</option><option value="URGENT">Urgente</option></select></label>
      <label className="text-xs font-semibold text-[#5d7065] sm:col-span-2">Descrição<textarea name="description" rows={3} className={input} maxLength={8000} /></label>
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Criar ticket</button>
    </form>}

    {module.id === 'campaigns' && <div className={classes}>
      <form className="grid gap-3 sm:col-span-2 sm:grid-cols-2" onSubmit={submitCampaign}>
        <label className="text-xs font-semibold text-[#5d7065]">Nome<input name="name" className={input} maxLength={120} required /></label>
        <label className="text-xs font-semibold text-[#5d7065]">Template aprovado<select name="templateId" className={input} required><option value="">Selecione</option>{lookups.templates.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)} · {format(item.language)}</option>)}</select></label>
        <label className="text-xs font-semibold text-[#5d7065]">Carteira (opcional)<select name="walletId" className={input}><option value="">Todos os contatos com consentimento</option>{lookups.wallets.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>
        <label className="text-xs font-semibold text-[#5d7065]">Etiqueta (opcional)<select name="tagId" className={input}><option value="">Todas</option>{lookups.tags.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>
        <label className="text-xs font-semibold text-[#5d7065] sm:col-span-2">Agendar (opcional)<input name="scheduledAt" type="datetime-local" className={input} /></label>
        <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy || lookups.templates.length === 0}>Criar ou agendar campanha</button>
        {!lookups.templates.length && <p className="text-xs text-[#5d7065] sm:col-span-2">Sincronize primeiro um template aprovado pela Meta.</p>}
      </form>
      <button type="button" disabled={busy} onClick={() => void action('templates/sync')} className={button + ' sm:col-span-2'}>Sincronizar templates aprovados da Meta</button>
    </div>}

    {module.id === 'automations' && <form onSubmit={submitAutomation} className={classes}>
      <label className="text-xs font-semibold text-[#5d7065]">Nome da regra<input name="name" className={input} maxLength={120} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">Palavra ou frase no atendimento<input name="keyword" className={input} maxLength={120} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">Encaminhar para<select name="departmentId" className={input} required><option value="">Selecione</option>{lookups.departments.filter(item => item.customerVisible !== false).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm text-[#152720]"><input name="enabled" type="checkbox" /> Ativar regra</label>
      <p className="text-xs text-[#5d7065] sm:col-span-2">Quando uma mensagem recebida contiver o termo, o atendimento será encaminhado ao setor escolhido.</p>
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Salvar automação</button>
    </form>}

    {module.id === 'webhooks' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-[#5d7065]">Nome<input name="name" className={input} maxLength={120} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">URL HTTPS pública<input name="url" type="url" className={input} placeholder="https://api.suaempresa.com/eventos" required /></label>
      <label className="text-xs font-semibold text-[#5d7065] sm:col-span-2">Segredo de assinatura<input name="secret" type="password" autoComplete="new-password" className={input} maxLength={200} required /></label>
      <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold text-[#5d7065]">Eventos enviados</legend>
        {webhookEvents.map(event => <label key={event} className="flex items-center gap-2 text-xs"><input type="checkbox" name="events" value={event} />{event}</label>)}
      </fieldset>
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Cadastrar webhook</button>
    </form>}

    {module.id === 'api-keys' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-[#5d7065]">Rótulo<input name="label" className={input} maxLength={100} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">Expiração (opcional)<input name="expiresAt" type="datetime-local" className={input} /></label>
      <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold text-[#5d7065]">Escopos</legend>
        {integrationApiScopes.map(scope => <label key={scope} className="flex items-center gap-2 text-xs"><input type="checkbox" name="scopes" value={scope} />{scope}</label>)}
        <p className="text-xs text-[#5d7065] sm:col-span-2">Bearer disponível para <code>GET /api/v1{integrationProductsPath}</code>.</p>
      </fieldset>
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Criar chave</button>
    </form>}

    {module.fields.length > 0 && <form onSubmit={create} className={classes}>
      {module.fields.map(field => <label className="text-xs font-semibold capitalize text-[#5d7065]" key={field}>{field}
        <input name={field} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : field === 'color' ? 'color' : 'text'}
          defaultValue={field === 'color' ? '#176548' : undefined}
          required={!['email','phone'].includes(field)} className={input} />
      </label>)}
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Salvar</button>
    </form>}

    {editing && module.id === 'contacts' && <form key={editing.id} onSubmit={saveContact} className={classes}>
      <h3 className="font-semibold text-[#152720] sm:col-span-2">Editar contato</h3>
      <label className="text-xs font-semibold text-[#5d7065]">Nome<input name="name" defaultValue={String(editing.name ?? '')} className={input} required /></label>
      <label className="text-xs font-semibold text-[#5d7065]">E-mail<input name="email" type="email" defaultValue={String(editing.email ?? '')} className={input} disabled={editing.email === '••••••'} /></label>
      <label className="text-xs font-semibold text-[#5d7065]">Telefone<input name="phone" type="tel" defaultValue={String(editing.phone ?? '')} className={input} disabled={editing.phone === '••••••'} /></label>
      <label className="flex items-center gap-2 text-sm"><input name="blocked" type="checkbox" defaultChecked={Boolean(editing.blockedAt)} /> Bloqueado</label>
      <label className="text-xs font-semibold text-[#5d7065]">Carteiras<select name="walletIds" multiple defaultValue={Array.isArray(editing.wallets) ? editing.wallets.map(item => String((item as Row).id ?? '')) : []} className={input + ' min-h-24'}>{lookups.wallets.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#5d7065]">Etiquetas<select name="tagIds" multiple defaultValue={Array.isArray(editing.tags) ? editing.tags.map(item => String((item as Row).id ?? '')) : []} className={input + ' min-h-24'}>{lookups.tags.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>Salvar contato</button>
      <button type="button" className={button} onClick={() => setEditing(undefined)}>Cancelar</button>
    </form>}

    <div className="overflow-x-auto rounded-2xl border border-[#e0e7e0] bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-[#f8f9f6] text-xs uppercase text-[#5d7065]"><tr>
          {(rows[0] ? Object.keys(rows[0]).slice(0,6) : ['status','name','created_at']).map(key => <th key={key} className="px-4 py-3">{key}</th>)}
          {['contacts','tickets','campaigns','webhooks','api-keys','agents','automations','wallets','tags','replies','templates'].includes(module.id) && <th className="px-4 py-3">Ações</th>}
        </tr></thead>
        <tbody className="divide-y divide-[#edf1eb]">{rows.map((row,index) => <tr key={String(row.id ?? index)}>
          {Object.keys(rows[0] ?? {}).slice(0,6).map(key => <td key={key} className="max-w-xs truncate px-4 py-3">{format(row[key])}</td>)}
          {module.id === 'contacts' && <td className="px-4 py-3"><button type="button" className={button} onClick={() => setEditing(row)}>Editar</button></td>}
          {module.id === 'tickets' && <td className="flex flex-wrap gap-2 px-4 py-3">
            <select aria-label="Status do ticket" className={button} value={String(row.status)} disabled={busy} onChange={event => void action(`tickets/${row.id}`,'PATCH',{status:event.target.value})}>
              {['OPEN','IN_PROGRESS','RESOLVED','CLOSED'].map(status => <option key={status} value={status}>{status}</option>)}
            </select>
            <select aria-label="Prioridade do ticket" className={button} value={String(row.priority)} disabled={busy} onChange={event => void action(`tickets/${row.id}`,'PATCH',{priority:event.target.value})}>
              {['LOW','NORMAL','HIGH','URGENT'].map(priority => <option key={priority} value={priority}>{priority}</option>)}
            </select>
          </td>}
          {module.id === 'campaigns' && <td className="px-4 py-3">
            <button type="button" disabled={busy || ['RUNNING','SCHEDULED','COMPLETED'].includes(String(row.status))} className={button}
              onClick={() => void action(`campaigns/${row.id}/dispatch`)}>Disparar</button>
          </td>}
          {module.id === 'webhooks' && <td className="flex flex-wrap gap-2 px-4 py-3">
            <button type="button" disabled={busy || !row.enabled} className={button} onClick={() => void action(`/api/v1/webhooks/${row.id}/test`,'POST',{},true)}>Testar</button>
            <button type="button" disabled={busy} className={button} onClick={() => void action(`/api/v1/webhooks/${row.id}`,'PATCH',{enabled:!row.enabled},true)}>{row.enabled ? 'Desabilitar' : 'Habilitar'}</button>
            <button type="button" disabled={busy} className={button} onClick={() => {
              if (window.confirm('Excluir este webhook? O histórico de entregas será mantido.'))
                void action(`/api/v1/webhooks/${row.id}`,'DELETE',undefined,true);
            }}>Excluir</button>
          </td>}
          {module.id === 'api-keys' && <td className="px-4 py-3"><button type="button" disabled={busy || Boolean(row.revokedAt)} className={button}
            onClick={() => void action(`/api/v1/api-keys/${row.id}`,'DELETE',undefined,true)}>{row.revokedAt ? 'Revogada' : 'Revogar'}</button></td>}
          {module.id === 'agents' && <td className="px-4 py-3"><button type="button" disabled={busy} className={button}
            onClick={() => void action(`/api/v1/agents/gallery/${row.id}/enable`,'POST',{enabled:!row.enabled},true)}>{row.enabled ? 'Desativar' : 'Ativar'}</button></td>}
          {module.id === 'automations' && <td className="px-4 py-3"><button type="button" disabled={busy} className={button}
            onClick={() => void action(`automations/${row.id}`,'PATCH',{
              name:row.name, keyword:(row.conditions as Record<string,unknown>).keyword,
              departmentId:(row.actions as Record<string,unknown>).departmentId, enabled:!row.enabled,
            })}>{row.enabled ? 'Desativar' : 'Ativar'}</button></td>}
          {['wallets','tags','replies','templates'].includes(module.id) && <td className="px-4 py-3"><button type="button" disabled={busy} className={button}
            onClick={() => { if (window.confirm('Excluir este registro?')) void action(`${module.id}/${row.id}`,'DELETE'); }}>Excluir</button></td>}
        </tr>)}
        {rows.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-[#5d7065]">Nenhum registro cadastrado.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
