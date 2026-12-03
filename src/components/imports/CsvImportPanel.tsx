import { useMemo, useState } from 'react';
import { parseCsv, normalizeCsvHeader } from '../../utils/csv';

export type ImportStatus = 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR';
export type ImportPreviewRow = { status: ImportStatus; message?: string };
export type ImportResult = { created: number; updated: number; skipped: number };
export type ImportField = { key: string; label: string; required?: boolean; aliases?: string[] };

const button = 'min-h-10 rounded-[10px] border border-border px-4 text-sm font-semibold text-emerald disabled:opacity-50';
const primary = 'min-h-10 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50';
const maxFileSize = 2 * 1024 * 1024;

export function CsvImportPanel({ title, fields, onPreview, onImport }: {
  title: string;
  fields: ImportField[];
  onPreview: (records: Record<string, string>[]) => Promise<ImportPreviewRow[]>;
  onImport: (records: Record<string, string>[]) => Promise<ImportResult>;
}) {
  const [headers, setHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const records = useMemo(() => csvRows.map(row => Object.fromEntries(fields.map(field => {
    const column = mapping[field.key];
    return [field.key, column === undefined ? '' : row[Number(column)] ?? ''];
  }))), [csvRows, fields, mapping]);
  const canPreview = csvRows.length > 0 && fields.filter(field => field.required).every(field => mapping[field.key] !== undefined);
  const readyCount = previewRows.filter(row => row.status === 'CREATE' || row.status === 'UPDATE').length;
  const skippedCount = previewRows.length - readyCount;

  async function loadFile(file?: File) {
    setError('');
    setNotice('');
    setPreviewRows([]);
    if (!file) {
      setHeaders([]);
      setCsvRows([]);
      return;
    }
    if (file.size > maxFileSize) {
      setHeaders([]);
      setCsvRows([]);
      setError('O arquivo deve ter no máximo 2 MB.');
      return;
    }
    try {
      const parsed = parseCsv(await file.text());
      const nextMapping = Object.fromEntries(fields.map(field => {
        const aliases = [field.key, field.label, ...(field.aliases ?? [])].map(normalizeCsvHeader);
        const index = parsed.headers.findIndex(header => aliases.includes(normalizeCsvHeader(header)));
        return [field.key, index < 0 ? '' : String(index)];
      }));
      setHeaders(parsed.headers);
      setCsvRows(parsed.rows);
      setMapping(nextMapping);
    } catch (failure) {
      setHeaders([]);
      setCsvRows([]);
      setError(failure instanceof Error ? failure.message : 'Não foi possível ler o CSV.');
    }
  }

  function downloadTemplate() {
    const csv = '\uFEFF' + fields.map(field => `"${field.key}"`).join(',') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'modelo-importacao.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function review() {
    if (!canPreview || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await onPreview(records);
      if (result.length !== records.length) throw new Error('A prévia retornou uma quantidade inesperada de registros.');
      setPreviewRows(result);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível validar o arquivo.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    const selected = records.filter((_, index) => ['CREATE', 'UPDATE'].includes(previewRows[index]?.status));
    if (!selected.length || busy || !window.confirm(`Confirmar a importação de ${selected.length} registros? ${skippedCount} linha(s) serão ignoradas.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await onImport(selected);
      setNotice(`Importação concluída: ${result.created} novos, ${result.updated} atualizados e ${result.skipped} ignorados.`);
      setHeaders([]);
      setCsvRows([]);
      setPreviewRows([]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível importar os registros.');
    } finally {
      setBusy(false);
    }
  }

  const statusLabel: Record<ImportStatus, string> = {
    CREATE: 'Novo', UPDATE: 'Atualizar existente', SKIP: 'Duplicado no arquivo', ERROR: 'Inválido',
  };

  return <section className="space-y-3 rounded-2xl border border-border bg-card p-5" aria-busy={busy}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-bold text-foreground">{title}</h2>
        <p className="mt-1 text-xs text-muted-foreground">CSV de até 2 MB e 500 linhas. Confira o mapeamento e a prévia antes de confirmar.</p></div>
      <button type="button" className={button} onClick={downloadTemplate}>Baixar modelo CSV</button>
    </div>
    <label className="block text-sm font-medium text-foreground">Arquivo CSV
      <input type="file" accept=".csv,text/csv" className="mt-1.5 block w-full text-sm" disabled={busy}
        onChange={event => void loadFile(event.currentTarget.files?.[0])} />
    </label>
    {headers.length > 0 && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(field => <label key={field.key} className="text-xs font-semibold text-muted-foreground">
          {field.label}{field.required ? ' *' : ''}
          <select className="mt-1 block min-h-10 w-full rounded-lg border border-border bg-card px-2 text-sm"
            value={mapping[field.key] ?? ''} disabled={busy} onChange={event => {
              setMapping(current => ({ ...current, [field.key]: event.target.value }));
              setPreviewRows([]);
            }}>
            <option value="">Não importar</option>
            {headers.map((header, index) => <option key={`${header}-${index}`} value={index}>{header}</option>)}
          </select>
        </label>)}
      </div>
      <p className="text-xs text-muted-foreground">{csvRows.length} linhas encontradas.</p>
      <button type="button" className={primary} disabled={!canPreview || busy} onClick={() => void review()}>
        {busy && !previewRows.length ? 'Validando…' : 'Validar e gerar prévia'}
      </button>
    </>}
    {previewRows.length > 0 && <>
      <p className="text-sm text-foreground" role="status">
        {readyCount} registros prontos para importar; {skippedCount} serão ignorados por duplicidade ou erro.
      </p>
      <div className="max-h-80 overflow-auto rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-muted"><tr>
            <th className="px-3 py-2">Linha</th><th className="px-3 py-2">Status</th>
            {fields.map(field => <th key={field.key} className="px-3 py-2">{field.label}</th>)}
            <th className="px-3 py-2">Detalhe</th>
          </tr></thead>
          <tbody className="divide-y divide-[#edf1eb]">{previewRows.map((row, index) => <tr key={index}>
            <td className="px-3 py-2">{index + 2}</td>
            <td className="whitespace-nowrap px-3 py-2">{statusLabel[row.status]}</td>
            {fields.map(field => <td key={field.key} className="max-w-48 truncate px-3 py-2">{records[index][field.key] || '—'}</td>)}
            <td className="px-3 py-2">{row.message || '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <button type="button" className={primary} disabled={!readyCount || busy} onClick={() => void confirmImport()}>
        {busy ? 'Importando…' : `Confirmar importação (${readyCount})`}
      </button>
    </>}
    {error && <p role="alert" className="text-sm text-status-danger-foreground">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald">{notice}</p>}
  </section>;
}
