import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRightLeft, ChevronDown, PackageCheck, UserRoundPlus } from 'lucide-react';
import { api } from '../../api/client';
import type { Conversation, Delivery, Department, User } from '../../types';
import { ModuleState } from '../layout/ModuleState';

const statuses: Record<Delivery['status'], string> = {
  PENDING: 'Pendente', DISPATCHED: 'Despachado', DELIVERED: 'Entregue', ISSUE: 'Ocorrência',
};
const field = 'vz-form-field w-full rounded-lg border px-3 py-2';
const submit = 'vz-primary-button';

export function HandoverView({ currentUser, users, onUserCreated, deliveriesAvailable, internalAvailable, inboxAccess }: {
  currentUser: User; users: User[]; onUserCreated: (user: User) => void; deliveriesAvailable:boolean; internalAvailable:boolean; inboxAccess:boolean;
}) {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [departments,setDepartments] = useState<Department[]>([]);
  const [editing, setEditing] = useState<Delivery>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = () => Promise.all([
    deliveriesAvailable ? api.getDeliveries().then(setDeliveries) : Promise.resolve(),
    inboxAccess ? api.getConversations().then(setConversations) : Promise.resolve(),
    api.getDepartments().then(setDepartments),
  ]);

  useEffect(() => { refresh().catch(err => setError(err.message)).finally(() => setLoading(false)); }, [deliveriesAvailable,inboxAccess]);

  async function run(event: FormEvent<HTMLFormElement>, action: (body: FormData) => Promise<void>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true); setError(''); setNotice('');
    try { await action(new FormData(form)); form.reset(); await refresh(); setNotice('Alteração registrada.'); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  const canEdit = currentUser.role !== 'AUDITOR';
  return <section className="vz-module-stack" aria-label="Gestão de transferências e entregas">
    {error && <p role="alert" className="vz-feedback">{error}</p>}
    {notice && <p role="status" className="vz-section-note">{notice}</p>}
    {canEdit && inboxAccess && internalAvailable && departments.some(item => item.customerVisible === false) &&
      <form className="vz-module-card grid gap-3 md:grid-cols-3" onSubmit={event => void run(event, async data => {
        await api.openInternalCase({departmentId:String(data.get('departmentId')),subject:String(data.get('subject')),content:String(data.get('content'))});
      })}>
        <h2 className="vz-module-title md:col-span-3">Abrir chamado interno</h2>
        <label className="text-sm">Setor de destino<select name="departmentId" className={field} required>
          <option value="">Selecione</option>
          {departments.filter(item => item.customerVisible === false).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="text-sm md:col-span-2">Assunto<input name="subject" className={field} required maxLength={255} /></label>
        <label className="text-sm md:col-span-3">Mensagem<textarea name="content" className={field} required maxLength={8000} rows={2} /></label>
        <button className={submit} disabled={busy}>Abrir chamado</button>
      </form>}
    {canEdit && inboxAccess && <form className="vz-module-card grid gap-3 md:grid-cols-4" onSubmit={event => void run(event, async data => {
      await api.transfer(String(data.get('case')), String(data.get('queue')), String(data.get('agent') || '') || null);
    })}>
      <h2 className="vz-module-title md:col-span-4"><ArrowRightLeft size={19} aria-hidden="true" /> Transferir atendimento</h2>
      <label className="text-sm">Conversa<select name="case" className={field} required>
        <option value="">Selecione</option>{conversations.filter(item => !['RESOLVED','CLOSED'].includes(item.status)).map(item =>
          <option value={item.id} key={item.id}>{item.contactName} · #{item.id}</option>)}
      </select></label>
      <label className="text-sm">Fila de destino<input className={field} name="queue" list="handover-departments" maxLength={100} required />
        <datalist id="handover-departments">{departments.map(item => <option key={item.id} value={item.name} />)}</datalist>
      </label>
      <label className="text-sm">Responsável<select className={field} name="agent"><option value="">Fila sem responsável</option>
        {users.filter(user => user.role !== 'AUDITOR').map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
      </select></label>
      <button className={submit + ' self-end'} disabled={busy}>Transferir</button>
    </form>}
    {deliveriesAvailable ? <div className="vz-module-card space-y-3">
      <h2 className="vz-module-title"><PackageCheck size={19} aria-hidden="true" /> Entregas</h2>
      {canEdit && <form key={editing?.id ?? 'new'} className="grid gap-3 md:grid-cols-4" onSubmit={event => void run(event, async data => {
        await api.saveDelivery({ orderReference: String(data.get('order')), conversationId: String(data.get('case') || '') || undefined,
          trackingCode: String(data.get('tracking') || '') || undefined, status: String(data.get('status')) as Delivery['status'] }, editing?.id);
        setEditing(undefined);
      })}>
        <label className="text-sm">Pedido<input className={field} name="order" defaultValue={editing?.orderReference} maxLength={255} required /></label>
        {inboxAccess && <label className="text-sm">Conversa<select className={field} name="case" defaultValue={editing?.conversationId || ''}>
          <option value="">Sem vínculo</option>{conversations.map(item => <option key={item.id} value={item.id}>{item.contactName} · #{item.id}</option>)}
        </select></label>}
        <label className="text-sm">Rastreio<input className={field} name="tracking" defaultValue={editing?.trackingCode} maxLength={255} /></label>
        <label className="text-sm">Status<select className={field} name="status" defaultValue={editing?.status || 'PENDING'}>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button className={submit} disabled={busy}>{editing ? 'Salvar alterações' : 'Registrar entrega'}</button>
        {editing && <button type="button" className="underline" onClick={() => setEditing(undefined)}>Cancelar</button>}
      </form>}
      {loading && <ModuleState icon={PackageCheck} title="Carregando entregas…" loading />}
      {!loading && !error && deliveries.length === 0 && <ModuleState icon={PackageCheck} title="Nenhuma entrega registrada" />}
      <ul className="divide-y divide-slate-200">
        {deliveries.map(item => <li className="flex flex-wrap items-center gap-3 py-3 text-sm" key={item.id}>
          <strong className="break-all">{item.orderReference}</strong><span className="vz-module-tag" data-tone={item.status === 'DELIVERED' ? 'green' : undefined}>{statuses[item.status]}</span>{item.trackingCode && <span className="break-all">{item.trackingCode}</span>}
          {item.conversationId && <span>#{item.conversationId}</span>}
          {canEdit && <button className="ml-auto underline" onClick={() => setEditing(item)}>Editar</button>}
        </li>)}
      </ul>
    </div> : <p className="vz-module-card">Pedidos e entregas indisponíveis no plano contratado.</p>}
    {currentUser.role === 'ADMIN' && <StaffManager departments={departments} onSave={onUserCreated} />}
  </section>;
}

const roleLabels = { AGENT:'Atendente', SUPERVISOR:'Supervisor', AUDITOR:'Auditor', ADMIN:'Administrador da empresa' };

function StaffDepartmentPicker({ departments, initialIds }: { departments: Department[]; initialIds?: string[] }) {
  const [selected, setSelected] = useState(() => new Set(initialIds));
  const summary = selected.size === 0 ? 'Selecionar setores' :
    selected.size === 1 ? '1 setor selecionado' : `${selected.size} setores selecionados`;

  return <fieldset className="min-w-0 text-sm">
    <legend>Setores de trabalho</legend>
    <details className="vz-sector-picker" onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }}>
      <summary>
        <span>{summary}</span><ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="vz-sector-picker-panel">
        <p className="vz-sector-picker-hint">Para atendentes, apenas os setores marcados ficam acessíveis na fila.</p>
        {departments.length ? <div className="vz-sector-picker-options">
          {departments.map(department => <label key={department.id}>
            <input name="departmentIds" type="checkbox" value={department.id} checked={selected.has(department.id)}
              onChange={event => {
                const checked = event.currentTarget.checked;
                setSelected(previous => {
                  const next = new Set(previous);
                  if (checked) next.add(department.id);
                  else next.delete(department.id);
                  return next;
                });
              }} />
            <span>{department.name}</span>
          </label>)}
        </div> : <p className="vz-sector-picker-hint">Nenhum setor cadastrado.</p>}
      </div>
    </details>
  </fieldset>;
}

function StaffManager({ departments,onSave }: { departments:Department[]; onSave:(user:User) => void }) {
  const [staff,setStaff] = useState<Awaited<ReturnType<typeof api.listStaff>>>([]);
  const [id,setId] = useState('');
  const [feedback,setFeedback] = useState<{message:string;error:boolean}>();
  const [busy,setBusy] = useState(false);
  const editing = staff.find(item => item.id === id);

  useEffect(() => {
    api.listStaff().then(setStaff).catch((error:Error) => setFeedback({message:error.message,error:true}));
  },[]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const data = { name:String(form.get('name')),email:String(form.get('email')),role:String(form.get('role')) as User['role'],
      departmentIds:form.getAll('departmentIds').map(String),department:editing?.department };
    setFeedback(undefined); setBusy(true);
    try {
      const user = editing ? await api.updateStaff(editing.id,{...data,password:password || undefined,active:form.has('active')})
        : await api.createUser({...data,password});
      setId(user.id);
      setStaff(await api.listStaff());
      onSave(user);
      setFeedback({message:'Colaborador salvo.',error:false});
    } catch (error) { setFeedback({message:error instanceof Error ? error.message : 'Não foi possível salvar.',error:true}); }
    finally { setBusy(false); }
  }

  return <section className="vz-module-card space-y-3">
    <h2 className="vz-module-title"><UserRoundPlus size={19} aria-hidden="true" /> Equipe e setores</h2>
    <label className="text-sm">Colaborador<select className={field} value={id} onChange={event => setId(event.target.value)} disabled={busy}>
      <option value="">Cadastrar colaborador</option>
      {staff.map(user => <option key={user.id} value={user.id}>{user.name}{user.isActive ? '' : ' (inativo)'}</option>)}
    </select></label>
    <form className="grid gap-3 md:grid-cols-3" key={JSON.stringify(editing ?? '')} onSubmit={save}>
      <label className="text-sm">Nome<input name="name" required className={field} defaultValue={editing?.name} /></label>
      <label className="text-sm">E-mail<input name="email" type="email" required className={field} defaultValue={editing?.email} /></label>
      <label className="text-sm">{editing ? 'Nova senha (opcional)' : 'Senha inicial'}
        <input name="password" type="password" autoComplete="new-password" minLength={12} required={!editing} className={field} />
      </label>
      <label className="text-sm">Perfil<select name="role" className={field} defaultValue={editing?.role ?? 'AGENT'}>
        {Object.entries(roleLabels).map(([key,label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      <StaffDepartmentPicker departments={departments} initialIds={editing?.departmentIds} />
      {editing && <label className="text-sm"><input name="active" type="checkbox" defaultChecked={editing.isActive} /> Conta ativa</label>}
      <button className={submit + ' self-end'} disabled={busy}>{editing ? 'Salvar colaborador' : 'Cadastrar colaborador'}</button>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
  </section>;
}
