import { ThemeButton } from '../layout/ThemeButton';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useEntrance, useViewportEntrance } from '../../animations';
import { api, type AICreditPackageRequest, type CommercialLead, type PlanFeatures, type PlanRecord, type TenantRecord } from '../../api/client';
import { getAICreditPackage } from '../../../shared/aiCreditPackages';
import { marketingPlanLabel } from '../../../shared/marketingPlans';

export const featureLabels: Record<keyof PlanFeatures,string> = {
  siteChat:'Chat no site', openaiAI:'IA OpenAI', whatsappMeta:'WhatsApp Meta', orderManagement:'Pedidos e entregas',
  advancedReports:'Relatórios e auditoria', customDomain:'Domínio próprio', internalDepartments:'Setores internos',
};
const field = 'vz-form-field block w-full rounded-lg border p-2';
const button = 'vz-primary-button';
const get = (form:FormData, key:string) => String(form.get(key) ?? '').trim();
const number = (form:FormData, key:string) => get(form,key) === '' ? null : Number(get(form,key));
const formatBRL = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:0,maximumFractionDigits:2});
function planOption(plan:PlanRecord) {
  const price = `${plan.slug === 'enterprise' ? 'a partir de ' : ''}${formatBRL.format(plan.monthlyPriceCents / 100)}/mês`;
  const setup = plan.setupFeeCents == null ? 'implantação sob consulta' :
    `implantação única ${formatBRL.format(plan.setupFeeCents / 100)}`;
  return `${plan.name} · ${price} · ${setup}`;
}
function leadInterest(lead:CommercialLead) {
  const pack = lead.extraPackage ? getAICreditPackage(lead.extraPackage) : undefined;
  return pack ? `Pacote extra: +${pack.credits.toLocaleString('pt-BR')} créditos (${formatBRL.format(pack.priceCents / 100)} · não expiram)` :
    (lead.planSlug ? marketingPlanLabel(lead.planSlug) : 'Não informado');
}

export function MasterView({ onLogout }: { onLogout: () => Promise<void> }) {
  const panel = useRef<HTMLElement>(null);
  useEntrance(panel, ':scope > header');
  useViewportEntrance(panel, ':scope > section');
  const [tenants,setTenants] = useState<TenantRecord[]>([]);
  const [plans,setPlans] = useState<PlanRecord[]>([]);
  const [leads,setLeads] = useState<CommercialLead[]>([]);
  const [packageRequests,setPackageRequests] = useState<AICreditPackageRequest[]>([]);
  const [tenantId,setTenantId] = useState('');
  const [planId,setPlanId] = useState('');
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const tenant = tenants.find(item => item.id === tenantId);
  const plan = plans.find(item => item.id === planId);

  async function refresh() {
    const [companies,contracts,commercialLeads,requests] = await Promise.all([
      api.listTenants(),api.listPlans(),api.listCommercialLeads(),api.listAICreditPackageRequests(),
    ]);
    setTenants(companies);
    setPlans(contracts);
    setLeads(commercialLeads);
    setPackageRequests(requests);
  }
  useEffect(() => {
    refresh().catch((failure:Error) => setError(failure.message)).finally(() => setLoading(false));
  },[]);

  async function run(work: () => Promise<string>, reload = true) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const message = await work();
      if (reload) await refresh();
      setNotice(message);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível concluir a ação.'); }
    finally { setBusy(false); }
  }

  function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      const flags = Object.fromEntries(Object.keys(featureLabels).map(key => [key,form.has(key)])) as PlanFeatures;
      const saved = await api.savePlan({
        ...flags, slug:get(form,'slug'), name:get(form,'name'), active:form.has('active'),
        monthlyPriceCents:Math.round(Number(get(form,'price'))*100), monthlyAICredits:Number(get(form,'monthlyAICredits')),
        setupFeeCents:get(form,'setupFee') === '' ? null : Math.round(Number(get(form,'setupFee'))*100),
        maxAgents:number(form,'maxAgents'), maxDepartments:number(form,'maxDepartments'), maxRagDocuments:number(form,'maxRagDocuments'),
      },planId || undefined);
      setPlanId(saved.id);
      return 'Plano salvo.';
    });
  }

  function saveTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    void run(async () => {
      const saved = await api.saveTenant({
        name:get(form,'name'), slug:get(form,'slug'), active:form.has('active'), planId:get(form,'planId'),
        subscriptionStatus:get(form,'status') as TenantRecord['subscriptionStatus'],
        aiCreditOverride:number(form,'aiCreditOverride'), customDomain:get(form,'customDomain') || null,
        subdomain:get(form,'subdomain') || (tenant ? null : undefined),
        admin:get(form,'adminEmail') ? {
          name:get(form,'adminName'), email:get(form,'adminEmail'), password:String(form.get('adminPassword') || ''),
        } : undefined,
      },tenantId || undefined);
      if (saved.id === tenantId) {
        element.querySelectorAll<HTMLInputElement>('[name^="admin"]').forEach(input => { input.value=''; });
      }
      setTenantId(saved.id);
      return 'Empresa salva.';
    });
  }

  function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenant) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    void run(async () => {
      const credits = await api.grantCredits(tenant.id,Number(get(form,'credits')),get(form,'reference'));
      element.reset();
      return `Pacote registrado. Saldo extra de ${new Intl.NumberFormat('pt-BR').format(credits.extraRemaining)} créditos.`;
    },false);
  }

  function processPackageRequest(request:AICreditPackageRequest,action:'ACTIVATE'|'REJECT') {
    if(action==='ACTIVATE'&&!window.confirm('Confirme que o pagamento foi recebido. Os créditos serão adicionados ao saldo extra, sem expiração.'))return;
    void run(async()=>{
      await api.processAICreditPackageRequest(request.id,action);
      return action==='ACTIVATE'?'Pacote ativado e créditos concedidos.':'Solicitação recusada.';
    });
  }

  return <main ref={panel} className="vz-platform mx-auto max-w-6xl space-y-5 p-4 md:p-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Administração da plataforma</h1>
      <div className="flex gap-4"><a href="/" className="underline">Ir para atendimento</a>
        <ThemeButton />
        <button type="button" className="underline" onClick={() => void run(async () => { await onLogout(); return ''; },false)}>Sair</button></div>
    </header>
    {error && <p role="alert" className="vz-feedback">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Carregando empresas e planos…</p>}
    {!loading && <div className="grid items-start gap-5 lg:grid-cols-2">
      <section className="vz-module-card space-y-4">
        <h2 className="vz-module-title">Empresas</h2>
        <label>Empresa para editar<select className={field} value={tenantId} onChange={event => setTenantId(event.target.value)}>
          <option value="">Nova empresa</option>
          {tenants.map(company => <option key={company.id} value={company.id}>{company.name} ({company.slug})</option>)}
        </select></label>
        <form key={JSON.stringify(tenant ?? '')} className="grid gap-3 sm:grid-cols-2" onSubmit={saveTenant}>
          <label>Nome<input className={field} name="name" defaultValue={tenant?.name} required maxLength={120} /></label>
          <label>Identificador<input className={field} name="slug" defaultValue={tenant?.slug} required maxLength={63} pattern="[a-z0-9][a-z0-9\-]*" /></label>
          <label>Subdomínio<input className={field} name="subdomain" defaultValue={tenant?.subdomain ?? ''} placeholder="empresa.seudominio.com.br" maxLength={253} /></label>
          <label>Domínio próprio<input className={field} name="customDomain" defaultValue={tenant?.customDomain ?? ''} placeholder="atendimento.empresa.com.br" maxLength={253} /></label>
          <label>Plano<select className={field} name="planId" required defaultValue={tenant?.planId ?? ''}>
            <option value="">Selecione</option>
            {plans.map(item => <option key={item.id} value={item.id}>{planOption(item)}{item.active ? '' : ' (inativo)'}</option>)}
          </select></label>
          <label>Assinatura<select className={field} name="status" defaultValue={tenant?.subscriptionStatus ?? 'ACTIVE'}>
            <option value="ACTIVE">Ativa</option><option value="SUSPENDED">Suspensa</option><option value="CANCELED">Cancelada</option>
          </select></label>
          <label>Franquia mensal personalizada<input className={field} name="aiCreditOverride" type="number" min={0} step={1}
            defaultValue={tenant?.aiCreditOverride ?? ''} placeholder="Usar franquia do plano" /></label>
          <label className="self-end pb-2"><input name="active" type="checkbox" defaultChecked={tenant?.active ?? true} /> Empresa ativa</label>
          <fieldset className="col-span-full grid gap-2 sm:grid-cols-3">
            <legend className="mb-2 font-medium">{tenant ? 'Adicionar administrador' : 'Administrador inicial'}</legend>
            <label>Nome<input className={field} name="adminName" required={!tenant} /></label>
            <label>E-mail<input className={field} name="adminEmail" type="email" required={!tenant} /></label>
            <label>Senha<input className={field} name="adminPassword" type="password" minLength={12} autoComplete="new-password" required={!tenant} /></label>
          </fieldset>
          <button className={button} disabled={busy || plans.length === 0}>{tenant ? 'Salvar empresa' : 'Criar empresa'}</button>
        </form>
        {tenant?.customDomain && <div className="space-y-2 border-t pt-3">
          <p>{tenant.customDomainVerified ? 'Domínio verificado.' : 'Aguardando verificação do domínio.'}</p>
          <p className="break-words text-sm">TXT em <code>_vitazza.{tenant.customDomain}</code> com valor <code>vitazza-tenant={tenant.id}</code></p>
          <button type="button" className="underline" disabled={busy} onClick={() => void run(async () => {
            await api.verifyDomain(tenant.id);
            return 'Domínio verificado.';
          })}>Verificar DNS</button>
        </div>}
        {tenant && <form className="grid gap-2 border-t pt-3 sm:grid-cols-2" onSubmit={grant}>
          <h3 className="col-span-full font-semibold">Conceder pacote de créditos IA</h3>
          <label>Créditos<input className={field} name="credits" type="number" min={1} step={1} required /></label>
          <label>Referência do pacote<input className={field} name="reference" maxLength={120} required placeholder="Número do pedido" /></label>
          <button className={button} disabled={busy}>Conceder créditos</button>
        </form>}
      </section>
      <section className="vz-module-card space-y-4">
        <h2 className="vz-module-title">Planos</h2>
        <label>Plano para editar<select className={field} value={planId} onChange={event => setPlanId(event.target.value)}>
          <option value="">Novo plano</option>{plans.map(item => <option key={item.id} value={item.id}>{planOption(item)}</option>)}
        </select></label>
        <form key={JSON.stringify(plan ?? '')} onSubmit={savePlan} className="grid gap-3 sm:grid-cols-2">
          <label>Nome<input className={field} name="name" defaultValue={plan?.name} maxLength={120} required /></label>
          <label>Identificador<input className={field} name="slug" defaultValue={plan?.slug} maxLength={63} pattern="[a-z0-9][a-z0-9\-]*" required /></label>
          <label>Mensalidade (R$)<input className={field} name="price" type="number" min={0} step="0.01" defaultValue={plan ? plan.monthlyPriceCents/100 : 0} required /></label>
          <label>Implantação única (R$)<input className={field} name="setupFee" type="number" min={0} step="0.01"
            defaultValue={plan?.setupFeeCents == null ? '' : plan.setupFeeCents/100} placeholder="Sob consulta" /></label>
          <label>Créditos IA por mês<input className={field} name="monthlyAICredits" type="number" min={0} step={1} defaultValue={plan?.monthlyAICredits ?? 0} required /></label>
          <label>Máximo de operadores<input className={field} name="maxAgents" type="number" min={0} step={1} defaultValue={plan?.maxAgents ?? ''} placeholder="Sem limite" /></label>
          <label>Máximo de setores<input className={field} name="maxDepartments" type="number" min={0} step={1} defaultValue={plan?.maxDepartments ?? ''} placeholder="Sem limite" /></label>
          <label>Máximo de documentos<input className={field} name="maxRagDocuments" type="number" min={0} step={1} defaultValue={plan?.maxRagDocuments ?? ''} placeholder="Sem limite" /></label>
          <label className="self-end pb-2"><input name="active" type="checkbox" defaultChecked={plan?.active ?? true} /> Plano ativo</label>
          <fieldset className="col-span-full grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 font-medium">Recursos incluídos</legend>
            {(Object.keys(featureLabels) as Array<keyof PlanFeatures>).map(key =>
              <label key={key}><input name={key} type="checkbox" defaultChecked={plan?.[key] ?? false} /> {featureLabels[key]}</label>)}
          </fieldset>
          <button className={button} disabled={busy}>{plan ? 'Salvar plano' : 'Criar plano'}</button>
        </form>
      </section>
      <section className="vz-module-card space-y-4 lg:col-span-2">
        <h2 className="vz-module-title">Leads do site</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b text-xs uppercase text-muted-foreground">
              <th className="px-3 py-2">Contato</th><th className="px-3 py-2">Empresa</th>
              <th className="px-3 py-2">Interesse</th><th className="px-3 py-2">Mensagem</th>
              <th className="px-3 py-2">Recebido</th><th className="px-3 py-2">Status</th>
            </tr></thead>
            <tbody className="divide-y">
              {leads.map(lead => <tr key={lead.id}>
                <td className="px-3 py-3"><strong className="block">{lead.name}</strong>
                  <a className="underline" href={'mailto:'+lead.email}>{lead.email}</a>
                  <a className="block underline" href={'https://wa.me/'+lead.whatsapp.replace(/\D/g,'')} target="_blank" rel="noreferrer">{lead.whatsapp}</a>
                </td>
                <td className="px-3 py-3">{lead.company}</td>
                <td className="px-3 py-3">{leadInterest(lead)}</td>
                <td className="max-w-sm whitespace-pre-wrap px-3 py-3">{lead.message || '—'}</td>
                <td className="px-3 py-3">{new Date(lead.createdAt).toLocaleString('pt-BR')}</td>
                <td className="px-3 py-3"><select className={field} value={lead.status} disabled={busy}
                  aria-label={'Status do lead de '+lead.name}
                  onChange={event => void run(async()=>{
                    await api.updateCommercialLead(lead.id,event.target.value as CommercialLead['status']);
                    return 'Status do lead atualizado.';
                  })}>
                  <option value="NEW">Novo</option><option value="CONTACTED">Contatado</option>
                  <option value="CONVERTED">Convertido</option><option value="ARCHIVED">Arquivado</option>
                </select></td>
              </tr>)}
              {!leads.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">Nenhum lead recebido.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="vz-module-card space-y-4 lg:col-span-2">
        <h2 className="vz-module-title">Solicitações de pacotes de Créditos de IA</h2>
        <p className="text-sm text-muted-foreground">Confirme o pagamento antes de ativar. A concessão entra como saldo extra e não expira.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b text-xs uppercase text-muted-foreground">
              <th className="px-3 py-2">Empresa</th><th className="px-3 py-2">Solicitante</th>
              <th className="px-3 py-2">Pacote</th><th className="px-3 py-2">Recebido</th>
              <th className="px-3 py-2">Status</th><th className="px-3 py-2">Ações</th>
            </tr></thead>
            <tbody className="divide-y">
              {packageRequests.map(request=><tr key={request.id}>
                <td className="px-3 py-3">{request.tenantSlug || request.tenantId}</td>
                <td className="px-3 py-3">{request.requestedByName || '—'}</td>
                <td className="px-3 py-3">+{new Intl.NumberFormat('pt-BR').format(request.credits)} · R$ {(request.priceCents/100).toLocaleString('pt-BR',{minimumFractionDigits:2})}</td>
                <td className="px-3 py-3">{new Date(request.requestedAt).toLocaleString('pt-BR')}</td>
                <td className="px-3 py-3">{request.status==='REQUESTED'?'Pendente':request.status==='ACTIVATED'?'Ativado':'Recusado'}</td>
                <td className="px-3 py-3">{request.status==='REQUESTED'&&<div className="flex gap-2">
                  <button type="button" className="underline" disabled={busy} onClick={()=>processPackageRequest(request,'ACTIVATE')}>Confirmar pagamento e ativar</button>
                  <button type="button" className="underline" disabled={busy} onClick={()=>processPackageRequest(request,'REJECT')}>Recusar</button>
                </div>}</td>
              </tr>)}
              {!packageRequests.length&&<tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">Nenhuma solicitação recebida.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>}
  </main>;
}
