import type { NextFunction, Request, Response } from 'express';
import { legacyPlatformHost, platformHost } from '../shared/platformHosts.js';
import { HttpError } from './auth.js';
import { one, tenantId, vitazzaTenantId, withoutTenant, withTenant } from './db.js';

export const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const slugPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const baseDomain = () => process.env.SAAS_BASE_DOMAIN?.toLowerCase().trim();

export function platformHosts() {
  const configured = URL.parse(process.env.APP_URL ?? '')?.hostname;
  return [configured, baseDomain(), platformHost, legacyPlatformHost, 'localhost', '127.0.0.1', '[::1]']
    .filter((host): host is string => Boolean(host));
}

export function platformOrigin() {
  const configured = URL.parse(process.env.APP_URL ?? '');
  if (configured && configured.hostname !== legacyPlatformHost) return configured.origin;
  if (configured || process.env.VERCEL === '1') return 'https://' + platformHost;
  return 'http://localhost:' + (process.env.PORT || '3000');
}

export function tenantResolver(req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control','no-store');
  void (async () => {
    const raw = req.get('Host');
    if (!raw || !/^(?:[a-z0-9.-]+|\[::1\])(?::\d{1,5})?$/i.test(raw))
      throw new HttpError(400, 'Host inválido.');
    const host = URL.parse('http://' + raw)?.hostname.toLowerCase().replace(/\.$/, '');
    if (!host) throw new HttpError(400, 'Host inválido.');
    const isPlatform = platformHosts().includes(host);
    const selector = /^\/widget\//.test(req.path) ? req.query.tenant : undefined;
    if (selector !== undefined && (typeof selector !== 'string' || !slugPattern.test(selector)))
      throw new HttpError(400, 'Empresa inválida.');
    const tenant = isPlatform
      ? await one<{ id: string; slug: string }>('SELECT id,slug FROM tenants WHERE active AND slug=$1', [selector ?? 'vitazza'])
      : await one<{ id: string; slug: string }>(`SELECT t.id,t.slug FROM tenant_domains d JOIN tenants t ON t.id=d.tenant_id
          LEFT JOIN tenant_subscriptions s ON s.tenant_id=t.id LEFT JOIN plans p ON p.id=s.plan_id
          WHERE t.active AND d.host=$1 AND d.verified_at IS NOT NULL
          AND (d.kind='SUBDOMAIN' OR (s.status='ACTIVE' AND p.active AND p.custom_domain))`, [host]);
    if (!tenant || (selector && tenant.slug !== selector)) throw new HttpError(404, 'Empresa ou domínio indisponível.');
    return withTenant(tenant.id, next);
  })().catch(next);
}

export const features = {
  siteChat: 'site_chat', openaiAI: 'openai_ai', whatsappMeta: 'whatsapp_meta', orderManagement: 'order_management',
  advancedReports: 'advanced_reports', customDomain: 'custom_domain', internalDepartments: 'internal_departments',
} as const;
export type PlanFeature = keyof typeof features;

export async function getPlan() {
  return one<Record<PlanFeature, boolean> & {
    name: string; slug: string; contractActive:boolean; maxAgents: number | null; maxDepartments: number | null; maxRagDocuments: number | null;
  }>(`SELECT p.name,p.slug,p.max_agents AS "maxAgents",p.max_departments AS "maxDepartments",p.max_rag_documents AS "maxRagDocuments",
    (s.status='ACTIVE' AND p.active) AS "contractActive",
    ${Object.entries(features).map(([key, column]) => `(s.status='ACTIVE' AND p.active AND p.${column}) AS "${key}"`).join(',')}
    FROM tenant_subscriptions s JOIN plans p ON p.id=s.plan_id`);
}

export async function requirePlanFeature(feature: PlanFeature) {
  if (!(await getPlan())?.[feature]) throw new HttpError(403, 'Recurso indisponível no plano contratado.');
}

export async function checkPlanLimit(resource: 'users' | 'departments' | 'knowledge_documents') {
  const id = tenantId();
  await one('SELECT id FROM tenants WHERE id=$1 FOR NO KEY UPDATE', [id]);
  const plan = await getPlan();
  if (!plan?.contractActive) throw new HttpError(403, 'A assinatura está indisponível.');
  const key = { users: 'maxAgents', departments: 'maxDepartments', knowledge_documents: 'maxRagDocuments' } as const;
  const max = plan?.[key[resource]];
  if (max == null) return;
  const filter = resource === 'users' ? " WHERE is_active AND role IN ('AGENT','SUPERVISOR')" : '';
  const count = await one<{ total: number }>(`SELECT count(*)::int AS total FROM ${resource}${filter}`);
  if ((count?.total ?? 0) >= max) throw new HttpError(409, 'O limite contratado para este recurso foi atingido.');
}

export function legacyEnv(key: string) {
  return (!tenantId() || tenantId() === vitazzaTenantId) ? process.env[key] : undefined;
}

export async function getBranding() {
  const brand = await one<{ id: string; slug: string; name: string; logoUrl: string | null; faviconUrl: string | null;
    primaryColor: string; secondaryColor: string; privacyUrl:string|null; theme: 'light' | 'dark'; widgetPosition: 'left' | 'right'; widgetLauncherLabel: string | null }>(`SELECT id,slug,display_name AS name,
    logo_url AS "logoUrl",favicon_url AS "faviconUrl",primary_color AS "primaryColor",secondary_color AS "secondaryColor",
    widget_privacy_url AS "privacyUrl",theme, widget_position AS "widgetPosition",
    widget_launcher_label AS "widgetLauncherLabel" FROM tenants WHERE id=active_tenant_id()`);
  if (!brand) throw new HttpError(404, 'Empresa não encontrada.');
  return brand;
}

export async function isPlatformAdministrator(userId: string, permission: string) {
  if (tenantId() !== vitazzaTenantId) return false;
  return withoutTenant(async () => Boolean(await one(`SELECT 1 FROM platform_administrators a
    JOIN saas_role_permissions p ON p.role_code=a.role_code JOIN users u ON u.id=a.user_id
    WHERE a.user_id=$1 AND u.tenant_id=$2 AND u.is_active AND p.permission_code=$3`, [userId,vitazzaTenantId,permission])));
}
