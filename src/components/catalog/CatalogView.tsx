import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Package, SearchX } from 'lucide-react';
import { api } from '../../api/client';
import type { Product } from '../../types';
import { CsvImportPanel } from '../imports/CsvImportPanel';
import { errorText, LibraryActions, LibraryDescription, LibraryEditor, LibraryEmpty, LibrarySource, LibraryToolbar, normalizeSearch } from './LibraryControls';
import { ProductPhoto } from './ProductPhoto';

const validationLabels: Record<Product['validationStatus'], string> = {
  VERIFIED_OFFICIAL: 'Verificado',
  PENDING_VALIDATION: 'Aguardando validação',
  CUSTOM: 'Aprovado pela equipe',
};

const fields = [
  { key: 'sku', label: 'Código SKU', max: 100, required: true },
  { key: 'category', label: 'Categoria', max: 100, required: true },
  { key: 'name', label: 'Nome do produto', max: 255, required: true, full: true },
  { key: 'material', label: 'Material', max: 100, required: true },
  { key: 'capacity', label: 'Capacidade', max: 50 },
  { key: 'dimensions', label: 'Dimensões', max: 100 },
  { key: 'packagingUnit', label: 'Embalagem para lojistas', max: 100 },
  { key: 'availability', label: 'Disponibilidade', max: 255 },
  { key: 'officialSourceUrl', label: 'URL da fonte', max: 500, type: 'url' },
] as const;

const importFields = [
  { key: 'sku', label: 'SKU', required: true, aliases: ['código sku', 'codigo', 'código', 'referência', 'referencia', 'code'] },
  { key: 'name', label: 'Nome do produto', required: true, aliases: ['produto', 'nome', 'product name'] },
  { key: 'category', label: 'Categoria', required: true, aliases: ['grupo', 'linha', 'category'] },
  { key: 'material', label: 'Material', required: true },
  { key: 'description', label: 'Descrição', required: true, aliases: ['descrição do produto', 'descricao', 'description'] },
  { key: 'capacity', label: 'Capacidade', aliases: ['volume', 'capacity'] },
  { key: 'dimensions', label: 'Dimensões', aliases: ['dimensoes', 'medidas', 'dimensions'] },
  { key: 'packagingUnit', label: 'Embalagem para lojistas', aliases: ['embalagem', 'unidade de embalagem', 'packaging unit'] },
  { key: 'availability', label: 'Disponibilidade', aliases: ['availability', 'estoque'] },
  { key: 'officialSourceUrl', label: 'URL da fonte', aliases: ['fonte', 'url', 'source url'] },
  { key: 'imageUrl', label: 'URL da foto', aliases: ['foto', 'imagem', 'image url'] },
  { key: 'sustainability', label: 'Sustentabilidade', aliases: ['sustentabilidade'] },
  { key: 'validationStatus', label: 'Status de validação', aliases: ['validação', 'validacao', 'validation status'] },
  { key: 'isActive', label: 'Ativo', aliases: ['ativo', 'is active'] },
];

export function CatalogView({ canEdit }: { canEdit: boolean }) {
  const [products, setProducts] = useState<Product[]>();
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState('');
  const [deleting, setDeleting] = useState<string>();
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api.getProducts().then(data => { if (active) setProducts(data); })
      .catch(err => { if (active) setLoadError(errorText(err)); });
    return () => { active = false; };
  }, [revision]);

  const categories = [...new Set(products?.map(product => product.category))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const phrase = normalizeSearch(search);
  const filtered = products?.filter(product => (!category || product.category === category) &&
    [product.name, product.sku, product.description, product.capacity, product.dimensions, product.sustainability, product.material]
      .some(value => value && normalizeSearch(value).includes(phrase))) ?? [];

  function openEditor(product: Partial<Product> = {}) {
    setEditing(product);
    setEditorError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !editing) return;
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields.map(({ key }) => [key, String(form.get(key) ?? '').trim()]));
    setSaving(true);
    setEditorError('');
    try {
      const product = await api.saveProduct({
        ...values, id: editing.id, description: String(form.get('description') ?? ''),
        sustainability: String(form.get('sustainability') ?? ''), imageUrl: String(form.get('imageUrl') ?? '').trim() || null,
        validationStatus: form.get('validationStatus') as Product['validationStatus'], isActive: form.has('isActive'),
      });
      setProducts(current => [...(current ?? []).filter(item => item.id !== product.id), product].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setCategory('');
      setSearch('');
      setEditing(null);
    } catch (err) { setEditorError(errorText(err)); }
    finally { setSaving(false); }
  }

  async function remove(product: Product) {
    if (deleting || !window.confirm(`Excluir o produto ${product.name}?`)) return;
    setDeleting(product.id);
    setError('');
    try {
      await api.deleteProduct(product.id);
      setProducts(current => current?.filter(item => item.id !== product.id));
      setCategory('');
    } catch (err) { setError(errorText(err)); }
    finally { setDeleting(undefined); }
  }

  return <section className="vz-library" aria-label="Produtos cadastrados" aria-busy={!products && !loadError}>
    <LibraryToolbar search={search} setSearch={setSearch} category={category} setCategory={setCategory} categories={categories}
      placeholder="Nome, material ou SKU" onAdd={canEdit && products && !deleting ? () => openEditor() : undefined} addLabel="Cadastrar produto" />
    {canEdit && <div className="mb-4">
      <button type="button" className="vz-library-button" data-tone="neutral" aria-expanded={importOpen}
        onClick={() => setImportOpen(value => !value)}>{importOpen ? 'Fechar importação' : 'Importar catálogo CSV'}</button>
      {importOpen && <div className="mt-3">
        <CsvImportPanel title="Importar catálogo de produtos" fields={importFields}
          onPreview={records => api.previewProductImport(records)}
          onImport={async records => {
            const result = await api.importProducts(records);
            setRevision(value => value + 1);
            return result;
          }} />
      </div>}
    </div>}
    {error && <p className="vz-library-error" role="alert">{error}</p>}
    {loadError && <p className="vz-library-error" role="alert">{loadError} <button type="button" onClick={() => { setLoadError(''); setRevision(value => value + 1); }}>Tentar novamente</button></p>}
    {!products && !loadError && <LibraryEmpty icon={LoaderCircle} title="Carregando o catálogo" detail="Consultando os produtos cadastrados." />}
    {products && filtered.length === 0 && <LibraryEmpty
      icon={products.length ? SearchX : Package}
      title={products.length ? 'Nenhum produto encontrado' : 'O catálogo está vazio'}
      detail={products.length ? 'Experimente outro termo ou categoria.' : 'Os produtos cadastrados aparecerão aqui.'}>
      {!!products.length && <button type="button" className="vz-library-button" data-tone="neutral" onClick={() => { setSearch(''); setCategory(''); }}>Limpar filtros</button>}
    </LibraryEmpty>}
    {filtered.length > 0 && <>
      <p className="vz-library-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'produto' : 'produtos'}</p>
      <div className="vz-library-grid">
        {filtered.map(product => {
          const details = [
            ['Material', product.material], ['Capacidade', product.capacity], ['Dimensões', product.dimensions],
            ['Embalagem', product.packagingUnit], ['Disponibilidade', product.availability],
          ].filter(([, value]) => value);
          return <article key={product.id} className="vz-library-card">
            <ProductPhoto product={product} />
            <div className="vz-library-card-meta"><code>{product.sku}</code>
              <span className="vz-library-pill" data-tone={!product.isActive || product.validationStatus === 'PENDING_VALIDATION' ? 'waiting' : 'success'}>
                {product.isActive ? validationLabels[product.validationStatus] : 'Inativo'}
              </span>
            </div>
            <div>
              <p className="vz-library-eyebrow">{product.category}</p>
              <h2>{product.name}</h2>
            </div>
            <LibraryDescription content={product.description} />
            {details.length > 0 && <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
            {product.sustainability && <details className="vz-library-card-desc"><summary>Sustentabilidade</summary>
              <p className="vz-library-card-summary">{product.sustainability}</p></details>}
            {(product.officialSourceUrl || canEdit) && <footer className="vz-library-card-bottom">
              {product.officialSourceUrl && <LibrarySource url={product.officialSourceUrl} />}
              {canEdit && <LibraryActions name={product.name} disabled={!!deleting} onEdit={() => openEditor(product)} onRemove={() => void remove(product)} />}
            </footer>}
          </article>;
        })}
      </div>
    </>}
    {editing && <LibraryEditor title={editing.id ? 'Editar produto' : 'Cadastrar produto'} busy={saving} onClose={() => setEditing(null)}>
      <form onSubmit={save} aria-busy={saving}>
        <div className="vz-library-fields">
          {fields.map(field => <label key={field.key} className={`vz-library-label ${'full' in field ? 'vz-library-full' : ''}`}>{field.label}
            <input name={field.key} type={'type' in field ? field.type : 'text'} maxLength={field.max} required={'required' in field} defaultValue={editing[field.key]} />
          </label>)}
          <label className="vz-library-label vz-library-full">URL de foto personalizada
            <input name="imageUrl" type="url" maxLength={2048} defaultValue={editing.imageUrl ?? ''} />
            <small className="text-muted-foreground">Usada quando o acervo Vitazza não tem foto para este SKU.</small>
          </label>
          <label className="vz-library-label">Validação
            <select name="validationStatus" defaultValue={editing.validationStatus ?? 'PENDING_VALIDATION'}>
              {Object.entries(validationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="vz-library-check"><input type="checkbox" name="isActive" defaultChecked={editing.isActive ?? true} /> Produto ativo</label>
          <label className="vz-library-label vz-library-full">Descrição
            <textarea name="description" required maxLength={20000} rows={4} defaultValue={editing.description} />
          </label>
          <label className="vz-library-label vz-library-full">Sustentabilidade
            <textarea name="sustainability" maxLength={2000} rows={2} defaultValue={editing.sustainability} />
          </label>
          {editorError && <p className="vz-library-error vz-library-full" role="alert">{editorError}</p>}
        </div>
        <footer>
          <button type="button" className="vz-library-button" data-tone="neutral" disabled={saving} onClick={() => setEditing(null)}>Cancelar</button>
          <button type="submit" className="vz-library-button" disabled={saving}>{saving ? 'Salvando…' : 'Salvar produto'}</button>
        </footer>
      </form>
    </LibraryEditor>}
  </section>;
}
