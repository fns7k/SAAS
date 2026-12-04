import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { Conversation, User } from '../../types';

export function TransferFields({ conversation, users, busy }: { conversation: Conversation; users: User[]; busy: boolean }) {
  const [queues, setQueues] = useState<Awaited<ReturnType<typeof api.getTransferQueues>>>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [department, setDepartment] = useState(conversation.department);
  const [assignee, setAssignee] = useState(conversation.assignedUserId ?? '');
  useEffect(() => {
    let active = true;
    api.getTransferQueues().then(result => { if (active) setQueues(result); })
      .catch(() => { if (active) setError('Não foi possível carregar as filas de destino.'); });
    return () => { active = false; };
  }, [attempt]);

  if (error) return <><p role="alert">{error}</p><button type="button" className="vit-inbox-button"
    onClick={() => { setError(''); setAttempt(value => value + 1); }}>Tentar novamente</button></>;
  if (!queues) return <p role="status">Carregando filas…</p>;
  const queue = queues.find(item => item.name === department);
  const eligible = users.filter(user => queue?.assigneeIds.includes(user.id));
  const selected = eligible.some(user => user.id === assignee) ? assignee : '';
  return <>
    <label>Fila de destino<select className="vit-inbox-field" name="department" value={queue?.name ?? ''} required
      onChange={event => { setDepartment(event.target.value); setAssignee(''); }}>
      <option value="" disabled>Selecione um setor</option>
      {queues.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
    </select></label>
    <label>Atribuir a<select className="vit-inbox-field" name="assignee" value={selected} onChange={event => setAssignee(event.target.value)}>
      <option value="">Encaminhar para a fila</option>
      {eligible.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
    </select></label>
    <button className="vit-inbox-button" disabled={busy || !queue}>Transferir</button>
  </>;
}
