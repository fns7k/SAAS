import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRightLeft, PackageCheck, UserRoundPlus } from 'lucide-react';
import { api } from '../../api/client';
import type { Conversation, Delivery, User } from '../../types';
import { ModuleState } from '../layout/ModuleState';

const statuses: Record<Delivery['status'], string> = {
  PENDING: 'Pendente', DISPATCHED: 'Despachado', DELIVERED: 'Entregue', ISSUE: 'Ocorrência',
};
const field = 'vz-form-field w-full rounded-lg border px-3 py-2';
const submit = 'vz-primary-button';

export function HandoverView({ currentUser, users, onUserCreated }: { currentUser: User; users: User[]; onUserCreated: (user: User) => void }) {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [editing, setEditing] = useState<Delivery>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = () => Promise.all([api.getDeliveries().then(setDeliveries), api.getConversations().then(setConversations)]);

  useEffect(() => { refresh().catch(err => setError(err.message)).finally(() => setLoading(false)); }, []);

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
    {canEdit && <form className="vz-module-card grid gap-3 md:grid-cols-4" onSubmit={event => void run(event, async data => {
      await api.transfer(String(data.get('case')), String(data.get('queue')), String(data.get('agent') || '') || null);
    })}>
      <h2 className="vz-module-title md:col-span-4"><ArrowRightLeft size={19} aria-hidden="true" /> Transferir atendimento</h2>
      <label className="text-sm">Conversa<select name="case" className={field} required>
        <option value="">Selecione</option>{conversations.filter(item => !['RESOLVED','CLOSED'].includes(item.status)).map(item =>
          <option value={item.id} key={item.id}>{item.contactName} · #{item.id}</option>)}
      </select></label>
      <label className="text-sm">Fila de destino<input className={field} name="queue" maxLength={100} required /></label>
      <label className="text-sm">Responsável<select className={field} name="agent"><option value="">Fila sem responsável</option>
        {users.filter(user => user.role !== 'AUDITOR').map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
      </select></label>
      <button className={submit + ' self-end'} disabled={busy}>Transferir</button>
    </form>}
    <div className="vz-module-card space-y-3">
      <h2 className="vz-module-title"><PackageCheck size={19} aria-hidden="true" /> Entregas</h2>
      {canEdit && <form key={editing?.id ?? 'new'} className="grid gap-3 md:grid-cols-4" onSubmit={event => void run(event, async data => {
        await api.saveDelivery({ orderReference: String(data.get('order')), conversationId: String(data.get('case') || '') || undefined,
          trackingCode: String(data.get('tracking') || '') || undefined, status: String(data.get('status')) as Delivery['status'] }, editing?.id);
        setEditing(undefined);
      })}>
        <label className="text-sm">Pedido<input className={field} name="order" defaultValue={editing?.orderReference} maxLength={255} required /></label>
        <label className="text-sm">Conversa<select className={field} name="case" defaultValue={editing?.conversationId || ''}>
          <option value="">Sem vínculo</option>{conversations.map(item => <option key={item.id} value={item.id}>{item.contactName} · #{item.id}</option>)}
        </select></label>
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
    </div>
    {currentUser.role === 'ADMIN' && <form className="vz-module-card grid gap-3 md:grid-cols-3" onSubmit={event => void run(event, async data => {
      const user = await api.createUser({ name: String(data.get('name')), email: String(data.get('email')), password: String(data.get('password')),
        department: String(data.get('department')), role: String(data.get('role')) as User['role'] });
      onUserCreated(user);
    })}>
      <h2 className="vz-module-title md:col-span-3"><UserRoundPlus size={19} aria-hidden="true" /> Cadastrar membro da equipe</h2>
      <label className="text-sm">Nome<input name="name" required className={field} /></label>
      <label className="text-sm">E-mail<input name="email" type="email" required className={field} /></label>
      <label className="text-sm">Senha inicial<input name="password" type="password" autoComplete="new-password" minLength={12} required className={field} /></label>
      <label className="text-sm">Departamento<input name="department" required className={field} /></label>
      <label className="text-sm">Perfil<select name="role" className={field}>
        {['AGENT','SUPERVISOR','AUDITOR','ADMIN'].map(role => <option key={role}>{role}</option>)}
      </select></label>
      <button className={submit + ' self-end'} disabled={busy}>Cadastrar</button>
    </form>}
  </section>;
}
