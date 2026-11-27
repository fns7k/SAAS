import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, CircleAlert, CircleCheck, CreditCard, Mail, Pencil, ReceiptText, WalletCards } from 'lucide-react';
import { api } from '../../api/client';
import type { BillingSnapshot } from '../../types';

const card = 'min-w-0 rounded-2xl border border-[#e0e7e0] bg-white';
const input = 'mt-1.5 min-h-11 w-full rounded-[10px] border border-[#dce5dd] bg-white px-3 py-2 text-sm text-[#152720] disabled:bg-[#f8f9f6] disabled:text-[#5d7065]';
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] bg-[#176548] px-4 text-sm font-semibold text-white hover:bg-[#12543b] disabled:opacity-50';
const secondary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] border border-[#e0e7e0] bg-white px-3 text-sm font-semibold text-[#176548] hover:bg-[#f2f6f1] disabled:opacity-50';
const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const states: Record<string, [string, string]> = {
  ACTIVE: ['Ativo', 'bg-[#e7f3eb] text-[#176548]'],
  PAUSED: ['Pausado', 'bg-amber-50 text-amber-800'],
  CANCELLED: ['Cancelado', 'bg-slate-100 text-slate-700'],
  OPEN: ['Em aberto', 'bg-amber-50 text-amber-800'],
  PAID: ['Pago', 'bg-[#e7f3eb] text-[#176548]'],
  OVERDUE: ['Vencido', 'bg-red-50 text-red-800'],
};
const channels: Record<string, string> = { EMAIL: 'E-mail', WHATSAPP: 'WhatsApp', SYSTEM: 'Sistema' };

function statusLabel(status: string) {
  const [label, colors] = states[status] ?? [status, 'bg-slate-100 text-slate-700'];
  return <span className={'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ' + colors}>{label}</span>;
}

function formatDate(date: unknown) {
  if (typeof date !== 'string') return '—';
  const timestamp = new Date(date);
  return Number.isNaN(timestamp.valueOf()) ? '—' : dateFormat.format(timestamp);
}

export function FinanceView({ canEdit = true }: { canEdit?: boolean }) {
  const [data, setData] = useState<BillingSnapshot>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [showCommForm, setShowCommForm] = useState(false);

  useEffect(() => {
    let live = true;
    setError('');
    api.getBilling().then(result => { if (live) setData(result); })
      .catch(err => { if (live) setError(err instanceof Error ? err.message : String(err)); });
    return () => { live = false; };
  }, [attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.updateBilling({
        planName: value('planName'), status: value('status'), legalName: value('legalName'),
        taxId: value('taxId'), billingEmail: value('billingEmail') || undefined,
        creditBalance: Number(form.get('creditBalance')), creditLimit: Number(form.get('creditLimit')),
      });
      setNotice('Conta financeira salva.');
      setEditing(false);
      setData(await api.getBilling());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    if (error) return <div className={card + ' flex flex-wrap items-center gap-3 p-5 text-sm'}>
      <p role="alert" className="flex grow items-center gap-2 text-red-800"><CircleAlert size={18} />{error}</p>
      <button className={secondary} type="button" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>
    </div>;
    return <div className="grid gap-4 md:grid-cols-3" aria-busy="true" role="status">
      <span className="sr-only">Carregando painel financeiro…</span>
      {[0, 1, 2].map(key => <div key={key} aria-hidden="true" className={card + ' h-36 space-y-3 p-5 motion-safe:animate-pulse'}>
        <div className="h-3 w-32 max-w-full rounded-full bg-[#e7f3eb]" />
        <div className="h-7 w-24 max-w-full rounded-lg bg-[#edf1eb]" />
        <div className="h-2 w-20 rounded-full bg-[#edf1eb]" />
      </div>)}
    </div>;
  }

  const { account, invoices, communications } = data;
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: account.currency || 'BRL' });
  const outstanding = invoices.filter(invoice => invoice.status === 'OPEN' || invoice.status === 'OVERDUE');
  const totalOutstanding = outstanding.reduce((total, invoice) => total + Number(invoice.amount), 0);

  async function createInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try { await api.saveInvoice({ reference: String(form.get('reference')), amount: Number(form.get('amount')), dueDate: String(form.get('dueDate')), status: String(form.get('status')), invoiceUrl: String(form.get('invoiceUrl') || '') }); setNotice('Fatura registrada.'); setShowInvoiceForm(false); setData(await api.getBilling()); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  async function createCommunication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError('');
    try { await api.saveBillingCommunication({ subject: String(form.get('subject')), content: String(form.get('content')), channel: String(form.get('channel')) as 'EMAIL'|'WHATSAPP'|'SYSTEM' }); setNotice('Comunicado registrado.'); setShowCommForm(false); setData(await api.getBilling()); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }

  return <section className="space-y-5">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr]">
      <article className="relative overflow-hidden rounded-2xl bg-[#17392d] p-5 text-white sm:col-span-2 xl:col-span-1">
        <div className="pointer-events-none absolute -top-20 -right-12 size-56 rounded-full border border-white/10 ring-[22px] ring-white/5" aria-hidden="true" />
        <div className="relative flex items-center gap-2.5 text-sm font-semibold text-[#d1e8d8]"><CreditCard size={18} />Saldo de créditos</div>
        <p className="relative mt-3 font-display text-[clamp(1.55rem,3vw,2.3rem)] leading-none font-bold tracking-[-.045em] tabular-nums">{money.format(Number(account.creditBalance))}</p>
        <p className="relative mt-3 text-xs text-[#d1e8d8]">Limite de créditos de {money.format(Number(account.creditLimit))}</p>
      </article>
      <article className={card + ' p-5'}>
        <p className="flex items-center gap-2.5 text-sm font-semibold text-[#5d7065]"><WalletCards size={18} className="text-[#176548]" />Plano contratado</p>
        <p className="mt-2 break-words font-display text-[clamp(1.35rem,2.5vw,1.8rem)] font-bold tracking-[-.03em] text-[#152720]">{account.planName}</p>
        <div className="mt-2">{statusLabel(account.status)}</div>
      </article>
      <article className={card + ' p-5'}>
        <p className="flex items-center gap-2.5 text-sm font-semibold text-[#5d7065]"><ReceiptText size={18} className="text-[#176548]" />Cobranças pendentes</p>
        <p className="mt-2 font-display text-[clamp(1.35rem,2.5vw,1.8rem)] font-bold tracking-[-.03em] tabular-nums text-[#152720]">{money.format(totalOutstanding)}</p>
        <p className="mt-2 text-xs text-[#5d7065]">{outstanding.length} {outstanding.length === 1 ? 'fatura pendente' : 'faturas pendentes'}</p>
      </article>
    </div>
    {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><CircleAlert size={18} />{error}</p>}
    {notice && <p role="status" className="flex items-center gap-2 rounded-xl border border-[#d5e9dc] bg-[#e7f3eb] px-4 py-3 text-sm font-medium text-[#176548]"><CircleCheck size={18} />{notice}</p>}
    <div className="grid items-start gap-4 xl:grid-cols-[1.5fr_1fr]">
      <article className={card + ' overflow-hidden'}>
        <header className="flex items-start gap-3 border-b border-[#e0e7e0] p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e7f3eb] text-[#176548]"><ReceiptText size={20} /></span>
          <div><h2 className="font-bold text-[#152720]">Faturas e cobranças</h2><p className="mt-0.5 text-xs text-[#5d7065]">Histórico de vencimentos e pagamentos</p></div>
          {canEdit && <button className={secondary} type="button" onClick={() => setShowInvoiceForm(v => !v)}>+ Nova fatura</button>}
        </header>
        {showInvoiceForm && canEdit && <form onSubmit={createInvoice} className="grid gap-3 border-b border-[#e0e7e0] bg-[#f8f9f6] p-5 sm:grid-cols-2"><label className="text-xs font-semibold text-[#5d7065]">Referência<input className={input} name="reference" required /></label><label className="text-xs font-semibold text-[#5d7065]">Valor<input className={input} name="amount" type="number" min="0" step="0.01" required /></label><label className="text-xs font-semibold text-[#5d7065]">Vencimento<input className={input} name="dueDate" type="date" required /></label><label className="text-xs font-semibold text-[#5d7065]">Status<select className={input} name="status" defaultValue="OPEN"><option>OPEN</option><option>PAID</option><option>OVERDUE</option><option>CANCELLED</option></select></label><label className="text-xs font-semibold text-[#5d7065] sm:col-span-2">URL<input className={input} name="invoiceUrl" type="url" /></label><button className={primary + ' sm:col-span-2'} disabled={busy}>Registrar fatura</button></form>}
        {invoices.length === 0 ? <div className="m-4 rounded-xl border border-dashed border-[#e0e7e0] bg-[#f8f9f6] py-10 text-center">
          <ReceiptText size={24} className="mx-auto mb-2 text-[#608774]" /><p className="text-sm font-medium text-[#5d7065]">Nenhuma fatura registrada.</p>
        </div> : <ul className="divide-y divide-[#edf1eb]">
          {invoices.map(invoice => <li className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5" key={invoice.id}>
            <div className="min-w-0"><p className="break-words text-sm font-semibold text-[#152720]">{invoice.reference}</p><p className="mt-1 text-xs text-[#5d7065]">Vence em {formatDate(invoice.dueDate)}</p></div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm font-semibold tabular-nums text-[#152720]">{money.format(Number(invoice.amount))}</span>
              {statusLabel(invoice.status)}
              {invoice.invoiceUrl && <a className="grid size-9 place-items-center rounded-lg text-[#176548] hover:bg-[#e7f3eb]" href={invoice.invoiceUrl} target="_blank" rel="noreferrer" aria-label={`Abrir fatura ${invoice.reference} em outra aba`}><ArrowUpRight size={17} /></a>}
            </div>
          </li>)}
        </ul>}
      </article>
      <article className={card + ' overflow-hidden'}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e0e7e0] p-5">
          <div><h2 className="font-bold text-[#152720]">Dados da conta</h2><p className="mt-0.5 text-xs text-[#5d7065]">Cadastro para faturamento</p></div>
          {canEdit && !editing && <button className={secondary} type="button" onClick={() => { setNotice(''); setEditing(true); }}><Pencil size={15} />Editar</button>}
        </header>
        {editing && canEdit ? <form onSubmit={save} className="p-5" aria-busy={busy}><fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
          {([
            ['planName', 'Plano', account.planName, 100], ['legalName', 'Razão social', account.legalName ?? '', 255],
            ['taxId', 'CNPJ', account.taxId ?? '', 40], ['billingEmail', 'E-mail financeiro', account.billingEmail ?? '', 254],
          ] as const).map(([name, label, value, limit]) => <label key={name} className="min-w-0 text-xs font-semibold text-[#5d7065]">
            {label}<input type={name === 'billingEmail' ? 'email' : 'text'} className={input} name={name} defaultValue={value} maxLength={limit} required={name === 'planName'} />
          </label>)}
          <label className="text-xs font-semibold text-[#5d7065] sm:col-span-2">Status<select name="status" className={input} defaultValue={account.status}><option value="ACTIVE">Ativo</option><option value="PAUSED">Pausado</option><option value="CANCELLED">Cancelado</option></select></label>
          <label className="text-xs font-semibold text-[#5d7065]">Saldo de créditos<input className={input} type="number" min="0" step="0.01" name="creditBalance" defaultValue={account.creditBalance} required /></label>
          <label className="text-xs font-semibold text-[#5d7065]">Limite de créditos<input className={input} type="number" min="0" step="0.01" name="creditLimit" defaultValue={account.creditLimit} required /></label>
          <div className="flex flex-wrap items-center gap-2 pt-2 sm:col-span-2"><button className={primary} disabled={busy}>{busy ? 'Salvando…' : 'Salvar conta'}</button><button type="button" className={secondary} disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancelar</button></div>
        </fieldset></form> : <dl className="space-y-3 p-5 text-sm">
          {([
            ['Razão social', account.legalName], ['CNPJ', account.taxId], ['E-mail financeiro', account.billingEmail],
          ] as const).map(([label, value]) => <div className="border-b border-[#edf1eb] pb-2.5 last:border-0 last:pb-0" key={label}><dt className="text-xs text-[#5d7065]">{label}</dt><dd className="mt-1 break-words font-semibold text-[#152720]">{value || 'Não informado'}</dd></div>)}
        </dl>}
      </article>
    </div>
    <article className={card + ' p-5'}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2.5 font-bold text-[#152720]"><Mail size={18} className="text-[#176548]" />Comunicados financeiros</h2>{canEdit && <button className={secondary} type="button" onClick={() => setShowCommForm(v => !v)}>+ Novo comunicado</button>}</div>
      {showCommForm && canEdit && <form onSubmit={createCommunication} className="mt-4 grid gap-3 rounded-xl bg-[#f8f9f6] p-4"><label className="text-xs font-semibold text-[#5d7065]">Assunto<input className={input} name="subject" required /></label><label className="text-xs font-semibold text-[#5d7065]">Canal<select className={input} name="channel"><option>EMAIL</option><option>WHATSAPP</option><option>SYSTEM</option></select></label><label className="text-xs font-semibold text-[#5d7065]">Mensagem<textarea className={input} name="content" rows={4} required /></label><button className={primary} disabled={busy}>Registrar comunicado</button></form>}
      {communications.length ? <ul className="mt-4 divide-y divide-[#e0e7e0]">{communications.map(item => <li className="py-3 first:pt-0 last:pb-0" key={String(item.id)}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-words text-sm font-bold text-[#152720]">{String(item.subject)}</h3><span className="text-xs text-[#5d7065]">{channels[String(item.channel)] ?? String(item.channel)} · {formatDate(item.sentAt ?? item.createdAt)}</span></div>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#5d7065]">{String(item.content)}</p>
      </li>)}</ul> : <p className="mt-3 text-sm text-[#5d7065]">Nenhum comunicado registrado.</p>}
    </article>
  </section>;
}
