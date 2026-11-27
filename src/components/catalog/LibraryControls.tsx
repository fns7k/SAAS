import type { ReactNode } from 'react';
import { ExternalLink, Pencil, Plus, Search, Trash2, X, type LucideIcon } from 'lucide-react';
import { Modal } from '../layout/Modal';
import './library.css';

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
export const normalizeSearch = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function LibraryToolbar({ search, setSearch, category, setCategory, categories, placeholder, onAdd, addLabel }: {
  search: string; setSearch: (search: string) => void; category: string; setCategory: (category: string) => void;
  categories: string[]; placeholder: string; onAdd?: () => void; addLabel?: string;
}) {
  return <div className="vz-library-toolbar">
    <label className="vz-library-label vz-library-search">Pesquisar
      <span className="vz-library-input">
        <Search size={16} aria-hidden="true" />
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={placeholder} maxLength={255} />
      </span>
    </label>
    <label className="vz-library-label vz-library-filter">Categoria
      <select value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Todas as categorias</option>
        {categories.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
    {onAdd && <button className="vz-library-button" type="button" onClick={onAdd}><Plus size={17} aria-hidden="true" /> {addLabel}</button>}
  </div>;
}

export function LibraryEmpty({ icon: Icon, title, detail, children }: {
  icon: LucideIcon; title: string; detail: string; children?: ReactNode;
}) {
  return <div className="vz-library-empty" role="status">
    <span><Icon size={22} aria-hidden="true" /></span>
    <h2>{title}</h2><p>{detail}</p>{children}
  </div>;
}

export function LibraryDescription({ content }: { content: string }) {
  if (content.length <= 220) return <p className="vz-library-card-summary">{content}</p>;
  return <details className="vz-library-card-desc">
    <summary>
      <span className="vz-show-more"><span className="vz-library-summary-preview">{content.slice(0, 217).trimEnd()}…</span> Ler mais</span>
      <span className="vz-show-less">Mostrar menos</span>
    </summary>
    <p className="vz-library-card-summary">{content}</p>
  </details>;
}

export function LibrarySource({ url, label = 'Ver fonte' }: { url: string; label?: string }) {
  return <a className="vz-library-link" href={url} target="_blank" rel="noopener noreferrer">
    {label} <ExternalLink size={13} aria-hidden="true" />
  </a>;
}

export function LibraryActions({ name, disabled, onEdit, onRemove }: {
  name: string; disabled: boolean; onEdit: () => void; onRemove: () => void;
}) {
  return <div className="vz-library-actions">
    <button type="button" className="vz-library-icon" aria-label={`Editar ${name}`} title="Editar" disabled={disabled} onClick={onEdit}>
      <Pencil size={15} aria-hidden="true" />
    </button>
    <button type="button" className="vz-library-icon" data-danger aria-label={`Excluir ${name}`} title="Excluir" disabled={disabled} onClick={onRemove}>
      <Trash2 size={15} aria-hidden="true" />
    </button>
  </div>;
}

export function LibraryEditor({ title, busy, onClose, children }: {
  title: string; busy: boolean; onClose: () => void; children: ReactNode;
}) {
  function dismiss() { if (!busy) onClose(); }
  return <Modal label={title} className="vz-library-dialog" onClose={dismiss}>
    <header>
      <h2>{title}</h2>
      <button type="button" className="vz-library-icon" aria-label="Fechar" onClick={dismiss} disabled={busy}><X size={18} aria-hidden="true" /></button>
    </header>
    {children}
  </Modal>;
}
