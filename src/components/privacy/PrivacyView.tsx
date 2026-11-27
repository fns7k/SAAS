import { useEffect, useState, type FormEvent } from 'react';
import { ClipboardList, ShieldCheck, TimerReset } from 'lucide-react';
import { api } from '../../api/client';
import type { PrivacyRequest, User } from '../../types';
import { ModuleState } from '../layout/ModuleState';

const types: Record<PrivacyRequest['requestType'], string> = {
  ACCESS: 'Acesso e exportação', RECTIFICATION: 'Retificação', ANONYMIZATION: 'Anonimização', DELETION: 'Exclusão',
};
const statuses: Record<PrivacyRequest['status'], string> = {
  PENDING: 'Pendente', IN_REVIEW: 'Em análise', COMPLETED: 'Concluído', REJECTED: 'Recusado',
};
const input = 'vz-form-field w-full rounded-lg border p-2';
const action = 'vz-primary-button';

export function PrivacyView({ currentUser }: { currentUser: User }) {
  const [requests, setRequests] = useState<PrivacyRequest[]>([]);
  const [days, setDays] = useState<number>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const canManage = currentUser.role === 'ADMIN' || currentUser.role === 'SUPERVISOR';
  const refresh = () => Promise.all([api.getPrivacyRequests().then(setRequests), api.getRetention().then(data => setDays(data.days))]);

  useEffect(() => { refresh().catch(err => setError(err.message)).finally(() => setLoading(false)); }, []);

  async function run(work: () => Promise<void>, success = 'Alteração registrada.') {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await work(); await refresh(); setNotice(success); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      await api.createPrivacyRequest({ contactName: String(data.get('name')), contactEmail: String(data.get('email') || '') || undefined,
        contactPhone: String(data.get('phone') || '').replace(/\D/g, '') || undefined,
        contactDocument: String(data.get('document') || ''), requestType: String(data.get('type')) as PrivacyRequest['requestType'],
        justification: String(data.get('reason') || '') });
      form.reset();
    });
  }

  function exportData(request: PrivacyRequest) {
    if (!window.confirm('Você verificou a identidade do titular e confirma a exportação dos dados?')) return;
    void run(async () => {
      const data = await api.exportPrivacy(request.id);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const download = document.createElement('a');
      download.href = url; download.download = 'dados-titular-' + request.id + '.json'; download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'Exportação registrada em auditoria.');
  }

  function update(request: PrivacyRequest, status: 'IN_REVIEW'|'COMPLETED'|'REJECTED') {
    let confirm = false;
    let resolutionNotes: string | undefined;
    let changes: { contactName?: string; contactEmail?: string } | undefined;
    if (status === 'COMPLETED') {
      confirm = window.confirm('Você verificou a identidade do titular e confirma a operação de ' + types[request.requestType].toLowerCase() + '?');
      if (!confirm) return;
      if (request.requestType === 'RECTIFICATION') {
        const name = window.prompt('Nome corrigido (deixe em branco para manter o atual).');
        if (name === null) return;
        const email = window.prompt('E-mail corrigido (deixe em branco para manter o atual).');
        if (email === null || (!name.trim() && !email.trim())) return;
        changes = { contactName: name.trim() || undefined, contactEmail: email.trim() || undefined };
      }
    } else if (status === 'REJECTED') {
      resolutionNotes = window.prompt('Motivo da recusa') ?? undefined;
      if (resolutionNotes === undefined) return;
    }
    void run(async () => { await api.updatePrivacyRequest(request.id, { status, resolutionNotes, confirm, changes }); });
  }

  return <section className="vz-module-stack" aria-label="Gestão de privacidade">
    {error && <p role="alert" className="vz-feedback">{error}</p>}
    {notice && <p role="status" className="vz-section-note">{notice}</p>}
    <div className="vz-module-card space-y-3 text-sm">
      <h2 className="vz-module-title"><TimerReset size={19} aria-hidden="true" /> Retenção de atendimentos encerrados</h2>
      {days !== undefined && <p>Prazo atual de {days} dias.</p>}
      {currentUser.role === 'ADMIN' && days !== undefined && <form key={days} className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void run(async () => { await api.setRetention(Number(form.get('days'))); });
      }}>
        <label>Prazo em dias<input name="days" className={input} type="number" min={1} max={3650} defaultValue={days} required /></label>
        <button className={action} disabled={busy}>Salvar política</button>
        <button type="button" disabled={busy} className="vz-secondary-button" onClick={() => {
          if (window.confirm('Confirma a exclusão dos atendimentos encerrados cujo prazo de retenção expirou?'))
            void run(async () => { await api.applyRetention(); }, 'Política de retenção aplicada.');
        }}>Aplicar agora</button>
      </form>}
    </div>
    {canManage && <form onSubmit={create} className="vz-module-card grid gap-3 text-sm md:grid-cols-2">
      <h2 className="vz-module-title md:col-span-2"><ShieldCheck size={19} aria-hidden="true" /> Registrar solicitação do titular</h2>
      <label>Nome<input className={input} name="name" maxLength={255} required /></label>
      <label>E-mail cadastrado<input className={input} name="email" type="email" maxLength={255} /></label>
      <label>Telefone cadastrado com DDI<input className={input} name="phone" type="tel" maxLength={25} /></label>
      <label>Tipo<select name="type" className={input}>{Object.entries(types).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Documento (opcional)<input name="document" className={input} maxLength={50} /></label>
      <label className="md:col-span-2">Justificativa<textarea name="reason" className={input} maxLength={8000} /></label>
      <button className={action + ' justify-self-start'} disabled={busy}>Registrar</button>
    </form>}
    <div className="vz-module-card space-y-3">
      <h2 className="vz-module-title"><ClipboardList size={19} aria-hidden="true" /> Solicitações registradas</h2>
      {loading && <ModuleState icon={ClipboardList} title="Carregando solicitações…" loading />}
      {!loading && !error && requests.length === 0 && <ModuleState icon={ClipboardList} title="Nenhuma solicitação cadastrada" />}
      <ul className="divide-y divide-slate-200">
        {requests.map(item => <li key={item.id} className="space-y-1 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 break-all"><strong>{item.contactName}</strong><span>{item.contactEmail || item.contactPhone}</span><span className="vz-module-tag">{types[item.requestType]}</span><span className="vz-module-tag" data-tone={item.status === 'COMPLETED' ? 'green' : undefined}>{statuses[item.status]}</span></div>
          {item.justification && <p className="whitespace-pre-wrap">{item.justification}</p>}
          {item.resolutionNotes && <p className="whitespace-pre-wrap">{item.resolutionNotes}</p>}
          {canManage && item.status !== 'REJECTED' && (item.status !== 'COMPLETED' || item.requestType === 'ACCESS') &&
            <div className="flex flex-wrap gap-3 py-1 text-emerald-800">
              {item.status === 'PENDING' && <button className="underline" disabled={busy} onClick={() => update(item,'IN_REVIEW')}>Iniciar análise</button>}
              {item.requestType === 'ACCESS' ? <button className="underline" disabled={busy} onClick={() => exportData(item)}>Exportar dados</button> :
                <button className="underline" disabled={busy} onClick={() => update(item,'COMPLETED')}>{types[item.requestType]}</button>}
              {item.status !== 'COMPLETED' && <button className="underline" disabled={busy} onClick={() => update(item,'REJECTED')}>Recusar</button>}
            </div>}
        </li>)}
      </ul>
    </div>
  </section>;
}
