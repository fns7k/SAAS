import { useEffect, useState } from 'react';

const modules = [
  { id: 'contacts', title: 'Contatos', fields: ['name', 'email', 'phone'] },
  { id: 'wallets', title: 'Carteiras', fields: ['name'] },
  { id: 'tags', title: 'Etiquetas', fields: ['name', 'color'] },
  { id: 'replies', title: 'Respostas rápidas', fields: ['name', 'content'] },
  { id: 'templates', title: 'Templates WhatsApp', fields: ['name', 'body'] },
  { id: 'tickets', title: 'Tickets', fields: ['conversationId', 'title', 'description', 'department'] },
  { id: 'campaigns', title: 'Campanhas WhatsApp', fields: ['name'] },
  { id: 'automations', title: 'Automação de conversas', fields: ['name', 'triggerType'] },
  { id: 'skills', title: 'Habilidades dos operadores', fields: [] },
  { id: 'funnels', title: 'Funil de atendimentos', fields: [] },
  { id: 'monitor', title: 'Monitoramento', fields: [] },
  { id: 'analytics', title: 'Relacionamento e NPS', fields: [] },
  { id: 'calls', title: 'Webphone', fields: ['conversationId', 'contactId', 'direction'] },
  { id: 'webhooks', title: 'Webhooks', fields: ['name', 'url', 'secret', 'events'] },
  { id: 'webhook-events', title: 'Histórico de webhooks', fields: [] },
  { id: 'api-keys', title: 'Chaves de API', fields: ['label', 'scopes'] },
  { id: 'agents', title: 'Galeria de agentes', fields: [] },
] as const;

export function WorkspaceView({ moduleId }: { moduleId: string }) {
  const module = modules.find(item => item.id === moduleId) ?? modules[0];
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = () => fetch(`/api/v1/workspace/${module.id}`, { credentials: 'same-origin' }).then(async response => { if (!response.ok) throw new Error((await response.json()).message || 'Falha ao carregar.'); return response.json(); }).then(setRows).catch(err => setError(err.message));
  useEffect(() => { setError(''); void load(); }, [module.id]);
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const body:Record<string,unknown> = Object.fromEntries(new FormData(event.currentTarget));
    if(typeof body.events==='string')body.events=body.events.split(',').map(value=>value.trim()).filter(Boolean);
    if(typeof body.scopes==='string')body.scopes=body.scopes.split(',').map(value=>value.trim()).filter(Boolean);
    const response = await fetch(`/api/v1/workspace/${module.id}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) { setError((await response.json()).message || 'Não foi possível salvar.'); return; }
    setNotice('Registro salvo no PostgreSQL.'); event.currentTarget.reset(); await load();
  }
  async function action(path: string, method = 'POST') {
    const response=await fetch(`/api/v1/workspace/${path}`,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:method==='DELETE'?undefined:JSON.stringify({})});
    if(!response.ok){setError((await response.json()).message||'Ação não concluída.');return;}
    setNotice('Ação concluída e registrada.');await load();
  }
  return <section className="space-y-4">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-[#e7f3eb] p-3 text-sm text-[#176548]">{notice}</p>}
    {module.id==='templates'&&<button type="button" onClick={()=>void action('templates/sync')} className="min-h-10 rounded-[10px] border border-[#dce5dd] bg-white px-4 text-sm font-semibold text-[#176548]">Sincronizar templates aprovados da Meta</button>}
    {module.fields.length > 0 && <form onSubmit={event => void create(event)} className="grid gap-3 rounded-2xl border border-[#e0e7e0] bg-white p-5 sm:grid-cols-2">
      {module.fields.map(field => <label className="text-xs font-semibold capitalize text-[#5d7065]" key={field}>{field}<input name={field} required={!['description','contactId'].includes(field)} className="mt-1.5 min-h-11 w-full rounded-[10px] border border-[#dce5dd] px-3 text-sm text-[#152720]" /></label>)}
      <button className="min-h-10 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white sm:col-span-2">Salvar</button>
    </form>}
    <div className="overflow-x-auto rounded-2xl border border-[#e0e7e0] bg-white"><table className="w-full text-left text-sm"><thead className="bg-[#f8f9f6] text-xs uppercase text-[#5d7065]"><tr>{Object.keys(rows[0] ?? { status: '', name: '', created_at: '' }).slice(0, 6).map(key => <th key={key} className="px-4 py-3">{key}</th>)}{module.id==='campaigns'&&<th className="px-4 py-3">Ação</th>}</tr></thead><tbody className="divide-y divide-[#edf1eb]">{rows.map((row, index) => <tr key={String(row.id ?? index)}>{Object.keys(rows[0] ?? {}).slice(0, 6).map(key => <td key={key} className="max-w-xs truncate px-4 py-3">{String(row[key] ?? '—')}</td>)}{module.id==='campaigns'&&<td className="px-4 py-3"><button type="button" onClick={()=>void action(`campaigns/${encodeURIComponent(String(row.id))}/dispatch`)} className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-[#176548]">Disparar</button></td>}</tr>)}{rows.length === 0 && <tr><td className="px-4 py-8 text-center text-[#5d7065]">Nenhum registro cadastrado.</td></tr>}</tbody></table></div>
  </section>;
}
