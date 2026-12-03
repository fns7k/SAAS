import { useEffect, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowLeftRight, Bot, CalendarDays, CircleCheck, Clock3, Headset, Inbox, Layers3, MessageSquare, RotateCcw, TimerReset } from 'lucide-react';
import { api } from '../../api/client';
import type { ReportMetrics } from '../../types';

const card = 'rounded-2xl border border-border bg-card';
const control = 'min-h-10 rounded-[10px] border border-border bg-card px-3 text-sm text-foreground';
const channelLabels: Record<string, string> = { WIDGET: 'Widget do site', WHATSAPP: 'WhatsApp', EMAIL: 'E-mail', API: 'API' };
const reasonLabels: Record<string, string> = {
  USER_REQUESTED: 'Pedido do cliente', LOW_CONFIDENCE: 'Baixa confiança', OUT_OF_SCOPE: 'Fora do escopo',
  COMPLEX_CASE: 'Caso complexo', OFF_HOURS: 'Fora do expediente', AI_UNAVAILABLE: 'IA indisponível',
  AI_CREDITS_EXHAUSTED: 'Créditos de IA esgotados',
};

function Breakdown({ title, data, labels, icon: Icon }: {
  title: string; data: Record<string, number>; labels?: Record<string, string>; icon: typeof Layers3;
}) {
  const entries = Object.entries(data).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  return <article className={card + ' p-5'}>
    <h3 className="flex items-center gap-2.5 text-sm font-bold text-foreground"><Icon size={17} className="text-emerald" />{title}</h3>
    {entries.length === 0 ? <div className="mt-4 rounded-xl border border-dashed border-border bg-muted p-4 text-sm text-muted-foreground">Sem ocorrências no período.</div> :
      <ul className="mt-4 space-y-3.5">{entries.map(([key, count]) => {
        const label = labels?.[key] ?? key.toLowerCase().replaceAll('_', ' ');
        return <li key={key} className="text-sm">
          <div className="mb-1.5 flex items-start justify-between gap-4"><span className="first-letter:uppercase text-muted-foreground">{label}</span><strong className="tabular-nums text-foreground">{format(count)}</strong></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${count / total * 100}%` }} /></div>
        </li>;
      })}</ul>}
  </article>;
}

function format(value: number | null, unit = '') {
  return value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + unit;
}

function summary(m: ReportMetrics): [string, string][] {
  return [
    ['Conversas', format(m.totalConversations)], ['Em aberto', format(m.openConversations)],
    ['IA ativa', format(m.botActive)], ['Fila humana', format(m.waitingForHuman)], ['Em atendimento humano', format(m.humanActive)],
    ['Resolvidas pela IA', format(m.resolvedByAI)], ['Resolvidas pela equipe', format(m.resolvedByHuman)],
    ['Resolução pela IA entre os casos resolvidos', format(m.resolutionRate, '%')],
    ['Transferência para a equipe', format(m.transferRate, '%')],
    ['Primeira resposta', format(m.avgFirstResponseTimeSeconds, ' s')],
    ['Tempo até resolução', format(m.avgResolutionTimeMinutes, ' min')],
    ['Confiança média da IA', format(m.averageConfidence == null ? null : m.averageConfidence * 100, '%')],
    ['CSAT médio', format(m.averageCsat, ' / 5')], ['Avaliações', format(m.totalFeedbackCount)],
  ];
}

export function DashboardView() {
  const [metrics, setMetrics] = useState<ReportMetrics>();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const invalidPeriod = Boolean(from && to && from > to);
  useEffect(() => {
    let live = true;
    setError('');
    setMetrics(undefined);
    if (invalidPeriod) return;
    api.getReportsOverview(from || undefined, to || undefined).then(result => { if (live) setMetrics(result); })
      .catch(err => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [from, to, invalidPeriod, attempt]);

  function exportMetrics(data: ReportMetrics) {
    const content = [['Indicador','Valor'],...summary(data),...Object.entries(data.channels),...Object.entries(data.intents),...Object.entries(data.handoffReasons)]
      .map(row => row.map(value => {
        const cell = String(value);
        const safe = /^[=+\-@\t\r\n]/.test(cell) ? "'" + cell : cell;
        return '"' + safe.replace(/"/g, '""') + '"';
      }).join(';')).join('\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF',content], { type: 'text/csv;charset=utf-8' }));
    const download = document.createElement('a');
    download.href = url; download.download = 'vitazza-atendimento.csv'; download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="space-y-5">
    <div className={card + ' flex flex-wrap items-end gap-3 p-4 sm:p-5'}>
      <div className="mr-auto flex items-center gap-3 self-center basis-full sm:basis-auto">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-soft text-emerald"><CalendarDays size={18} /></span>
        <div><h2 className="text-sm font-bold text-foreground">Período de análise</h2><p className="mt-0.5 text-xs text-muted-foreground">{from || to ? 'Intervalo personalizado' : 'Todo o histórico de atendimento'}</p></div>
      </div>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold text-muted-foreground sm:flex-none">Início<input aria-label="Início do período" type="date" className={control + ' min-w-0'} value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold text-muted-foreground sm:flex-none">Fim<input aria-label="Fim do período" type="date" className={control + ' min-w-0'} value={to} onChange={event => setTo(event.target.value)} /></label>
      {(from || to) && <button type="button" onClick={() => { setFrom(''); setTo(''); }} className={control + ' inline-flex items-center gap-2 hover:bg-muted'}><RotateCcw size={15} />Limpar</button>}
      <button type="button" disabled={!metrics} className="inline-flex min-h-10 items-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/85 disabled:opacity-45" onClick={() => metrics && exportMetrics(metrics)}><ArrowDownToLine size={16} />Exportar CSV</button>
    </div>
    {invalidPeriod && <p role="alert" className="rounded-xl border border-status-warning-foreground/25 bg-status-warning px-4 py-3 text-sm text-status-warning-foreground">Escolha uma data final igual ou posterior à inicial.</p>}
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-danger-foreground/25 bg-status-danger px-4 py-3 text-sm text-status-danger-foreground"><span>{error}</span><button type="button" className="font-semibold underline" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></div>}
    {!error && !invalidPeriod && !metrics && <div role="status" aria-busy="true">
      <p className="sr-only">Carregando métricas…</p>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className={card + ' h-32 p-4 motion-safe:animate-pulse'}>
          <div className="flex items-center gap-2"><div className="size-9 shrink-0 rounded-[10px] bg-emerald-soft" /><div className="h-2 w-24 rounded-full bg-muted" /></div>
          <div className="mt-4 h-7 w-12 rounded-lg bg-muted" />
        </div>)}
      </div>
    </div>}
    {metrics && <>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {([
          ['Conversas', metrics.totalConversations, MessageSquare, 'bg-emerald-soft text-emerald'],
          ['Em aberto', metrics.openConversations, Activity, 'bg-status-info text-status-info-foreground'],
          ['Fila humana', metrics.waitingForHuman, Inbox, 'bg-status-warning text-status-warning-foreground'],
          ['Resolvidas', metrics.resolvedByAI + metrics.resolvedByHuman, CircleCheck, 'bg-status-note text-status-note-foreground'],
        ] as const).map(([label, value, Icon, colors]) => <div key={label} className={card + ' p-4 sm:p-5'}>
          <dt className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground sm:text-sm"><span className={'grid size-9 shrink-0 place-items-center rounded-[10px] ' + colors}><Icon size={17} /></span>{label}</dt>
          <dd className="mt-3 font-display text-[clamp(1.75rem,3vw,2.4rem)] leading-none font-bold tracking-[-.05em] tabular-nums text-foreground">{format(value)}</dd>
        </div>)}
      </dl>
      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
        <article className="relative overflow-hidden rounded-2xl bg-[#17392d] p-5 text-white sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -top-28 -right-14 size-72 rounded-full border border-white/10 ring-[22px] ring-white/5" />
          <h2 className="relative flex items-center gap-2 text-base font-bold"><Headset size={18} className="text-[#a7ddbc]" /> Operação em andamento</h2>
          <dl className="relative mt-5 grid gap-3 min-[360px]:grid-cols-3 xl:gap-2">
            {([
              ['Com a IA', metrics.botActive, Bot], ['Na fila', metrics.waitingForHuman, Inbox], ['Com a equipe', metrics.humanActive, Headset],
            ] as const).map(([label, value, Icon]) => <div key={label} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl border border-white/15 bg-card/8 px-3 py-2.5 min-[360px]:block">
              <dt className="flex items-center gap-1.5 text-xs text-[#cde5d5]"><Icon size={14} className="hidden shrink-0 min-[420px]:block" />{label}</dt>
              <dd className="font-display text-2xl font-bold tabular-nums">{format(value)}</dd>
            </div>)}
          </dl>
        </article>
        <article className={card + ' p-5 sm:p-6'}>
          <h2 className="flex items-center gap-2.5 text-base font-bold text-foreground"><TimerReset size={18} className="text-emerald" />Desempenho e qualidade</h2>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-3">
            {([
              ['Primeira resposta', format(metrics.avgFirstResponseTimeSeconds, ' s')],
              ['Tempo até resolução', format(metrics.avgResolutionTimeMinutes, ' min')],
              ['Resolução pela IA', format(metrics.resolutionRate, '%')],
              ['Transferência à equipe', format(metrics.transferRate, '%')],
              ['Confiança média da IA', format(metrics.averageConfidence == null ? null : metrics.averageConfidence * 100, '%')],
              ['Satisfação média', format(metrics.averageCsat, ' / 5')],
            ] as const).map(([label, value]) => <div className="border-b border-border pb-2" key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">{value}</dd></div>)}
          </dl>
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"><span>{format(metrics.resolvedByAI)} resolvidas pela IA</span><span>{format(metrics.resolvedByHuman)} resolvidas pela equipe</span><span>{format(metrics.totalFeedbackCount)} avaliações</span></p>
        </article>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Breakdown title="Canais" data={metrics.channels} labels={channelLabels} icon={Layers3} />
        <Breakdown title="Intenções" data={metrics.intents} icon={Clock3} />
        <Breakdown title="Motivos de transferência" data={metrics.handoffReasons} labels={reasonLabels} icon={ArrowLeftRight} />
      </div>
    </>}
  </section>;
}
