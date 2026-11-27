import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, LoaderCircle, SearchX, Sparkles } from 'lucide-react';
import { api, type SearchResult } from '../../api/client';
import type { KnowledgeDocument } from '../../types';
import { errorText, LibraryActions, LibraryDescription, LibraryEditor, LibraryEmpty, LibrarySource, LibraryToolbar, normalizeSearch } from '../catalog/LibraryControls';

export function KnowledgeView({ canEdit }: { canEdit: boolean }) {
  const [docs, setDocs] = useState<KnowledgeDocument[]>();
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<Partial<KnowledgeDocument> | null>(null);
  const [editorError, setEditorError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string>();
  const [testQuery, setTestQuery] = useState('');
  const [testResult, setTestResult] = useState<SearchResult>();
  const [testError, setTestError] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    let active = true;
    api.getKnowledge().then(data => { if (active) setDocs(data); })
      .catch(err => { if (active) setLoadError(errorText(err)); });
    return () => { active = false; };
  }, [revision]);

  const categories = [...new Set(docs?.map(doc => doc.category))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const phrase = normalizeSearch(search);
  const filtered = docs?.filter(doc => (!category || doc.category === category) &&
    [doc.title, doc.content, doc.category].some(value => normalizeSearch(value).includes(phrase))) ?? [];

  async function testSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = testQuery.trim();
    if (!query || isSearching) return;
    setIsSearching(true);
    setTestError('');
    setTestResult(undefined);
    try { setTestResult(await api.searchKnowledge(query)); }
    catch (err) { setTestError(errorText(err)); }
    finally { setIsSearching(false); }
  }

  function openEditor(doc: Partial<KnowledgeDocument> = {}) {
    setEditing(doc);
    setEditorError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !editing) return;
    const form = new FormData(event.currentTarget);
    const data = {
      title: String(form.get('title') ?? ''), category: String(form.get('category') ?? ''),
      content: String(form.get('content') ?? ''), sourceUrl: String(form.get('sourceUrl') ?? ''),
      isVerified: form.has('isVerified'), isActive: form.has('isActive'),
      verificationNotes: String(form.get('verificationNotes') ?? '').trim(),
    };
    setSaving(true);
    setEditorError('');
    try {
      const saved = editing.id ? await api.updateKnowledge(editing.id, data) : await api.createKnowledge(data);
      setDocs(current => [saved, ...(current ?? []).filter(doc => doc.id !== saved.id)]);
      setSearch('');
      setCategory('');
      setEditing(null);
    } catch (err) { setEditorError(errorText(err)); }
    finally { setSaving(false); }
  }

  async function remove(doc: KnowledgeDocument) {
    if (deleting || !window.confirm(`Excluir o documento “${doc.title}”?`)) return;
    setDeleting(doc.id);
    setError('');
    try {
      await api.deleteKnowledge(doc.id);
      setDocs(current => current?.filter(item => item.id !== doc.id));
      setCategory('');
    } catch (err) { setError(errorText(err)); }
    finally { setDeleting(undefined); }
  }

  return <section className="vz-library" aria-label="Documentos de conhecimento">
    <section className="vz-library-rag" aria-labelledby="rag-title">
      <div>
        <h2 id="rag-title"><Sparkles size={17} aria-hidden="true" /> Testar a busca da IA</h2>
        <p>Veja os trechos recuperados do catálogo e dos documentos ativos e verificados.</p>
      </div>
      <form onSubmit={testSearch} aria-busy={isSearching}>
        <input aria-label="Pergunta para testar a busca" placeholder="Ex.: Onde fica a fábrica?"
          maxLength={8000} value={testQuery} onChange={event => setTestQuery(event.target.value)} />
        <button type="submit" className="vz-library-button" disabled={!testQuery.trim() || isSearching}>
          {isSearching ? 'Buscando…' : 'Buscar fontes'}
        </button>
      </form>
      {testError && <p className="vz-library-error" role="alert">{testError}</p>}
      {testResult && <div className="vz-library-rag-result" role="status">
        {testResult.citations.length ? <>
          <div className="vz-library-card-meta">
            <strong>{testResult.citations.length} {testResult.citations.length === 1 ? 'fonte recuperada' : 'fontes recuperadas'}</strong>
            <span className="vz-library-pill">Relevância: {Math.round(testResult.confidenceScore * 100)}%</span>
          </div>
          <pre>{testResult.contextText}</pre>
        </> : <p>Nenhum trecho foi encontrado. Tente termos mais específicos.</p>}
      </div>}
    </section>
    <LibraryToolbar search={search} setSearch={setSearch} category={category} setCategory={setCategory} categories={categories}
      placeholder="Título, categoria ou trecho" onAdd={canEdit && docs && !deleting ? () => openEditor() : undefined} addLabel="Novo documento" />
    {error && <p className="vz-library-error" role="alert">{error}</p>}
    {loadError && <p className="vz-library-error" role="alert">{loadError} <button type="button" onClick={() => { setLoadError(''); setRevision(value => value + 1); }}>Tentar novamente</button></p>}
    {!docs && !loadError && <LibraryEmpty icon={LoaderCircle} title="Carregando documentos" detail="Consultando a base de conhecimento." />}
    {docs && filtered.length === 0 && <LibraryEmpty
      icon={docs.length ? SearchX : BookOpen}
      title={docs.length ? 'Nenhum documento encontrado' : 'Nenhum documento cadastrado'}
      detail={docs.length ? 'Experimente outro termo ou retire os filtros.' : 'Adicione fontes para embasar as respostas da IA.'}>
      {!!docs.length && <button type="button" className="vz-library-button" data-tone="neutral" onClick={() => { setSearch(''); setCategory(''); }}>Limpar filtros</button>}
    </LibraryEmpty>}
    {filtered.length > 0 && <>
      <p className="vz-library-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'documento' : 'documentos'}</p>
      <div className="vz-library-grid" data-kind="documents">
        {filtered.map(doc => <article className="vz-library-card" key={doc.id}>
          <div className="vz-library-card-meta">
            <p className="vz-library-eyebrow">{doc.category}</p>
            <span className="vz-library-pill" data-tone={!doc.isActive || !doc.isVerified ? 'waiting' : 'success'}>
              {!doc.isActive ? 'Inativo' : doc.isVerified ? 'Verificado' : 'Aguardando verificação'}
            </span>
          </div>
          <div><h2>{doc.title}</h2></div>
          <LibraryDescription content={doc.content} />
          <footer className="vz-library-card-bottom">
            {doc.sourceUrl ? <LibrarySource url={doc.sourceUrl} /> : <span>Fonte interna</span>}
            {canEdit && <LibraryActions name={doc.title} disabled={!!deleting} onEdit={() => openEditor(doc)} onRemove={() => void remove(doc)} />}
          </footer>
        </article>)}
      </div>
    </>}
    {editing && <LibraryEditor title={editing.id ? 'Editar documento' : 'Novo documento'} busy={saving} onClose={() => setEditing(null)}>
      <form onSubmit={save} aria-busy={saving}>
        <div className="vz-library-fields">
          <label className="vz-library-label vz-library-full">Título
            <input name="title" defaultValue={editing.title} required maxLength={255} />
          </label>
          <label className="vz-library-label">Categoria
            <input name="category" defaultValue={editing.category} required maxLength={100} />
          </label>
          <label className="vz-library-label">URL da fonte
            <input name="sourceUrl" type="url" defaultValue={editing.sourceUrl} maxLength={500} />
          </label>
          <label className="vz-library-label vz-library-full">Conteúdo
            <textarea name="content" defaultValue={editing.content} required maxLength={80000} rows={7} />
          </label>
          <label className="vz-library-check"><input type="checkbox" name="isVerified" defaultChecked={editing.isVerified ?? false} /> Fonte verificada</label>
          <label className="vz-library-check"><input type="checkbox" name="isActive" defaultChecked={editing.isActive ?? true} /> Documento ativo</label>
          <label className="vz-library-label vz-library-full">Observações da verificação
            <textarea name="verificationNotes" defaultValue={editing.verificationNotes} maxLength={5000} rows={2} />
          </label>
          {editorError && <p className="vz-library-error vz-library-full" role="alert">{editorError}</p>}
        </div>
        <footer>
          <button type="button" className="vz-library-button" data-tone="neutral" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button>
          <button type="submit" className="vz-library-button" disabled={saving}>{saving ? 'Salvando…' : 'Salvar documento'}</button>
        </footer>
      </form>
    </LibraryEditor>}
  </section>;
}
