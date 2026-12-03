import { useEffect, useState, type FormEvent } from 'react';
import { api, type CompanyDomain, type PlanAccess } from '../../api/client';
import { useBrand } from '../layout/TenantBrand';
import { featureLabels } from '../platform/MasterView';
import { getView, navViews } from '../layout/Sidebar';
import { modulePermission, roleSupportsModule } from '../../moduleAccess';

const field = 'vz-form-field block w-full rounded-lg border p-2';

export function IdentitySettings({ plan }: { plan?: PlanAccess|null }) {
  const { brand,updateBrand } = useBrand();
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key:string) => String(form.get(key) ?? '').trim();
    setBusy(true); setNotice(''); setError('');
    try {
      updateBrand(await api.saveBranding({
        name:get('name'), logoUrl:get('logoUrl')||null, faviconUrl:get('faviconUrl')||null,
        privacyUrl:get('privacyUrl')||null, theme:get('theme') as 'light'|'dark',
        primaryColor:get('primaryColor'), secondaryColor:get('secondaryColor'),
        widgetPosition:get('widgetPosition') === 'left' ? 'left' : 'right',
        widgetLauncherLabel:get('widgetLauncherLabel') || null,
      }));
      setNotice('Identidade visual atualizada.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a aparência.'); }
    finally { setBusy(false); }
  }

  return <div className="grid gap-4 lg:grid-cols-2">
    <form className="vz-module-card grid gap-3 sm:grid-cols-2" onSubmit={save}>
      <h2 className="vz-module-title col-span-full">Identidade visual</h2>
      <label>Nome de exibição<input name="name" required maxLength={120} className={field} defaultValue={brand.name} /></label>
      <label>Tema do widget<select name="theme" className={field} defaultValue={brand.theme}>
        <option value="light">Claro</option><option value="dark">Escuro</option>
      </select></label>
      <label>Logotipo (URL)<input name="logoUrl" className={field} defaultValue={brand.logoUrl ?? ''} maxLength={2048} /></label>
      <label>Favicon (URL)<input name="faviconUrl" className={field} defaultValue={brand.faviconUrl ?? ''} maxLength={2048} /></label>
      <label>Cor primária<input name="primaryColor" className="block h-10 w-20" type="color" defaultValue={brand.primaryColor} /></label>
      <label>Cor secundária<input name="secondaryColor" className="block h-10 w-20" type="color" defaultValue={brand.secondaryColor} /></label>
      <label className="col-span-full">URL da política de privacidade do chat<input name="privacyUrl" type="url" className={field}
        defaultValue={brand.privacyUrl ?? ''} maxLength={500} /></label>
      <label>Posição do widget<select name="widgetPosition" className={field} defaultValue={brand.widgetPosition}>
        <option value="right">Inferior direita</option><option value="left">Inferior esquerda</option>
      </select></label>
      <label>Texto do botão do widget<input name="widgetLauncherLabel" className={field} maxLength={60}
        defaultValue={brand.widgetLauncherLabel ?? ''} placeholder="Fale com a equipe" /></label>
      <button className="vz-primary-button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar identidade visual'}</button>
      {error && <p role="alert" className="vz-feedback col-span-full">{error}</p>}
      {notice && <p role="status" className="col-span-full">{notice}</p>}
    </form>
    {plan && <section className="vz-module-card space-y-3">
      <h2 className="vz-module-title">Plano {plan.name}</h2>
      <p>Operadores <strong>{plan.maxAgents ?? 'Sem limite'}</strong> · Setores <strong>{plan.maxDepartments ?? 'Sem limite'}</strong> · Documentos <strong>{plan.maxRagDocuments ?? 'Sem limite'}</strong></p>
      <ul className="space-y-1 text-sm">{(Object.keys(featureLabels) as Array<keyof typeof featureLabels>).map(key =>
        <li key={key}>{featureLabels[key]} <span className="vz-module-tag" data-tone={plan[key] ? 'green' : undefined}>{plan[key] ? 'Incluído' : 'Indisponível'}</span></li>)}
      </ul>
    </section>}
    <DomainSettings available={Boolean(plan?.customDomain)} />
  </div>;
}

function DomainSettings({available}:{available:boolean}) {
  const {brand} = useBrand();
  const [domains,setDomains] = useState<CompanyDomain[]>([]);
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState<{message:string;error:boolean}>();
  const custom = domains.find(domain => domain.kind === 'CUSTOM');
  const subdomain = domains.find(domain => domain.kind === 'SUBDOMAIN');

  useEffect(() => {
    api.getCompanyDomains().then(setDomains).catch((error:Error) => setFeedback({message:error.message,error:true}));
  },[]);

  async function run(action:() => Promise<CompanyDomain[]>, message:string) {
    if (busy) return;
    setBusy(true); setFeedback(undefined);
    try { setDomains(await action()); setFeedback({message,error:false}); }
    catch (failure) {
      setFeedback({ message:failure instanceof Error ? failure.message : 'Não foi possível atualizar o domínio.',error:true });
    } finally { setBusy(false); }
  }

  return <section className="vz-module-card space-y-3 lg:col-span-2">
    <h2 className="vz-module-title">Domínio do atendimento</h2>
    {subdomain && <p>Subdomínio da plataforma <strong>{subdomain.host}</strong></p>}
    {available ? <form className="flex flex-wrap items-end gap-3" key={custom?.host ?? ''} onSubmit={(event) => {
      event.preventDefault();
      const host = String(new FormData(event.currentTarget).get('host') ?? '').trim();
      if (host) void run(() => api.saveCompanyDomain(host),'Domínio salvo.');
    }}>
      <label className="min-w-48 flex-1">Domínio próprio<input name="host" className={field} required
        defaultValue={custom?.host ?? ''} maxLength={253} placeholder="atendimento.suaempresa.com.br" /></label>
      <button className="vz-primary-button" disabled={busy}>Salvar domínio</button>
    </form> : <p>Domínio próprio indisponível no plano contratado.</p>}
    {custom && <div className="space-y-2 text-sm">
      <p>{custom.host} · {custom.verified ? 'Verificado' : 'Aguardando validação'}</p>
      {available && !custom.verified && <>
        <p>Adicione um registro TXT em <code>_vitazza.{custom.host}</code> com o valor <code>vitazza-tenant={brand.id}</code>.</p>
        <button type="button" className="vz-secondary-button" disabled={busy} onClick={() => void run(async () => {
          await api.verifyCompanyDomain();
          return api.getCompanyDomains();
        },'Domínio verificado.')}>Verificar DNS</button>
      </>}
      <button type="button" className="vz-secondary-button" disabled={busy}
        onClick={() => void run(() => api.saveCompanyDomain(null),'Domínio próprio removido.')}>Remover domínio próprio</button>
    </div>}
    {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
  </section>;
}

const permissions: Record<string,string> = {
  'company.write':'Editar configurações da empresa e setores', 'billing.read':'Consultar faturas e comunicações financeiras',
  'billing.write':'Editar informações financeiras', 'integrations.read':'Consultar integrações',
  'notes.read':'Ler notas internas dos atendimentos acessíveis', 'notes.write':'Escrever notas internas nos atendimentos acessíveis',
  'contacts.read_sensitive':'Ver e-mail e telefone nos atendimentos acessíveis',
};
const roles = { SUPERVISOR:'Supervisor', AGENT:'Atendente', AUDITOR:'Auditor' };
type EditableRole = keyof typeof roles;

export function PermissionsSettings() {
  const [profiles,setProfiles] = useState<Awaited<ReturnType<typeof api.getCompanyPermissions>>>([]);
  const [selected,setSelected] = useState<EditableRole>('AGENT');
  const [busy,setBusy] = useState(false);
  const [result,setResult] = useState<{message:string;error:boolean}>();
  const profile = profiles.find(item => item.role === selected);
  const modules = navViews.filter(module => roleSupportsModule(selected, module));

  useEffect(() => {
    api.getCompanyPermissions().then(setProfiles).catch((error:Error) => setResult({message:error.message,error:true}));
  },[]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setResult(undefined);
    try {
      const keys = [...Object.keys(permissions), ...modules.map(modulePermission)];
      const saved = await api.saveCompanyPermissions(selected,Object.fromEntries(keys.map(key => [key, form.has(key)])));
      setProfiles(previous => previous.map(item => item.role === saved.role ? saved : item));
      setResult({message:'Permissões salvas.',error:false});
    } catch (error) {
      setResult({message:error instanceof Error ? error.message : 'Não foi possível salvar as permissões.',error:true});
    } finally { setBusy(false); }
  }

  return <section className="vz-module-card space-y-3">
    <h2 className="vz-module-title">Permissões por perfil</h2>
    <p>Escolha quais módulos os colaboradores de cada perfil podem abrir. O plano e as permissões de cada ação continuam valendo.</p>
    <label>Perfil<select className={field} value={selected} disabled={busy} onChange={event => setSelected(event.target.value as EditableRole)}>
      {Object.entries(roles).map(([key,label]) => <option value={key} key={key}>{label}</option>)}
    </select></label>
    {profile && <form className="grid gap-4" key={selected} onSubmit={save}>
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Módulos visíveis</legend>
        {modules.map(module => <label key={module}><input type="checkbox" name={modulePermission(module)}
          defaultChecked={profile.permissions[modulePermission(module)] !== false} /> {getView(module).title}</label>)}
      </fieldset>
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Permissões de ação e dados</legend>
        {Object.entries(permissions).map(([key,label]) =>
          <label key={key}><input type="checkbox" name={key} defaultChecked={Boolean(profile.permissions[key])} /> {label}</label>)}
      </fieldset>
      <button className="vz-primary-button" disabled={busy}>Salvar permissões</button>
    </form>}
    {result && <p role={result.error ? 'alert' : 'status'}>{result.message}</p>}
  </section>;
}
