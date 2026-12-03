import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Building2, CalendarDays, CircleAlert, CircleCheck, Clock3, Globe2, Layers3, MapPin, MessageSquareText, Save, Settings2 } from 'lucide-react';
import { api, type PlanAccess } from '../../api/client';
import { IdentitySettings, PermissionsSettings } from './IdentitySettings';
import type { CompanySettings, Department, Disposition, Holiday, Unit } from '../../types';

const card = 'min-w-0 rounded-2xl border border-border bg-card';
const input = 'mt-1.5 min-h-11 w-full rounded-[10px] border border-border bg-card px-3 py-2 text-sm font-medium text-foreground disabled:border-border disabled:bg-muted disabled:text-muted-foreground';
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/85 disabled:opacity-50';
const muted = 'text-sm text-muted-foreground';
const days = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const dateFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const suggestedDepartments = [
  'Administrativo', 'Atendimento ao Cliente', 'Comercial', 'Compras', 'Customer Success',
  'Diretoria', 'Engenharia', 'Expedição', 'Financeiro', 'Jurídico', 'Logística', 'Marketing',
  'Operações', 'Pós-venda', 'Produção', 'Qualidade', 'Recursos Humanos', 'SAC',
  'Estoque', 'Suporte Técnico', 'Tecnologia da Informação', 'Vendas',
];

type CompanyData = { company: CompanySettings; departments: Department[]; holidays: Holiday[]; dispositions: Disposition[]; units: Unit[] };

function CardHeading({ icon: Icon, title, description }: { icon: typeof Building2; title: string; description?: string }) {
  return <div className="flex items-center gap-3">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-soft text-emerald"><Icon size={19} aria-hidden="true" /></span>
    <div className="min-w-0"><h2 className="font-bold text-foreground">{title}</h2>{description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}</div>
  </div>;
}

function Fields({ children, disabled }: { children: ReactNode; disabled: boolean }) {
  return <fieldset disabled={disabled} className="mt-5 grid min-w-0 gap-x-4 gap-y-3.5 sm:grid-cols-2">{children}</fieldset>;
}

function OptionalField({ name, label, value, fullWidth = false, maxLength }: { name: string; label: string; value: unknown; fullWidth?: boolean; maxLength?: number }) {
  return <label className={'min-w-0 text-xs font-semibold text-muted-foreground' + (fullWidth ? ' sm:col-span-2' : '')}>
    {label}<input name={name} className={input} defaultValue={String(value ?? '')} maxLength={maxLength} />
  </label>;
}

function SwitchField({ name, label, checked }: { name: string; label: string; checked: boolean }) {
  return <label className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-muted px-3.5 py-3 text-sm font-medium text-foreground">
    {label}
    <span className="relative flex shrink-0">
      <input type="checkbox" name={name} defaultChecked={checked} className="peer sr-only" />
      <span aria-hidden="true" className="h-6 w-10 rounded-full bg-[#acbbb0] transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:opacity-60" />
      <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1 size-4 rounded-full bg-card shadow-sm transition-transform peer-checked:translate-x-4" />
    </span>
  </label>;
}

export function CompanyView({ canEdit = true, administrator = false, plan }: { canEdit?: boolean; administrator?:boolean; plan?:PlanAccess|null }) {
  const [data, setData] = useState<CompanyData>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setError('');
    Promise.all([api.getCompany(), api.getDepartments(), api.getHolidays(), api.getDispositions(), api.getUnits()])
      .then(([company, departments, holidays, dispositions, units]) => { if (live) setData({ company, departments, holidays, dispositions, units }); })
      .catch(err => { if (live) setError(err instanceof Error ? err.message : String(err)); });
    return () => { live = false; };
  }, [attempt]);

  async function save(event: FormEvent<HTMLFormElement>, company: CompanySettings) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '').trim();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const hours = days.map((_, day) => ({
        day,
        enabled: fields.has(`hours_${day}_enabled`),
        opensAt: value(`hours_${day}_opensAt`) || undefined,
        closesAt: value(`hours_${day}_closesAt`) || undefined,
      }));
      const messages = {
        ...company.messages,
        presentation: value('presentation'), start: value('start'), waiting: value('waiting'), end: value('end'),
        out_of_hours: value('outOfHours'), interval: value('interval'), paused: value('paused'), holiday: value('holiday'),
      };
      const saved = await api.updateCompany({
        legalName: value('legalName'), displayName: value('displayName'), taxId: value('taxId'), timezone: value('timezone'),
        address: { ...company.address, street: value('street'), city: value('city'), state: value('state'), postalCode: value('postalCode') },
        settings: {
          ...company.settings,
          autoCloseHours: Number(fields.get('autoCloseHours')),
          maxInvalidAttempts: Number(fields.get('maxInvalidAttempts')),
          maxActivePerOperator: Number(fields.get('maxActivePerOperator')),
          sequentialDistribution: fields.has('sequentialDistribution'),
          showOperatorName: fields.has('showOperatorName'),
          requireDisposition: fields.has('requireDisposition'),
        },
        messages, hours,
      });
      setData(current => current && { ...current, company: saved });
      setNotice('Configurações salvas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveHoliday(event: FormEvent<HTMLFormElement>, editing?: Holiday) {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setBusy(true); setError(''); setNotice('');
      try {
        await api.saveHoliday({ id:editing?.id, name:String(form.get('name') ?? '').trim(),
          date:String(form.get('date') ?? ''), recurring:form.has('recurring'), active:form.has('active') });
        setNotice('Feriado salvo.'); setAttempt(value => value + 1);
      } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
      finally { setBusy(false); }
    }

  async function removeHoliday(holiday: Holiday) {
      if (!window.confirm(`Excluir o feriado “${holiday.name}”?`)) return;
      setBusy(true); setError(''); setNotice('');
      try { await api.deleteHoliday(holiday.id); setNotice('Feriado excluído.'); setAttempt(value => value + 1); }
      catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
      finally { setBusy(false); }
    }

  async function saveDisposition(event: FormEvent<HTMLFormElement>, editing?: Disposition) {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setBusy(true); setError(''); setNotice('');
      try {
        await api.saveDisposition({ id:editing?.id, name:String(form.get('name') ?? '').trim(), active:form.has('active') });
        setNotice('Tabulação salva.'); setAttempt(value => value + 1);
      } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
      finally { setBusy(false); }
    }

  async function removeDisposition(disposition: Disposition) {
      if (!window.confirm(`Excluir a tabulação “${disposition.name}”?`)) return;
      setBusy(true); setError(''); setNotice('');
      try { await api.deleteDisposition(disposition.id); setNotice('Tabulação excluída.'); setAttempt(value => value + 1); }
      catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
      finally { setBusy(false); }
  }

  if (!data) {
    if (error) return <div className={card + ' flex flex-wrap items-center gap-3 p-5 text-sm'}>
      <p role="alert" className="flex grow items-center gap-2 text-status-danger-foreground"><CircleAlert size={18} />{error}</p>
      <button type="button" className={primary} onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>
    </div>;
    return <div className="space-y-4" role="status" aria-busy="true">
      <span className="sr-only">Carregando configurações da empresa…</span>
      <div className={card + ' flex h-28 items-center gap-3 px-6 motion-safe:animate-pulse'} aria-hidden="true">
        <div className="size-12 shrink-0 rounded-xl bg-emerald-soft" />
        <div className="space-y-2"><div className="h-5 w-28 rounded-md bg-muted" /><div className="h-3 w-24 rounded bg-muted" /></div>
      </div>
      <div className={card + ' grid h-64 content-start gap-4 p-6 motion-safe:animate-pulse sm:grid-cols-2'} aria-hidden="true">
        {[0, 1, 2, 3].map(key => <div key={key} className="space-y-2"><div className="h-2 w-20 rounded-full bg-emerald-soft" /><div className="h-10 rounded-[10px] bg-muted" /></div>)}
      </div>
    </div>;
  }

  const { company, departments, holidays, dispositions, units } = data;
  const location = [company.address.city, company.address.state].filter(Boolean).join(', ');
  const initials = company.displayName.trim().split(/\s+/).slice(0, 2).map(name => name[0]).join('');
  const displayHolidays = holidays.filter(holiday => holiday.active);
  return <section className="space-y-5">
    <header className="relative overflow-hidden rounded-2xl bg-[var(--brand-primary,#17392d)] px-5 py-6 text-white sm:px-6">
      <div className="pointer-events-none absolute -top-24 -right-14 size-60 rounded-full border border-white/10 ring-[24px] ring-white/5" aria-hidden="true" />
      <div className="relative flex flex-wrap items-center gap-3 sm:gap-4">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl border border-emerald/25 bg-card/10 font-display text-lg font-bold text-[#d1e8d8] sm:size-14">{initials || <Building2 size={24} />}</span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-xl font-bold tracking-tight sm:text-2xl">{company.displayName}</h2>
          <p className="mt-1 break-words text-sm text-[#cde5d5]">{company.legalName}</p>
        </div>
        <div className="basis-full space-y-1.5 text-xs text-[#cde5d5] sm:basis-auto">
          {location && <p className="flex items-center gap-2"><MapPin size={14} />{location}</p>}
          <p className="flex items-center gap-2"><Globe2 size={14} />{company.timezone}</p>
        </div>
      </div>
    </header>
    {administrator && <><IdentitySettings plan={plan} /><PermissionsSettings /></>}
    {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-status-danger-foreground/25 bg-status-danger px-4 py-3 text-sm text-status-danger-foreground"><CircleAlert size={18} />{error}</p>}
    {notice && <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald/25 bg-emerald-soft px-4 py-3 text-sm font-medium text-emerald"><CircleCheck size={18} />{notice}</p>}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.52fr)]">
      <form onSubmit={event => { if (canEdit && !busy) void save(event, company); else event.preventDefault(); }} className="space-y-4" aria-busy={busy}>
        <section className={card + ' p-5 sm:p-6'}>
          <CardHeading icon={Building2} title="Cadastro e endereço" />
          <Fields disabled={!canEdit || busy}>
            <label className="min-w-0 text-xs font-semibold text-muted-foreground">Razão social<input name="legalName" className={input} defaultValue={company.legalName} maxLength={255} required /></label>
            <label className="min-w-0 text-xs font-semibold text-muted-foreground">Nome exibido<input name="displayName" className={input} defaultValue={company.displayName} maxLength={255} required /></label>
            <OptionalField name="taxId" label="CNPJ" value={company.taxId} maxLength={40} />
            <label className="min-w-0 text-xs font-semibold text-muted-foreground">Fuso horário<input name="timezone" className={input} defaultValue={company.timezone} required /></label>
            <OptionalField name="street" label="Rua" value={company.address.street} fullWidth />
            <OptionalField name="city" label="Cidade" value={company.address.city} />
            <OptionalField name="state" label="UF" value={company.address.state} />
            <OptionalField name="postalCode" label="CEP" value={company.address.postalCode} />
          </Fields>
        </section>
        <section className={card + ' p-5 sm:p-6'}>
          <CardHeading icon={Settings2} title="Regras de atendimento" />
          <Fields disabled={!canEdit || busy}>
            {([
              ['autoCloseHours', 'Encerramento por inatividade (horas)', 0, 0],
              ['maxInvalidAttempts', 'Máximo de respostas inválidas', 1, 3],
              ['maxActivePerOperator', 'Atendimentos ativos por operador', 1, 5],
            ] as const).map(([key, label, min, fallback]) => <label className="min-w-0 text-xs font-semibold text-muted-foreground" key={key}>
              {label}<input name={key} type="number" min={min} defaultValue={Number(company.settings[key] ?? fallback)} required className={input} />
            </label>)}
            <div className="grid gap-2.5 sm:col-span-2 sm:grid-cols-2">
              <SwitchField name="sequentialDistribution" label="Distribuição sequencial" checked={Boolean(company.settings.sequentialDistribution)} />
              <SwitchField name="showOperatorName" label="Exibir nome do operador" checked={company.settings.showOperatorName !== false} />
              <SwitchField name="requireDisposition" label="Exigir tabulação ao encerrar" checked={Boolean(company.settings.requireDisposition)} />
            </div>
          </Fields>
        </section>
        <section className={card + ' p-5 sm:p-6'}>
          <CardHeading icon={Clock3} title="Expediente semanal" description="Configure os horários usados pelo fluxo de atendimento." />
          <fieldset disabled={!canEdit || busy} className="mt-4 divide-y divide-[#edf1eb]">
            {days.map((dayName, day) => {
              const hours = company.hours.find(item => item.day === day);
              return <div key={day} className="grid items-center gap-2 py-3 sm:grid-cols-[minmax(110px,1fr)_auto_1fr_1fr]">
                <span className="text-sm font-medium text-foreground">{dayName}</span>
                <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" name={`hours_${day}_enabled`} defaultChecked={Boolean(hours?.enabled)} />Aberto</label>
                <label className="text-xs text-muted-foreground">Abre<input type="time" name={`hours_${day}_opensAt`} className={input} defaultValue={hours?.opensAt?.slice(0, 5) ?? ''} /></label>
                <label className="text-xs text-muted-foreground">Fecha<input type="time" name={`hours_${day}_closesAt`} className={input} defaultValue={hours?.closesAt?.slice(0, 5) ?? ''} /></label>
              </div>;
            })}
          </fieldset>
        </section>
        <section className={card + ' p-5 sm:p-6'}>
          <CardHeading icon={MessageSquareText} title="Mensagens automáticas" />
          <Fields disabled={!canEdit || busy}>
            {([
              ['presentation', 'Boas-vindas do widget', company.messages.presentation],
              ['start', 'Início do atendimento', company.messages.start],
              ['waiting', 'Aguardando na fila', company.messages.waiting],
              ['end', 'Término do atendimento', company.messages.end],
              ['outOfHours', 'Fora do expediente', company.messages.out_of_hours],
              ['interval', 'Intervalo entre atendimentos', company.messages.interval],
              ['paused', 'Atendimento em pausa', company.messages.paused],
              ['holiday', 'Feriados', company.messages.holiday],
            ] as const).map(([key, label, message]) => <label className="min-w-0 text-xs font-semibold text-muted-foreground" key={key}>
              {label}<textarea rows={3} name={key} className={input + ' resize-y'} defaultValue={message ?? ''} maxLength={8000} required />
            </label>)}
          </Fields>
        </section>
        {canEdit && <div className="flex justify-end"><button className={primary} disabled={busy}><Save size={16} />{busy ? 'Salvando…' : 'Salvar configurações'}</button></div>}
      </form>

      <aside className="space-y-4">
        <section className={card + ' p-5'}>
          <CardHeading icon={Clock3} title="Expediente" />
          {company.hours.length === 0 ? <p className={'mt-4 ' + muted}>Nenhum horário cadastrado.</p> : <dl className="mt-3 divide-y divide-[#edf1eb]">
            {[...company.hours].sort((a, b) => (a.day + 6) % 7 - (b.day + 6) % 7).map(hour => <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm last:pb-0" key={hour.day}>
              <dt className="font-medium text-foreground">{days[hour.day]}</dt>
              <dd className={hour.enabled && hour.opensAt && hour.closesAt ? 'rounded-md bg-emerald-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald' : 'text-xs text-muted-foreground'}>
                {hour.enabled && hour.opensAt && hour.closesAt ? `${hour.opensAt.slice(0, 5)} – ${hour.closesAt.slice(0, 5)}` : 'Fechado'}
              </dd>
            </div>)}
          </dl>}
        </section>
        <section className={card + ' p-5'}>
          <CardHeading icon={Layers3} title="Setores e unidades" />
          <DepartmentManager departments={departments} canEdit={canEdit} internal={Boolean(plan?.internalDepartments)}
            maxDepartments={plan?.maxDepartments} onChange={() => setAttempt(value => value + 1)} />
          <h3 className="mt-4 border-t border-border pt-4 text-xs font-semibold text-muted-foreground">Unidades</h3>
          <UnitManager units={units} departments={departments} canEdit={canEdit} onChange={() => setAttempt(value => value + 1)} />
        </section>
        <section className={card + ' p-5'}>
          <CardHeading icon={CalendarDays} title="Feriados" />
          {displayHolidays.length ? <ul className="mt-3 divide-y divide-[#edf1eb]">{displayHolidays.map(item =>
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="text-foreground">{item.name} · {dateFormat.format(new Date(item.date))}{item.recurring ? ' · anual' : ''}</span>
              {canEdit && <span className="flex gap-2 text-xs"><button type="button" className="text-emerald underline" onClick={event => {
                const form = event.currentTarget.closest('section')?.querySelector<HTMLFormElement>('[data-holiday-form]');
                if (!form) return;
                (form.elements.namedItem('id') as HTMLInputElement).value = item.id;
                (form.elements.namedItem('name') as HTMLInputElement).value = item.name;
                (form.elements.namedItem('date') as HTMLInputElement).value = item.date.slice(0,10);
                (form.elements.namedItem('recurring') as HTMLInputElement).checked = item.recurring;
                (form.elements.namedItem('active') as HTMLInputElement).checked = item.active;
              }}>Editar</button><button type="button" disabled={busy} className="text-status-danger-foreground underline" onClick={() => void removeHoliday(item)}>Excluir</button></span>}
            </li>)}</ul> : <p className={'mt-3 ' + muted}>Nenhum feriado ativo.</p>}
          {canEdit && <form data-holiday-form className="mt-3 grid gap-2" onSubmit={event => {
            const id = String(new FormData(event.currentTarget).get('id') ?? '');
            const holiday = holidays.find(item => item.id === id);
            void saveHoliday(event,holiday);
          }}>
            <input name="id" type="hidden" />
            <label className="text-xs font-medium text-muted-foreground">Nome<input name="name" className={input} required maxLength={120} /></label>
            <label className="text-xs font-medium text-muted-foreground">Data<input name="date" type="date" className={input} required /></label>
            <label className="flex items-center gap-2 text-xs"><input name="recurring" type="checkbox" /> Repetir todos os anos</label>
            <label className="flex items-center gap-2 text-xs"><input name="active" type="checkbox" defaultChecked /> Ativo</label>
            <button className={primary} disabled={busy}>Salvar feriado</button>
          </form>}
        </section>
        <section className={card + ' p-5'}>
          <CardHeading icon={Settings2} title="Tabulações de encerramento" />
          {dispositions.length ? <ul className="mt-3 divide-y divide-[#edf1eb]">{dispositions.map(item =>
            <li key={item.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className={item.active ? 'text-foreground' : 'text-muted-foreground'}>{item.name}{item.active ? '' : ' · inativa'}</span>
              {canEdit && <button type="button" disabled={busy} className="text-status-danger-foreground underline" onClick={() => void removeDisposition(item)}>Excluir</button>}
            </li>)}</ul> : <p className={'mt-3 ' + muted}>Nenhuma tabulação cadastrada.</p>}
          {canEdit && <form className="mt-3 grid gap-2" onSubmit={event => void saveDisposition(event)}>
            <label className="text-xs font-medium text-muted-foreground">Nova tabulação<input name="name" className={input} required maxLength={120} /></label>
            <label className="flex items-center gap-2 text-xs"><input name="active" type="checkbox" defaultChecked /> Ativa</label>
            <button className={primary} disabled={busy}>Adicionar tabulação</button>
          </form>}
        </section>
      </aside>
    </div>
  </section>;
}

function DepartmentManager({ departments, canEdit, internal, maxDepartments, onChange }: {
  departments: Department[]; canEdit: boolean; internal:boolean; maxDepartments?:number|null; onChange: () => void;
}) {
  const [editing, setEditing] = useState<Department>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedSuggested, setSelectedSuggested] = useState<string[]>([]);
  const existingNames = new Set(departments.map(item => item.name.trim().toLocaleLowerCase('pt-BR')));
  const availableSuggestions = suggestedDepartments.filter(name => !existingNames.has(name.toLocaleLowerCase('pt-BR')));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true); setError('');
    try {
      await api.saveDepartment({
        id: editing?.id,
        name: String(form.get('name') ?? '').trim(),
        parentId: String(form.get('parentId') ?? '') || undefined,
        color: String(form.get('color') ?? '#176548'),
        schedule: editing?.schedule ?? {},
        settings: { ...(editing?.settings ?? {}), visibleInMenu: form.has('visibleInMenu'), onlineOnly: form.has('onlineOnly'), defaultPhrase: String(form.get('defaultPhrase') ?? '').trim() },
        customerVisible:form.get('visibility') !== 'internal',
        routingRules:String(form.get('routingRules') ?? '').split('\n').map(term => term.trim()).filter(Boolean),
      });
      setEditing(undefined); formElement.reset(); onChange();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  async function remove(item: Department) {
    if (!window.confirm(`Excluir o setor “${item.name}”?`)) return;
    setBusy(true); setError('');
    try { await api.deleteDepartment(item.id); onChange(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  async function addSuggested() {
    if (busy || !selectedSuggested.length) return;
    if (maxDepartments !== undefined && maxDepartments !== null &&
      departments.length + selectedSuggested.length > maxDepartments) {
      setError(`O plano permite ${maxDepartments} setores. Selecione no máximo ${Math.max(0,maxDepartments-departments.length)} setor(es) adicional(is).`);
      return;
    }
    setBusy(true); setError('');
    let created = 0;
    try {
      for (const name of selectedSuggested) {
        await api.saveDepartment({ name, color: '#176548', schedule: {}, settings: {}, customerVisible: true, routingRules: [] });
        created++;
      }
      setSelectedSuggested([]);
      onChange();
    } catch (failure) {
      const detail = failure instanceof Error ? failure.message : String(failure);
      setError(created ? `${created} setor(es) criado(s). Os demais não foram criados: ${detail}` : detail);
      if (created) { setSelectedSuggested([]); onChange(); }
    } finally { setBusy(false); }
  }
  return <div className="mt-2 space-y-2">
    {departments.length ? <ul className="flex flex-wrap gap-1.5">{departments.map(item => <li key={item.id} className="inline-flex max-w-full items-center gap-1.5 break-words rounded-full border border-border px-2.5 py-1 text-xs font-medium text-foreground"><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />{item.name}<span className="text-muted-foreground">· {item.memberCount ?? 0} pessoas</span>{canEdit && <><button type="button" className="ml-1 text-emerald underline" onClick={() => setEditing(item)}>Editar</button><button type="button" disabled={busy} className="text-status-danger-foreground underline disabled:opacity-50" onClick={() => void remove(item)}>Excluir</button></>}</li>)}</ul> : <p className={muted}>Nenhum setor cadastrado.</p>}
    {canEdit && <>
      <details className="rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-xs font-semibold text-emerald">Escolher entre setores comuns</summary>
        <p className="mt-2 text-xs text-muted-foreground">Adicione somente os setores usados pela empresa. Depois, atribua colaboradores na seção “Equipe e setores”.</p>
        {availableSuggestions.length ? <fieldset className="mt-2 grid gap-1 sm:grid-cols-2">
          <legend className="sr-only">Setores sugeridos</legend>
          {availableSuggestions.map(name => <label key={name} className="flex items-center gap-2 text-xs">
            <input type="checkbox" disabled={busy} checked={selectedSuggested.includes(name)}
              onChange={event => setSelectedSuggested(current => event.target.checked ? [...current,name] : current.filter(item => item !== name))} />
            {name}
          </label>)}
          <button type="button" className={primary + ' mt-2 sm:col-span-2'} disabled={busy || !selectedSuggested.length}
            onClick={() => void addSuggested()}>{busy ? 'Adicionando…' : `Adicionar selecionados (${selectedSuggested.length})`}</button>
        </fieldset> : <p className="mt-2 text-xs text-muted-foreground">Todos os setores sugeridos já foram cadastrados; você ainda pode criar setores personalizados.</p>}
      </details>
      <button type="button" className="text-xs font-semibold text-emerald underline" onClick={() => setEditing(editing ? undefined : { id: '', name: '', color: '#176548', schedule: {}, settings: {} })}>{editing?.id ? 'Cancelar edição' : editing ? 'Cancelar' : '+ Cadastrar setor'}</button>
      {editing && <form onSubmit={event => void submit(event)} className="mt-2 grid gap-2 rounded-xl border border-border bg-muted p-3">
        <strong className="text-xs text-foreground">{editing.id ? 'Editar setor' : 'Novo setor'}</strong>
        <label className="text-xs font-medium text-muted-foreground">Nome<input name="name" className={input} defaultValue={editing.name} required maxLength={100} /></label>
        <label className="text-xs font-medium text-muted-foreground">Setor superior<select name="parentId" className={input} defaultValue={editing.parentId ?? ''}><option value="">Sem setor superior</option>{departments.filter(item => item.id !== editing.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs font-medium text-muted-foreground">Cor<input name="color" type="color" className={input + ' p-1'} defaultValue={editing.color} /></label>
        <label className="text-xs font-medium text-muted-foreground">Frase padrão<textarea name="defaultPhrase" className={input} rows={2} maxLength={2000} defaultValue={String(editing.settings.defaultPhrase ?? '')} /></label>
        <label className="flex items-center gap-2 text-xs text-foreground"><input name="visibleInMenu" type="checkbox" defaultChecked={editing.settings.visibleInMenu !== false} />Exibir no menu do chatbot</label>
        <label className="text-xs font-medium">Visibilidade<select name="visibility" className={input} defaultValue={editing.customerVisible === false ? 'internal' : 'external'}>
          <option value="external">Visível ao cliente</option>
          <option value="internal" disabled={!internal && editing.customerVisible !== false}>Uso interno{internal ? '' : ' (conforme o plano)'}</option>
        </select></label>
        <label className="text-xs font-medium">Termos de encaminhamento automático (um por linha)
          <textarea name="routingRules" className={input} rows={3} defaultValue={editing.routingRules?.join('\n')} />
        </label>
        <label className="flex items-center gap-2 text-xs text-foreground"><input name="onlineOnly" type="checkbox" defaultChecked={Boolean(editing.settings.onlineOnly)} />Encaminhar apenas para operadores online</label>
        {error && <p role="alert" className="text-xs text-status-danger-foreground">{error}</p>}
        <button className={primary} disabled={busy}><Save size={14} />{busy ? 'Salvando…' : 'Salvar setor'}</button>
      </form>}
    </>}
  </div>;
}

function UnitManager({ units, departments, canEdit, onChange }: { units: Unit[]; departments: Department[]; canEdit: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState<Unit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const latitude = field('latitude'); const longitude = field('longitude');
    setBusy(true); setError('');
    try {
      await api.saveUnit({
        id: editing?.id, chatbotName: field('chatbotName'), internalName: field('internalName'), departmentId: field('departmentId') || undefined,
        latitude: latitude ? Number(latitude) : undefined, longitude: longitude ? Number(longitude) : undefined,
        address: { street: field('street'), city: field('city'), state: field('state'), postalCode: field('postalCode') }, active: form.has('active'),
      });
      setEditing(undefined); formElement.reset(); onChange();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  async function remove(item: Unit) {
    if (!window.confirm(`Excluir a unidade “${item.internalName}”?`)) return;
    setBusy(true); setError('');
    try { await api.deleteUnit(item.id); onChange(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  return <div className="mt-1 space-y-2">
    {units.length ? <ul className="divide-y divide-[#edf1eb]">{units.map(item => <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm text-foreground"><MapPin size={14} className="shrink-0 text-emerald" />{item.internalName}{!item.active && <span className="text-xs text-muted-foreground">Inativa</span>}{canEdit && <span className="ml-auto flex gap-2 text-xs"><button type="button" className="text-emerald underline" onClick={() => setEditing(item)}>Editar</button><button type="button" disabled={busy} className="text-status-danger-foreground underline disabled:opacity-50" onClick={() => void remove(item)}>Excluir</button></span>}</li>)}</ul> : <p className={muted}>Nenhuma unidade cadastrada.</p>}
    {canEdit && <>
      <button type="button" className="text-xs font-semibold text-emerald underline" onClick={() => setEditing(editing ? undefined : { id: '', chatbotName: '', internalName: '', address: {}, active: true })}>{editing?.id ? 'Cancelar edição' : editing ? 'Cancelar' : '+ Cadastrar unidade'}</button>
      {editing && <form onSubmit={event => void submit(event)} className="mt-2 grid gap-2 rounded-xl border border-border bg-muted p-3">
        <strong className="text-xs text-foreground">{editing.id ? 'Editar unidade' : 'Nova unidade'}</strong>
        <label className="text-xs font-medium text-muted-foreground">Nome no chatbot<input name="chatbotName" className={input} defaultValue={editing.chatbotName} required maxLength={100} /></label>
        <label className="text-xs font-medium text-muted-foreground">Nome interno<input name="internalName" className={input} defaultValue={editing.internalName} required maxLength={100} /></label>
        <label className="text-xs font-medium text-muted-foreground">Setor<select name="departmentId" className={input} defaultValue={editing.departmentId ?? ''}><option value="">Sem vínculo</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-xs font-medium text-muted-foreground">Endereço<input name="street" className={input} defaultValue={String(editing.address.street ?? '')} maxLength={255} /></label>
        <div className="grid grid-cols-2 gap-2"><label className="text-xs font-medium text-muted-foreground">Cidade<input name="city" className={input} defaultValue={String(editing.address.city ?? '')} maxLength={100} /></label><label className="text-xs font-medium text-muted-foreground">UF<input name="state" className={input} defaultValue={String(editing.address.state ?? '')} maxLength={2} /></label></div>
        <label className="text-xs font-medium text-muted-foreground">CEP<input name="postalCode" className={input} defaultValue={String(editing.address.postalCode ?? '')} maxLength={20} /></label>
        <div className="grid grid-cols-2 gap-2"><label className="text-xs font-medium text-muted-foreground">Latitude<input name="latitude" type="number" step="any" min="-90" max="90" className={input} defaultValue={editing.latitude ?? ''} /></label><label className="text-xs font-medium text-muted-foreground">Longitude<input name="longitude" type="number" step="any" min="-180" max="180" className={input} defaultValue={editing.longitude ?? ''} /></label></div>
        <label className="flex items-center gap-2 text-xs text-foreground"><input name="active" type="checkbox" defaultChecked={editing.active} />Unidade ativa</label>
        {error && <p role="alert" className="text-xs text-status-danger-foreground">{error}</p>}
        <button className={primary} disabled={busy}><Save size={14} />{busy ? 'Salvando…' : 'Salvar unidade'}</button>
      </form>}
    </>}
  </div>;
}
