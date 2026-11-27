import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, History, RefreshCw, Search } from 'lucide-react';
import { api } from '../../api/client';
import type { AuditLog } from '../../types';
import { ModuleState } from '../layout/ModuleState';

export function AuditView() {
  const [entries, setEntries] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    const timer = setTimeout(() => {
      api.getAuditLogs(search, offset).then(data => { if (active) setEntries(data); })
        .catch(err => { if (active) setError(err.message); })
        .finally(() => { if (active) setLoading(false); });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [search, offset, refresh]);

  return <section className="vz-module-card vz-audit" aria-label="Eventos de auditoria" aria-busy={loading}>
    <div className="vz-module-toolbar">
      <label className="vz-search-field">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Pesquisar auditoria" placeholder="Ação, entidade ou usuário" value={search} maxLength={200}
          onChange={event => { setSearch(event.target.value); setOffset(0); }} />
      </label>
      <button className="vz-secondary-button" type="button" onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
    </div>
    {error && <p role="alert" className="vz-feedback">{error}</p>}
    {loading && <ModuleState icon={History} title="Carregando eventos…" loading />}
    {!loading && !error && <>
      {entries.length === 0 ? <ModuleState icon={History} title="Nenhum evento encontrado" description={search ? 'Tente outro termo de busca.' : undefined} /> :
        <div className="vz-table-scroll" tabIndex={0} role="region" aria-label="Tabela de eventos">
          <table className="vz-table">
            <thead><tr>{['Data e hora', 'Usuário', 'Ação', 'Entidade', 'Detalhes'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{entries.map(item => <tr key={item.id}>
              <td><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('pt-BR')}</time></td>
              <td>{item.userEmail ?? 'Sistema'}</td>
              <td><span className="vz-module-tag">{item.action}</span></td>
              <td>{item.resourceType} {item.resourceId && <small>{item.resourceId}</small>}</td>
              <td>{item.details && <details><summary>Ver detalhes</summary><pre>{JSON.stringify(item.details, null, 2)}</pre></details>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      <div className="vz-table-footer">
        <span>Página {Math.floor(offset / 50) + 1}</span>
        <div>
          <button className="vz-secondary-button" type="button" disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - 50))}><ChevronLeft size={16} aria-hidden="true" /> Anterior</button>
          <button className="vz-secondary-button" type="button" disabled={entries.length < 50} onClick={() => setOffset(value => value + 50)}>Próxima <ChevronRight size={16} aria-hidden="true" /></button>
        </div>
      </div>
    </>}
  </section>;
}
