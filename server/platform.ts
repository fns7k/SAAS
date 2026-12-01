import { Resolver } from 'node:dns/promises';
import { z } from 'zod';
import { HttpError, passwordHash } from './auth.js';
import { one, provisionAIConfig, query, rows, transaction, vitazzaTenantId } from './db.js';
import { baseDomain, features, hostPattern, slugPattern } from './tenancy.js';

const slug = z.string().regex(slugPattern);
const host = z.string().trim().toLowerCase().max(253).regex(hostPattern);
export const customDomainInput = z.object({ host:host.nullable() });
const text = (max: number) => z.string().trim().min(1).max(max);
const integer = z.int().min(0).max(2_147_483_647);
export const planInput = z.object({
  slug, name: text(120), monthlyPriceCents: integer, setupFeeCents: integer.nullable(), monthlyAICredits: integer, active: z.boolean(),
  maxAgents: integer.nullable(), maxDepartments: integer.nullable(), maxRagDocuments: integer.nullable(),
  siteChat: z.boolean(), geminiAI: z.boolean(), whatsappMeta: z.boolean(), orderManagement: z.boolean(),
  advancedReports: z.boolean(), customDomain: z.boolean(), internalDepartments: z.boolean(),
});
export const tenantInput = z.object({
  slug, name: text(120), active: z.boolean(), planId: z.uuid(), aiCreditOverride: integer.nullable().optional(),
  subscriptionStatus: z.enum(['ACTIVE','SUSPENDED','CANCELED']).default('ACTIVE'),
  subdomain: host.nullable().optional(), customDomain: host.nullable().optional(),
  admin: z.object({ name: text(120), email: z.email().max(255), password: z.string().min(12).max(256) }).optional(),
});
type PlanInput = z.infer<typeof planInput>;
type TenantInput = z.infer<typeof tenantInput>;
const planColumns = {
  slug: 'slug', name: 'name', monthlyPriceCents: 'monthly_price_cents', setupFeeCents: 'setup_fee_cents',
  monthlyAICredits: 'monthly_ai_credits',
  active: 'active', maxAgents: 'max_agents', maxDepartments: 'max_departments', maxRagDocuments: 'max_rag_documents', ...features,
} satisfies Record<keyof PlanInput,string>;
const planEntries = Object.entries(planColumns) as [keyof PlanInput, string][];
const planFields = planEntries.map(([key, column]) => `${column} AS "${key}"`).join(',');
const tenantFields = `t.id,t.slug,t.display_name AS name,t.active,s.plan_id AS "planId",s.status AS "subscriptionStatus",
  s.ai_credit_override AS "aiCreditOverride",sub.host AS subdomain,custom.host AS "customDomain",
  (custom.verified_at IS NOT NULL) AS "customDomainVerified"
  FROM tenants t LEFT JOIN tenant_subscriptions s ON s.tenant_id=t.id
  LEFT JOIN tenant_domains sub ON sub.tenant_id=t.id AND sub.kind='SUBDOMAIN'
  LEFT JOIN tenant_domains custom ON custom.tenant_id=t.id AND custom.kind='CUSTOM'`;

export const listPlans = () => rows(`SELECT id,${planFields} FROM plans ORDER BY name`);
export const listTenants = () => rows(`SELECT ${tenantFields} ORDER BY t.display_name`);

export async function savePlan(plan: PlanInput, id?: string) {
  const columns = planEntries.map(([,column]) => column);
  const args = planEntries.map(([key]) => plan[key]);
  const placeholders = args.map((_, index) => '$' + (index + 1));
  if (!id) return one(`INSERT INTO plans(${columns.join(',')}) VALUES(${placeholders.join(',')}) RETURNING id,${planFields}`, args);
  return transaction(async () => {
    await query(`SELECT t.id FROM tenants t JOIN tenant_subscriptions s ON t.id=s.tenant_id
      WHERE s.plan_id=$1 ORDER BY t.id FOR NO KEY UPDATE OF t`,[id]);
    const saved = await one(`UPDATE plans SET ${columns.map((column,index) => column+'='+placeholders[index]).join(',')}
      WHERE id=$${args.length+1} RETURNING id,${planFields}`, [...args,id]);
    if (!saved) throw new HttpError(404, 'Plano não encontrado.');
    return saved;
  });
}

async function saveDomain(tenantId: string, kind: 'SUBDOMAIN'|'CUSTOM', domain?: string | null) {
  if (domain === undefined) return;
  if (!domain) {
    await query('DELETE FROM tenant_domains WHERE tenant_id=$1 AND kind=$2', [tenantId,kind]);
    return;
  }
  await query(`INSERT INTO tenant_domains(tenant_id,kind,host,verified_at)
    VALUES($1,$2,$3,CASE WHEN $2='SUBDOMAIN' THEN now() END)
    ON CONFLICT(tenant_id,kind) DO UPDATE SET host=excluded.host,
      verified_at=CASE WHEN tenant_domains.host=excluded.host THEN tenant_domains.verified_at ELSE excluded.verified_at END`,
  [tenantId,kind,domain]);
}

function validateCustomDomain(domain: string) {
  const suffix = baseDomain();
  const mainHost = process.env.APP_URL && URL.parse(process.env.APP_URL)?.hostname;
  if (domain === mainHost || domain === 'localhost' || domain === '127.0.0.1' ||
    (suffix && (domain === suffix || domain.endsWith('.'+suffix)))) {
    throw new HttpError(400,'Use um domínio próprio fora do domínio-base da plataforma.');
  }
}

export async function companyDomains(id:string) {
  return rows<{host:string;kind:'SUBDOMAIN'|'CUSTOM';verified:boolean}>(`SELECT host,kind,verified_at IS NOT NULL AS verified
    FROM tenant_domains WHERE tenant_id=$1 ORDER BY kind`,[id]);
}

export async function configureCompanyDomain(id:string, domain:string|null) {
  if (domain) validateCustomDomain(domain);
  return transaction(async () => {
    await one('SELECT id FROM tenants WHERE id=$1 FOR NO KEY UPDATE',[id]);
    if (domain && !await one(`SELECT 1 FROM tenant_subscriptions s JOIN plans p ON p.id=s.plan_id
      WHERE s.tenant_id=$1 AND s.status='ACTIVE' AND p.active AND p.custom_domain`,[id]))
      throw new HttpError(403,'Domínio próprio indisponível no plano contratado.');
    await saveDomain(id,'CUSTOM',domain);
    return companyDomains(id);
  });
}

async function seedCompany(name: string, createDefaultDepartment: boolean) {
  await query('INSERT INTO company_settings(legal_name,display_name) VALUES($1,$1)', [name]);
  await query('INSERT INTO billing_account(id) VALUES(true)');
  await query(`INSERT INTO business_hours(day,enabled,opens_at,closes_at)
    SELECT d,d BETWEEN 1 AND 5,CASE WHEN d BETWEEN 1 AND 5 THEN time '08:00' END,
      CASE WHEN d BETWEEN 1 AND 5 THEN time '18:00' END FROM generate_series(0,6) d`);
  const roles = [
    ['ADMIN', true,true,true,true,true,true,true,true],
    ['SUPERVISOR', true,true,false,false,false,true,true,true],
    ['AGENT', false,false,false,false,false,false,false,true],
    ['AUDITOR', false,true,false,false,false,true,false,false],
  ] as const;
  for (const [role,write,billing,financial,privacy,integration,readAll,sensitive,notes] of roles) {
    await query('INSERT INTO company_roles(role,permissions) VALUES($1,$2)', [role, {
      'company.read': true, 'company.write': write, 'billing.read': billing, 'billing.write': financial,
      'contacts.export': privacy, 'contacts.delete': privacy, 'integrations.read': write,
      'integrations.write': integration, 'conversations.read_all': readAll, 'contacts.read_sensitive': sensitive,
      'notes.read': readAll, 'notes.write': notes,
    }]);
  }
  await query('INSERT INTO organizations(name) VALUES($1)', [name]);
  if (createDefaultDepartment) await query("INSERT INTO departments(name) VALUES('Atendimento Geral')");
  await provisionAIConfig();
}

export async function saveTenant(data: TenantInput, id?: string) {
  if (!id && !data.admin) throw new HttpError(400, 'Informe o primeiro administrador.');
  if (id === vitazzaTenantId && (!data.active || data.slug !== 'vitazza')) throw new HttpError(409, 'A empresa inicial é a âncora do painel global.');
  const suffix = baseDomain();
  const subdomain = data.subdomain === undefined && !id && suffix ? data.slug + '.' + suffix : data.subdomain;
  if (!id && !subdomain) throw new HttpError(400,'Configure SAAS_BASE_DOMAIN para criar o endereço de acesso da empresa.');
  if (subdomain && (!suffix || !subdomain.endsWith('.'+suffix) || subdomain.slice(0,-suffix.length-1).includes('.')))
    throw new HttpError(400, 'Informe um subdomínio de primeiro nível do domínio-base da plataforma.');
  const mainHost = process.env.APP_URL && URL.parse(process.env.APP_URL)?.hostname;
  if (data.customDomain) validateCustomDomain(data.customDomain);
  if ([subdomain,data.customDomain].some(value => value && (value === mainHost || value === 'localhost' || value === '127.0.0.1')))
    throw new HttpError(400, 'O domínio principal está reservado.');
  const initialPassword = data.admin && await passwordHash(data.admin.password);
  return transaction(async () => {
    const plan = await one<{ custom_domain: boolean; max_departments: number | null; active: boolean }>(
      'SELECT custom_domain,max_departments,active FROM plans WHERE id=$1', [data.planId]);
    if (!plan) throw new HttpError(400, 'Plano não encontrado.');
    if (data.customDomain && (!plan.custom_domain || !plan.active)) {
      const registered = id && await one('SELECT 1 FROM tenant_domains WHERE tenant_id=$1 AND kind=\'CUSTOM\' AND host=$2',[id,data.customDomain]);
      if (!registered) throw new HttpError(403, 'O plano escolhido precisa incluir domínio próprio.');
    }
    const changed = id
      ? await one<{id: string}>('UPDATE tenants SET slug=$1,display_name=$2,active=$3 WHERE id=$4 RETURNING id', [data.slug,data.name,data.active,id])
      : await one<{id: string}>('INSERT INTO tenants(slug,display_name,active) VALUES($1,$2,$3) RETURNING id', [data.slug,data.name,data.active]);
    if (!changed) throw new HttpError(404, 'Empresa não encontrada.');
    const target = changed.id;
    await query(`INSERT INTO tenant_subscriptions(tenant_id,plan_id,status,ai_credit_override) VALUES($1,$2,$3,$4)
      ON CONFLICT(tenant_id) DO UPDATE SET plan_id=excluded.plan_id,status=excluded.status,
        ai_credit_override=excluded.ai_credit_override,updated_at=now()`, [target,data.planId,data.subscriptionStatus,data.aiCreditOverride]);
    await saveDomain(target,'SUBDOMAIN',subdomain);
    if (data.active && target !== vitazzaTenantId && !await one(
      "SELECT 1 FROM tenant_domains WHERE tenant_id=$1 AND kind='SUBDOMAIN'",[target])) {
      throw new HttpError(409,'Mantenha um subdomínio da plataforma para acessar e configurar a empresa.');
    }
    await saveDomain(target,'CUSTOM',data.customDomain);
    await query("SELECT set_config('vitazza.tenant_id',$1,true)", [target]);
    if (!id) await seedCompany(data.name,plan.max_departments !== 0);
    if (data.admin) {
      await query(`INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'ADMIN')`,
        [data.admin.name,data.admin.email.toLowerCase(),initialPassword]);
    }
    return one(`SELECT ${tenantFields} WHERE t.id=$1`, [target]);
  });
}

export async function verifyCustomDomain(id: string) {
  const entry = await one<{ host: string }>(`SELECT d.host FROM tenant_domains d JOIN tenant_subscriptions s ON s.tenant_id=d.tenant_id
    JOIN plans p ON p.id=s.plan_id WHERE d.tenant_id=$1 AND d.kind='CUSTOM' AND s.status='ACTIVE' AND p.active AND p.custom_domain`, [id]);
  if (!entry) throw new HttpError(404, 'Domínio próprio indisponível para verificação.');
  const resolver = new Resolver({ timeout: 2500, tries: 2 });
  const records = await resolver.resolveTxt('_vitazza.' + entry.host).catch(() => []);
  if (!records.some(record => record.join('') === 'vitazza-tenant=' + id))
    throw new HttpError(409, 'Registro TXT de validação ainda não encontrado.');
  const updated = await query("UPDATE tenant_domains SET verified_at=now() WHERE tenant_id=$1 AND kind='CUSTOM' AND host=$2", [id,entry.host]);
  if (!updated.rowCount) throw new HttpError(409, 'O domínio foi alterado durante a verificação.');
  return { verified: true };
}
