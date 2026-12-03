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
type ContactGroup = { id: string; name: string; color?: string };
const contactGroups = [
  { id:'wallets', title:'Carteiras', singular:'Carteira' },
  { id:'tags', title:'Etiquetas', singular:'Etiqueta' },
] as const;
type ContactGroupKind = typeof contactGroups[number];
type Lookups = {
  conversations: Conversation[];
  contacts: Row[];
  departments: Department[];
  templates: Row[];
  wallets: ContactGroup[];
  tags: ContactGroup[];
};

const emptyLookups: Lookups = { conversations: [], contacts: [], departments: [], templates: [], wallets: [], tags: [] };
const input = 'mt-1.5 min-h-11 w-full rounded-[10px] border border-border px-3 text-sm text-foreground';
const button = 'min-h-9 rounded-[10px] border border-border bg-card px-3 py-1.5 text-xs font-semibold text-emerald disabled:opacity-50';
const fieldLabels: Record<string, string> = { name:'Nome', email:'E-mail', phone:'Telefone', color:'Cor', content:'Conteúdo', body:'Mensagem' };

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as { error?: string; message?: string };
  if (!response.ok) {
    const details = [result.error, result.message].filter((value, index, values) =>
      typeof value === 'string' && value.trim() && values.indexOf(value) === index);
    throw new Error(details.join(' — ') || `A solicitação falhou (${response.status}).`);
  }
  return result as T;
}

function uuid(value: unknown) {
  return typeof value === 'string' ? value.replace(/^conv-/, '') : '';
}

function format(value: unknown) {
  if (value == null || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function linkedGroups(value: unknown): ContactGroup[] {
  return Array.isArray(value) ? value : [];
}

function ContactGroupPanel({ group, items, busy, onCreate, onDelete }: {
  group: ContactGroupKind;
  items: ContactGroup[];
  busy: boolean;
  onCreate: (event: FormEvent<HTMLFormElement>, group: ContactGroupKind) => Promise<void>;
  onDelete: (group: ContactGroupKind, item: ContactGroup) => Promise<void>;
}) {
  return <details className="rounded-2xl border border-border bg-card">
    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-foreground">{group.title} ({items.length})</summary>
    <div className="space-y-4 border-t border-border p-4">
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => void onCreate(event,group)}>
        <label className="min-w-40 flex-1 text-xs font-semibold text-muted-foreground">Nome da {group.singular.toLowerCase()}
          <input className={input} name="name" maxLength={120} required disabled={busy} />
        </label>
        {group.id === 'tags' && <label className="text-xs font-semibold text-muted-foreground">Cor
          <input className={input + ' block w-12 p-1'} type="color" name="color" defaultValue="#176548" disabled={busy} />
        </label>}
        <button className={button + ' min-h-11'} disabled={busy}>Criar {group.singular.toLowerCase()}</button>
      </form>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum registro cadastrado.</p> :
        <ul className="divide-y divide-[#edf1eb]">{items.map(item => <li key={item.id} className="flex items-center justify-between gap-2 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2 break-all">
            {item.color && <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{backgroundColor:item.color}} />}
            {item.name}
          </span>
          <button type="button" className={button} disabled={busy} aria-label={`Excluir ${group.singular.toLowerCase()} ${item.name}`}
            onClick={() => void onDelete(group,item)}>Excluir</button>
        </li>)}</ul>}
    </div>
  </details>;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function automationFields(row: Row) {
  const conditions = objectValue(row.conditions);
  const actions = objectValue(row.actions);
  return {
    name: String(row.name ?? ''),
    keyword: String(conditions.keyword ?? ''),
    departmentId: String(actions.departmentId ?? ''),
    enabled: Boolean(row.enabled),
  };
}

export function WorkspaceView({
  moduleId, canManage = false, inboxAccess = false, contactsAccess = false, departmentsAccess = false,
}: {
  moduleId: string; canManage?: boolean; inboxAccess?: boolean; contactsAccess?: boolean; departmentsAccess?: boolean;
}) {
  const module = modules.find(item => item.id === moduleId) ?? modules[0];
  const [rows, setRows] = useState<Row[]>([]);
  const [lookups, setLookups] = useState<Lookups>(emptyLookups);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createdToken, setCreatedToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Row>();
  const [linkingId, setLinkingId] = useState<string>();
  const [importOpen, setImportOpen] = useState(false);
  const linking = canManage ? rows.find(row => row.id && row.id === linkingId) : undefined;
  const editedAutomation = editing && module.id === 'automations' ? automationFields(editing) : undefined;

  async function load() {
    const records = await request<Row[]>(`/api/v1/workspace/${module.id}`);
    const next = { ...emptyLookups };
    if (module.id === 'contacts' && canManage) {
      [next.wallets,next.tags] = await Promise.all([
        request<ContactGroup[]>('/api/v1/workspace/wallets'),
        request<ContactGroup[]>('/api/v1/workspace/tags'),
      ]);
    } else if (canManage && ['tickets','calls'].includes(module.id)) {
      [next.conversations,next.contacts,next.departments] = await Promise.all([
        inboxAccess ? request<Conversation[]>('/api/v1/conversations') : [],
        module.id === 'calls' && contactsAccess ? request<Row[]>('/api/v1/workspace/contacts') : [],
        module.id === 'tickets' && departmentsAccess ? request<Department[]>('/api/v1/company/departments') : [],
      ]);
    } else if (canManage && module.id === 'campaigns') {
      const [templates,wallets,tags] = await Promise.all([
        request<Row[]>('/api/v1/workspace/templates'),
        contactsAccess ? request<ContactGroup[]>('/api/v1/workspace/wallets') : [],
        contactsAccess ? request<ContactGroup[]>('/api/v1/workspace/tags') : [],
      ]);
      next.templates = templates.filter(item => item.provider_status === 'APPROVED');
      next.wallets = wallets;
      next.tags = tags;
    } else if (module.id === 'automations' && departmentsAccess) {
      next.departments = await request<Department[]>('/api/v1/company/departments');
    }
    setRows(records);
    setLookups(next);
  }

  useEffect(() => {
    let active = true;
    setError(''); setNotice(''); setCreatedToken(''); setEditing(undefined); setLinkingId(undefined); setImportOpen(false);
    void load().catch(failure => {
      if (active) setError(failure instanceof Error ? failure.message : 'Falha ao carregar os registros.');
    });
    return () => { active = false; };
  }, [module.id,canManage,inboxAccess,contactsAccess,departmentsAccess]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canManage) return;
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

  async function action(path: string, method = 'POST', body?: unknown, direct = false, success = 'Ação concluída e registrada.') {
    if (busy || !canManage) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request(direct ? path : `/api/v1/workspace/${path}`,method,body);
      setNotice(success);
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Ação não concluída.'); }
    finally { setBusy(false); }
  }

  async function createContactGroup(event: FormEvent<HTMLFormElement>, group: ContactGroupKind) {
    event.preventDefault();
    if (!canManage || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    if (!name) { setNotice(''); setError('Informe um nome válido.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/api/v1/workspace/${group.id}`,'POST',{ name, ...(group.id === 'tags' ? {color:data.get('color')} : {}) });
      form.reset();
      setNotice(`${group.singular} criada.`);
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível criar o registro.'); }
    finally { setBusy(false); }
  }

  async function deleteContactGroup(group: ContactGroupKind, item: ContactGroup) {
    if (!canManage || busy || !window.confirm(`Excluir “${item.name}” e remover seus vínculos com os contatos?`)) return;
    await action(`${group.id}/${item.id}`,'DELETE',undefined,false,`${group.singular} excluída.`);
  }

  async function saveContactLinks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!linking?.id || busy || !canManage) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/api/v1/workspace/contacts/${linking.id}/relations`,'POST',{
        walletIds:form.getAll('walletIds').map(String),
        tagIds:form.getAll('tagIds').map(String),
      });
      setLinkingId(undefined);
      setNotice('Vínculos do contato atualizados.');
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível atualizar os vínculos.'); }
    finally { setBusy(false); }
  }

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing?.id || busy || !canManage) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/api/v1/workspace/contacts/${editing.id}`,'PATCH',{
        name:String(form.get('name') ?? '').trim(),
        ...(editing.email !== '••••••' ? { email:String(form.get('email') ?? '').trim() || null } : {}),
        ...(editing.phone !== '••••••' ? { phone:String(form.get('phone') ?? '').trim() || null } : {}),
        blocked:form.has('blocked'),
      });
      setEditing(undefined); setNotice('Contato atualizado.'); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar o contato.'); }
    finally { setBusy(false); }
  }

  async function submitCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy) return;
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
    if (!canManage || !departmentsAccess || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = {
      name: String(data.get('name') ?? '').trim(),
      keyword: String(data.get('keyword') ?? '').trim(),
      departmentId: String(data.get('departmentId') ?? ''),
      enabled: data.has('enabled'),
    };
    const wasEditing = Boolean(editing?.id);
    setBusy(true); setError(''); setNotice('');
    try {
      await request(
        editing?.id ? `/api/v1/workspace/automations/${editing.id}` : '/api/v1/workspace/automations',
        editing?.id ? 'PATCH' : 'POST',
        body,
      );
      setEditing(undefined);
      form.reset();
      await load();
      setNotice(wasEditing ? 'Regra atualizada.' : 'Regra criada.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a regra.'); }
    finally { setBusy(false); }
  }

  const classes = 'grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2';
  return <section className="space-y-4">
    {error && <p role="alert" className="rounded-xl border border-status-danger-foreground/25 bg-status-danger p-3 text-sm text-status-danger-foreground">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-soft p-3 text-sm text-emerald">{notice}</p>}
    {createdToken && <div className="rounded-xl border border-emerald/25 bg-emerald-soft p-4">
      <label className="block text-sm font-semibold text-foreground">Token exibido uma única vez
        <input readOnly value={createdToken} className="mt-2 min-h-11 w-full rounded-[10px] border border-border bg-card px-3 font-mono text-xs" onFocus={event => event.currentTarget.select()} />
      </label>
      <button type="button" className="mt-2 text-sm font-semibold text-emerald underline" onClick={() => void navigator.clipboard.writeText(createdToken).then(() => setNotice('Token copiado.')).catch(() => setError('Não foi possível copiar o token.'))}>Copiar token</button>
    </div>}
    {module.id === 'contacts' && canManage && <>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {contactGroups.map(group => <ContactGroupPanel key={group.id} group={group} items={lookups[group.id]} busy={busy}
          onCreate={createContactGroup} onDelete={deleteContactGroup} />)}
      </div>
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

    {canManage && module.id === 'calls' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-muted-foreground">Telefone<input name="phone" type="tel" inputMode="tel" pattern={phoneNumberPattern} placeholder="+5511999999999" className={input} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">Direção<select name="direction" className={input}><option value="OUTBOUND">Saída</option><option value="INBOUND">Entrada</option></select></label>
      {inboxAccess && <label className="text-xs font-semibold text-muted-foreground">Conversa (opcional)<select name="conversationId" className={input}><option value="">Sem conversa vinculada</option>{lookups.conversations.map(item => <option key={item.id} value={uuid(item.id)}>{item.contactName} · {item.id}</option>)}</select></label>}
      {contactsAccess && <label className="text-xs font-semibold text-muted-foreground">Contato (opcional)<select name="contactId" className={input}><option value="">Sem contato vinculado</option>{lookups.contacts.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>}
      <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Solicitar chamada</button>
      <p className="text-xs text-muted-foreground sm:col-span-2">A chamada requer um provedor HTTPS configurado no servidor.</p>
    </form>}

    {canManage && inboxAccess && departmentsAccess && module.id === 'tickets' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-muted-foreground">Conversa<select name="conversationId" className={input} required><option value="">Selecione</option>{lookups.conversations.map(item => <option key={item.id} value={uuid(item.id)}>{item.contactName} · {item.id}</option>)}</select></label>
      <label className="text-xs font-semibold text-muted-foreground">Setor<select name="department" className={input} required><option value="">Selecione</option>{lookups.departments.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}</select></label>
      <label className="text-xs font-semibold text-muted-foreground">Título<input name="title" className={input} maxLength={255} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">Prioridade<select name="priority" className={input}><option value="NORMAL">Normal</option><option value="LOW">Baixa</option><option value="HIGH">Alta</option><option value="URGENT">Urgente</option></select></label>
      <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">Descrição<textarea name="description" rows={3} className={input} maxLength={8000} /></label>
      <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Criar ticket</button>
    </form>}

    {canManage && module.id === 'campaigns' && <div className={classes}>
      <form className="grid gap-3 sm:col-span-2 sm:grid-cols-2" onSubmit={submitCampaign}>
        <label className="text-xs font-semibold text-muted-foreground">Nome<input name="name" className={input} maxLength={120} required /></label>
        <label className="text-xs font-semibold text-muted-foreground">Template aprovado<select name="templateId" className={input} required><option value="">Selecione</option>{lookups.templates.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)} · {format(item.language)}</option>)}</select></label>
        {contactsAccess && <label className="text-xs font-semibold text-muted-foreground">Carteira (opcional)<select name="walletId" className={input}><option value="">Todos os contatos com consentimento</option>{lookups.wallets.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>}
        {contactsAccess && <label className="text-xs font-semibold text-muted-foreground">Etiqueta (opcional)<select name="tagId" className={input}><option value="">Todas</option>{lookups.tags.map(item => <option key={String(item.id)} value={String(item.id)}>{format(item.name)}</option>)}</select></label>}
        <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">Agendar (opcional)<input name="scheduledAt" type="datetime-local" className={input} /></label>
        <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy || lookups.templates.length === 0}>Criar ou agendar campanha</button>
        {!lookups.templates.length && <p className="text-xs text-muted-foreground sm:col-span-2">Sincronize primeiro um template aprovado pela Meta.</p>}
      </form>
      <button type="button" disabled={busy} onClick={() => void action('templates/sync')} className={button + ' sm:col-span-2'}>Sincronizar templates aprovados da Meta</button>
    </div>}

    {canManage && departmentsAccess && module.id === 'automations' && <form key={editing?.id ?? 'new-automation'} onSubmit={submitAutomation} className={classes}>
      <h3 className="font-semibold text-foreground sm:col-span-2">{editing ? 'Editar automação' : 'Criar automação'}</h3>
      <label className="text-xs font-semibold text-muted-foreground">Nome da regra<input name="name" className={input} maxLength={120} defaultValue={editedAutomation?.name ?? ''} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">Palavra ou frase no atendimento<input name="keyword" className={input} maxLength={120} defaultValue={editedAutomation?.keyword ?? ''} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">Encaminhar para<select name="departmentId" className={input} defaultValue={editedAutomation?.departmentId ?? ''} required><option value="">Selecione</option>{lookups.departments.filter(item => item.customerVisible !== false || item.id === editedAutomation?.departmentId).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm text-foreground"><input name="enabled" type="checkbox" defaultChecked={editedAutomation?.enabled ?? false} /> Ativar regra</label>
      <p className="text-xs text-muted-foreground sm:col-span-2">Quando uma mensagem recebida contiver o termo, o atendimento será encaminhado ao setor escolhido.</p>
      <div className="flex gap-2 sm:col-span-2">
        <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>
          {editing ? 'Salvar alterações' : 'Criar regra'}
        </button>
        {editing && <button type="button" className={button} disabled={busy} onClick={() => setEditing(undefined)}>Cancelar edição</button>}
      </div>
    </form>}

    {canManage && module.id === 'webhooks' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-muted-foreground">Nome<input name="name" className={input} maxLength={120} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">URL HTTPS pública<input name="url" type="url" className={input} placeholder="https://api.suaempresa.com/eventos" required /></label>
      <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">Segredo de assinatura<input name="secret" type="password" autoComplete="new-password" className={input} maxLength={200} required /></label>
      <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold text-muted-foreground">Eventos enviados</legend>
        {webhookEvents.map(event => <label key={event} className="flex items-center gap-2 text-xs"><input type="checkbox" name="events" value={event} />{event}</label>)}
      </fieldset>
      <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Cadastrar webhook</button>
    </form>}

    {canManage && module.id === 'api-keys' && <form onSubmit={create} className={classes}>
      <label className="text-xs font-semibold text-muted-foreground">Rótulo<input name="label" className={input} maxLength={100} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">Expiração (opcional)<input name="expiresAt" type="datetime-local" className={input} /></label>
      <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold text-muted-foreground">Escopos</legend>
        {integrationApiScopes.map(scope => <label key={scope} className="flex items-center gap-2 text-xs"><input type="checkbox" name="scopes" value={scope} />{scope}</label>)}
        <p className="text-xs text-muted-foreground sm:col-span-2">Bearer disponível para <code>GET /api/v1{integrationProductsPath}</code>.</p>
      </fieldset>
      <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={busy}>Criar chave</button>
    </form>}

    {module.fields.length > 0 && canManage && <form onSubmit={create}
      className={classes + (module.id === 'contacts' ? ' !p-4 lg:grid-cols-3' : '')}>
      {module.id === 'contacts' && <h3 className="col-span-full text-sm font-semibold text-foreground">Novo contato</h3>}
      {module.fields.map(field => <label className="min-w-0 text-xs font-semibold text-muted-foreground" key={field}>{fieldLabels[field] ?? field}
        <input name={field} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : field === 'color' ? 'color' : 'text'}
          defaultValue={field === 'color' ? '#176548' : undefined}
          required={!['email','phone'].includes(field)} className={input} />
      </label>)}
      <div className={module.id === 'contacts' ? 'col-span-full sm:justify-self-end' : 'sm:col-span-2'}>
        <button className="min-h-10 w-full rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
          disabled={busy}>{module.id === 'contacts' ? 'Criar contato' : 'Salvar'}</button>
      </div>
    </form>}

    {editing && module.id === 'contacts' && canManage && <form key={editing.id} onSubmit={saveContact} className={classes}>
      <h3 className="font-semibold text-foreground sm:col-span-2">Editar contato</h3>
      <label className="text-xs font-semibold text-muted-foreground">Nome<input name="name" defaultValue={String(editing.name ?? '')} className={input} required /></label>
      <label className="text-xs font-semibold text-muted-foreground">E-mail<input name="email" type="email" defaultValue={String(editing.email ?? '')} className={input} disabled={editing.email === '••••••'} /></label>
      <label className="text-xs font-semibold text-muted-foreground">Telefone<input name="phone" type="tel" defaultValue={String(editing.phone ?? '')} className={input} disabled={editing.phone === '••••••'} /></label>
      <label className="flex items-center gap-2 text-sm"><input name="blocked" type="checkbox" defaultChecked={Boolean(editing.blockedAt)} /> Bloqueado</label>
      <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>Salvar contato</button>
      <button type="button" className={button} onClick={() => setEditing(undefined)}>Cancelar</button>
    </form>}

    {linking && module.id === 'contacts' && <form key={linking.id} onSubmit={saveContactLinks} className={classes}>
      <h3 className="font-semibold text-foreground sm:col-span-2">Vínculos de {format(linking.name)}</h3>
      <p className="text-sm text-muted-foreground sm:col-span-2">Marque para vincular ou desmarque para remover. Salve para aplicar.</p>
      {contactGroups.map(group => {
        const selected = new Set(linkedGroups(linking[group.id]).map(item => item.id));
        return <fieldset key={group.id} disabled={busy} className="rounded-xl border border-border p-3">
          <legend className="px-1 text-sm font-semibold text-foreground">{group.title}</legend>
          {lookups[group.id].length === 0 ? <p className="text-sm text-muted-foreground">Nenhum registro cadastrado.</p> :
            <div className="max-h-52 overflow-y-auto">{lookups[group.id].map(item => <label key={item.id} className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" name={group.id === 'wallets' ? 'walletIds' : 'tagIds'} value={item.id} defaultChecked={selected.has(item.id)} />
              {item.name}
            </label>)}</div>}
        </fieldset>;
      })}
      <button className="min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={busy}>Salvar vínculos</button>
      <button type="button" className={button} disabled={busy} onClick={() => setLinkingId(undefined)}>Cancelar</button>
    </form>}

    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted text-xs uppercase text-muted-foreground"><tr>
          {module.id === 'automations'
            ? ['Regra', 'Gatilho', 'Setor de destino', 'Status'].map(label => <th key={label} className="px-4 py-3">{label}</th>)
            : (module.id === 'contacts' ? ['Nome','E-mail','Telefone','Bloqueado','Cadastro','Carteiras','Etiquetas']
              : rows[0] ? Object.keys(rows[0]).slice(0,6) : ['status','name','created_at']).map(key => <th key={key} className="px-4 py-3">{key}</th>)}
          {(canManage && ['contacts','tickets','campaigns','webhooks','api-keys','agents','automations','wallets','tags','replies','templates'].includes(module.id)) && <th className="px-4 py-3">Ações</th>}
        </tr></thead>
        <tbody className="divide-y divide-[#edf1eb]">{rows.map((row,index) => <tr key={String(row.id ?? index)}>
          {module.id === 'automations' ? <>
            <td className="px-4 py-3">{format(row.name)}</td>
            <td className="px-4 py-3">{format(automationFields(row).keyword)}</td>
            <td className="px-4 py-3">{format(lookups.departments.find(item => item.id === automationFields(row).departmentId)?.name)}</td>
            <td className="px-4 py-3">{row.enabled ? 'Ativa' : 'Inativa'}</td>
          </> : module.id === 'contacts' ? <>
            {['name','email','phone','blockedAt','createdAt'].map(key => <td key={key} className="max-w-xs truncate px-4 py-3">{format(row[key])}</td>)}
            {contactGroups.map(group => <td key={group.id} className="min-w-28 px-4 py-3">
              {linkedGroups(row[group.id]).map(item => item.name).join(', ') || '—'}
            </td>)}
          </> : Object.keys(rows[0] ?? {}).slice(0,6).map(key => <td key={key} className="max-w-xs truncate px-4 py-3">{format(row[key])}</td>)}
          {module.id === 'contacts' && canManage && <td className="px-4 py-3"><div className="flex gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => {setLinkingId(undefined);setEditing(row);}}>Editar</button>
            <button type="button" className={button} disabled={busy || !row.id} onClick={() => {setEditing(undefined);setLinkingId(row.id);}}>Gerenciar vínculos</button>
          </div></td>}
          {canManage && module.id === 'tickets' && <td className="flex flex-wrap gap-2 px-4 py-3">
            <select aria-label="Status do ticket" className={button} value={String(row.status)} disabled={busy} onChange={event => void action(`tickets/${row.id}`,'PATCH',{status:event.target.value})}>
              {['OPEN','IN_PROGRESS','RESOLVED','CLOSED'].map(status => <option key={status} value={status}>{status}</option>)}
            </select>
            <select aria-label="Prioridade do ticket" className={button} value={String(row.priority)} disabled={busy} onChange={event => void action(`tickets/${row.id}`,'PATCH',{priority:event.target.value})}>
              {['LOW','NORMAL','HIGH','URGENT'].map(priority => <option key={priority} value={priority}>{priority}</option>)}
            </select>
          </td>}
          {canManage && module.id === 'campaigns' && <td className="px-4 py-3">
            <button type="button" disabled={busy || ['RUNNING','SCHEDULED','COMPLETED'].includes(String(row.status))} className={button}
              onClick={() => void action(`campaigns/${row.id}/dispatch`)}>Disparar</button>
          </td>}
          {canManage && module.id === 'webhooks' && <td className="flex flex-wrap gap-2 px-4 py-3">
            <button type="button" disabled={busy || !row.enabled} className={button} onClick={() => void action(`/api/v1/webhooks/${row.id}/test`,'POST',{},true)}>Testar</button>
            <button type="button" disabled={busy} className={button} onClick={() => void action(`/api/v1/webhooks/${row.id}`,'PATCH',{enabled:!row.enabled},true)}>{row.enabled ? 'Desabilitar' : 'Habilitar'}</button>
            <button type="button" disabled={busy} className={button} onClick={() => {
              if (window.confirm('Excluir este webhook? O histórico de entregas será mantido.'))
                void action(`/api/v1/webhooks/${row.id}`,'DELETE',undefined,true);
            }}>Excluir</button>
          </td>}
          {canManage && module.id === 'api-keys' && <td className="px-4 py-3"><button type="button" disabled={busy || Boolean(row.revokedAt)} className={button}
            onClick={() => void action(`/api/v1/api-keys/${row.id}`,'DELETE',undefined,true)}>{row.revokedAt ? 'Revogada' : 'Revogar'}</button></td>}
          {canManage && module.id === 'agents' && <td className="px-4 py-3"><button type="button" disabled={busy} className={button}
            onClick={() => void action(`/api/v1/agents/gallery/${row.id}/enable`,'POST',{enabled:!row.enabled},true)}>{row.enabled ? 'Desativar' : 'Ativar'}</button></td>}
          {canManage && module.id === 'automations' && <td className="flex flex-wrap gap-2 px-4 py-3">
            {departmentsAccess && <>
              <button type="button" disabled={busy} className={button} onClick={() => setEditing(row)}>Editar</button>
              <button type="button" disabled={busy} className={button}
                onClick={() => void action(`automations/${row.id}`,'PATCH',{...automationFields(row),enabled:!row.enabled})}>
                {row.enabled ? 'Desativar' : 'Ativar'}
              </button>
            </>}
            <button type="button" disabled={busy} className={button}
              onClick={() => { if (window.confirm('Excluir esta regra de automação?')) void action(`automations/${row.id}`,'DELETE'); }}>
              Excluir
            </button>
          </td>}
          {canManage && ['wallets','tags','replies','templates'].includes(module.id) && <td className="px-4 py-3"><button type="button" disabled={busy} className={button}
            onClick={() => { if (window.confirm('Excluir este registro?')) void action(`${module.id}/${row.id}`,'DELETE'); }}>Excluir</button></td>}
        </tr>)}
        {rows.length === 0 && <tr><td colSpan={module.id === 'automations' ? 5 : 8} className="px-4 py-8 text-center text-muted-foreground">Nenhum registro cadastrado.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
