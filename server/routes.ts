import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { integrationApiScopes, integrationProductsPath } from '../shared/integrationApi.js';
import { phoneNumberRegex } from '../shared/phone.js';
import { resolveMarketingPlanSlug } from '../shared/marketingPlans.js';
import { cookieToken, currentUser, HttpError, login, logout, passwordHash, requireStaff, userColumns } from './auth.js';
import { audit, getAIConfig, one, query, rows, tenantId, transaction, vitazzaTenantId, withoutTenant } from './db.js';
import * as conversations from './conversations.js';
import * as catalog from './catalog.js';
import { importContacts, previewContactImport } from './contact-import.js';
import * as operations from './operations.js';
import { channelEnabled, channels, listIntegrations, testConnection, verifyMetaSignature, sameSecret, sendWhatsApp, requestPhoneCall, listMetaTemplates, metaSettings } from './integrations.js';
import { dispatchCampaign } from './campaigns.js';
import { deliverWebhook, validateWebhookUrl, webhookEventTypes } from './webhooks.js';
import { effectiveAIConfig, openaiService } from './openai.js';
import { getAICredits, grantAICredits, setAIFallbackMessage } from './ai-credits.js';
import { aiCreditPackageCodes, aiCreditPackages, type AICreditPackageCode } from './ai-credit-packages.js';
import { ragService } from './rag.js';
import * as company from './company.js';
import * as platform from './platform.js';
import { checkPlanLimit, getBranding, getPlan, isPlatformAdministrator, legacyEnv, platformHosts, platformOrigin, requirePlanFeature, type PlanFeature } from './tenancy.js';
import type { User } from './types.js';
import { modulePermission, roleSupportsModule, workspaceModules } from '../src/moduleAccess.js';
import { enforceModuleAccess } from './module-access.js';

export const apiRouter = Router({caseSensitive:true});
const staffRoles: User['role'][] = ['ADMIN','SUPERVISOR','AGENT'];
const manager: User['role'][] = ['ADMIN','SUPERVISOR'];
const compliance: User['role'][] = ['ADMIN','SUPERVISOR','AUDITOR'];
const administrator: User['role'][] = ['ADMIN'];
const statuses = z.enum(['BOT_ACTIVE','WAITING_FOR_HUMAN','HUMAN_ACTIVE','WAITING_FOR_CUSTOMER','RESOLVED','CLOSED']);
const channel = z.enum(['WIDGET','WHATSAPP','EMAIL','API']);
const trim = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.preprocess(value => value === '' || value === null ? undefined : value, trim(max).optional());
const sourceUrl = z.preprocess(value => value === '' || value === null ? undefined : value,
  z.url({ protocol: /^https?$/ }).max(500).optional());
const productImageUrl = z.preprocess(
  value => typeof value === 'string' ? value.trim() || null : value,
  z.url({ protocol: /^https?$/ }).max(2048).refine(value => {
    const url = URL.parse(value);
    return url !== null && !url.username && !url.password;
  }, 'Informe uma URL de foto sem credenciais.').nullable().optional(),
);
const email = z.email().max(255);
const uuid = z.uuid();
const messageText = trim(8000);
const consentVersion = () => process.env.WIDGET_PRIVACY_VERSION || '1';
const widgetCookieName = () => 'vitazza_chat_' + tenantId();
const widgetCookieToken = (req: Request) => cookieToken(req,widgetCookieName());
const widgetToken = (req: Request) => req.get('X-Widget-Token') || widgetCookieToken(req);
function widgetCookieOptions() {
  const secure = process.env.COOKIE_SECURE === 'true';
  return { httpOnly:true, secure, partitioned:secure, sameSite:secure ? 'none' as const : 'lax' as const, path:'/' };
}
const json = <T>(schema: z.ZodType<T>, req: Request) => schema.parse(req.body ?? {});
const csvImportRows = z.array(z.record(z.string(), z.string().max(20_000))).min(1).max(500);

apiRouter.get('/public/plans', route(async (_req, res) => withoutTenant(async () => {
  const plans = await rows(`SELECT id,slug,name,monthly_price_cents AS "monthlyPriceCents",setup_fee_cents AS "setupFeeCents",monthly_ai_credits AS "monthlyAICredits",
    max_agents AS "maxAgents",max_departments AS "maxDepartments",site_chat AS "siteChat",openai_ai AS "openaiAI",
    whatsapp_meta AS "whatsappMeta",order_management AS "orderManagement",advanced_reports AS "advancedReports",
     custom_domain AS "customDomain",internal_departments AS "internalDepartments" FROM plans WHERE active AND slug <> 'vitazza-inicial' ORDER BY monthly_price_cents`);
  res.json(plans);
})));
apiRouter.get('/public/tenants/:slug/access', route(async (req, res) => {
  const isVitazzaRequest = tenantId() === vitazzaTenantId;
  return withoutTenant(async () => {
    const slug = String(req.params.slug).toLowerCase().trim();
    const tenant = await one<{id:string; slug:string; displayName:string; host:string|null}>(
      `SELECT t.id,t.slug,t.display_name AS "displayName",coalesce(c.host,s.host) AS host
       FROM tenants t LEFT JOIN tenant_domains s ON s.tenant_id=t.id AND s.kind='SUBDOMAIN'
         AND s.verified_at IS NOT NULL AND s.host <> ALL($2::text[])
       LEFT JOIN tenant_subscriptions sub ON sub.tenant_id=t.id AND sub.status='ACTIVE'
       LEFT JOIN plans p ON p.id=sub.plan_id AND p.active AND p.custom_domain
       LEFT JOIN tenant_domains c ON c.tenant_id=t.id AND c.kind='CUSTOM'
         AND c.verified_at IS NOT NULL AND p.id IS NOT NULL AND c.host <> ALL($2::text[])
       WHERE t.active AND t.slug=$1`, [slug, platformHosts()]);
    if (!tenant) throw new HttpError(404, 'Empresa não encontrada.');
    const usePlatformLogin = !tenant.host && tenant.id === vitazzaTenantId;
    const platformLoginUrl = usePlatformLogin && !isVitazzaRequest
      ? new URL('/login/' + encodeURIComponent(slug), platformOrigin()).href
      : null;
    res.json({ slug:tenant.slug, displayName:tenant.displayName, host:tenant.host,
      localLogin: usePlatformLogin && isVitazzaRequest, platformLoginUrl });
  });
}));
apiRouter.post('/public/leads', route(async (req, res) => withoutTenant(async () => {
  const data = json(z.object({ name: trim(160), company: trim(160), whatsapp: trim(40), email,
    planSlug: z.string().trim().max(80).optional(), extraPackage:z.enum(aiCreditPackageCodes).optional(),
    message: z.string().max(4000).default('') }).refine(value=>!(value.planSlug&&value.extraPackage),
      'Selecione um plano ou um pacote extra, não ambos.'), req);
  const planSlug=data.planSlug ? resolveMarketingPlanSlug(data.planSlug) : null;
  if(planSlug && !await one('SELECT 1 FROM plans WHERE slug=$1 AND active',[planSlug]))
    throw new HttpError(400,'Selecione um plano ativo.');
  const lead = await one(`INSERT INTO commercial_leads(name,company,whatsapp,email,plan_slug,extra_package,message)
    VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,company,created_at AS "createdAt"`,
    [data.name,data.company,data.whatsapp,data.email,planSlug,data.extraPackage ?? null,data.message]);
  res.status(201).json({ success: true, lead });
})));
apiRouter.get('/master/commercial-leads', route(async (req, res) => {
  const actor = await requireStaff(req);
  if (!await isPlatformAdministrator(actor.id, 'platform.tenants.manage')) throw new HttpError(403, 'Acesso restrito.');
  return withoutTenant(async () => res.json(await rows(`SELECT id,name,company,whatsapp,email,plan_slug AS "planSlug",
    extra_package AS "extraPackage",message,status,created_at AS "createdAt" FROM commercial_leads ORDER BY created_at DESC LIMIT 500`)));
}));
apiRouter.patch('/master/commercial-leads/:id', route(async (req,res) => {
  const actor=await requireStaff(req);
  if(!await isPlatformAdministrator(actor.id,'platform.tenants.manage'))throw new HttpError(403,'Acesso restrito.');
  return withoutTenant(async()=>{
    const id=uuid.parse(req.params.id);
    const status=json(z.object({status:z.enum(['NEW','CONTACTED','CONVERTED','ARCHIVED'])}),req).status;
    const lead=await one(`UPDATE commercial_leads SET status=$1,updated_at=now() WHERE id=$2
      RETURNING id,name,company,whatsapp,email,plan_slug AS "planSlug",extra_package AS "extraPackage",
        message,status,created_at AS "createdAt"`,[status,id]);
    if(!lead)throw new HttpError(404,'Lead não encontrado.');
    res.json(lead);
  });
}));

apiRouter.use((req, _res, next) => {
  let pathname: string;
  try { pathname = decodeURIComponent(req.path); }
  catch { return next(new HttpError(400,'Caminho inválido.')); }
  let feature: PlanFeature | undefined;
  if (/^\/deliveries(?:\/|$)/.test(pathname)) feature = 'orderManagement';
  if (/^\/(?:reports|audit-logs|workspace\/(?:analytics|monitor|funnels))(?:\/|$)/.test(pathname)) feature = 'advancedReports';
  if (/^\/(?:integrations\/whatsapp|campaign-dispatch|workspace\/(?:campaigns|templates|campaign-dispatch))(?:\/|$)/.test(pathname)) feature = 'whatsappMeta';
  if (/^\/ai\/(config|simulate)(?:\/|$)/.test(pathname)) feature = 'openaiAI';
  if (!feature) return next();
  void requirePlanFeature(feature).then(() => next(), next);
});
apiRouter.use(enforceModuleAccess);

apiRouter.get('/channel-status',route(async(req,res)=>{
  const actor = await requireStaff(req,manager);
  const sections = await conversations.agentDepartments(actor);
  const integrations = await listIntegrations();
  const configured = {
    WHATSAPP:integrations.some(item=>item.channel==='whatsapp' && item.available && item.configured),
    MESSENGER:Boolean(legacyEnv('MESSENGER_PAGE_TOKEN')), INSTAGRAM:Boolean(legacyEnv('INSTAGRAM_ACCESS_TOKEN')),
    TELEGRAM:Boolean(legacyEnv('TELEGRAM_BOT_TOKEN')), EMAIL:Boolean(legacyEnv('SMTP_URL')),
    WIDGET:Boolean((await getPlan())?.siteChat),
  };
  const db = await rows<{channel:string;enabled:boolean;lastCheckOk:boolean|null}>(
    'SELECT channel,enabled,last_check_ok AS "lastCheckOk" FROM channel_connections');
  const counts = await rows<{channel:string;active:number;total:number}>(`SELECT channel,count(*) FILTER(WHERE status NOT IN ('RESOLVED','CLOSED'))::int active,count(*)::int total
    FROM conversations WHERE $1::text[] IS NULL OR department=ANY($1) GROUP BY channel`, [sections]);
  res.json(Object.entries(configured).map(([name,isConfigured])=>{
    const state = db.find(row=>row.channel===name.toLowerCase());
    const provider = integrations.find(item=>item.channel===name.toLowerCase());
    const count = counts.find(row=>row.channel===name);
    const enabled = provider?.enabled ?? state?.enabled ?? false;
    return { channel:name,enabled,configured:isConfigured,
      connected:isConfigured && enabled && (provider?.testOk ?? state?.lastCheckOk ?? name==='WIDGET'),
      active:count?.active ?? 0,total:count?.total ?? 0 };
  }));
}));
apiRouter.get('/account',route(async(req,res)=>{
  await requireStaff(req);
  const brand = await getBranding();
  res.json({name:brand.name,id:brand.id,canSwitch:false});
}));
apiRouter.get('/webhooks',route(async(req,res)=>{await requirePermission(req,'integrations.read');res.json(await rows(`SELECT id,name,url,events,enabled,created_at AS "createdAt",updated_at AS "updatedAt" FROM outbound_webhooks ORDER BY created_at DESC`));}));
apiRouter.get('/webhooks/events',route(async(req,res)=>{await requirePermission(req,'integrations.read');res.json(await rows(`SELECT id,webhook_id AS "webhookId",event_type AS "eventType",status,response_code AS "responseCode",error,attempts,created_at AS "createdAt",delivered_at AS "deliveredAt" FROM webhook_events ORDER BY created_at DESC LIMIT 200`));}));
apiRouter.post('/webhooks',route(async(req,res)=>{
  const actor=await requirePermission(req,'integrations.write');
  const data=json(z.object({name:trim(120),url:z.url({protocol:/^https$/}),secret:trim(200),
    events:z.array(z.union([z.enum(webhookEventTypes),z.literal('*')])).min(1).max(30)}),req);
  const url=await validateWebhookUrl(data.url);
  const row=await one(`INSERT INTO outbound_webhooks(name,url,secret,events,created_by) VALUES($1,$2,$3,$4,$5)
    RETURNING id,name,url,events,enabled,created_at AS "createdAt"`,[data.name,url.toString(),data.secret,data.events,actor.id]);
  await audit('WEBHOOK_CREATED','WEBHOOK',actor,row?.id);
  res.status(201).json(row);
}));
apiRouter.patch('/webhooks/:id',route(async(req,res)=>{
  const actor=await requirePermission(req,'integrations.write');
  const id=uuid.parse(req.params.id);
  const data=json(z.object({name:trim(120).optional(),url:z.url({protocol:/^https$/}).optional(),secret:trim(200).optional(),
    events:z.array(z.union([z.enum(webhookEventTypes),z.literal('*')])).max(30).optional(),enabled:z.boolean().optional()})
    .refine(value=>Object.keys(value).length>0,'Informe ao menos um campo para atualizar.'),req);
  const url=data.url ? (await validateWebhookUrl(data.url)).toString() : null;
  const updated=await one(`UPDATE outbound_webhooks SET name=coalesce($1,name),url=coalesce($2,url),secret=coalesce($3,secret),
    events=coalesce($4,events),enabled=coalesce($5,enabled),updated_at=now() WHERE id=$6
    RETURNING id,name,url,events,enabled,updated_at AS "updatedAt"`,
    [data.name ?? null,url,data.secret ?? null,data.events ?? null,data.enabled ?? null,id]);
  if(!updated)throw new HttpError(404,'Webhook não encontrado.');
  await audit('WEBHOOK_UPDATED','WEBHOOK',actor,id,{enabled:data.enabled});
  res.json(updated);
}));
apiRouter.delete('/webhooks/:id',route(async(req,res)=>{
  const actor=await requirePermission(req,'integrations.write');
  const id=uuid.parse(req.params.id);
  if(!(await query('DELETE FROM outbound_webhooks WHERE id=$1',[id])).rowCount)throw new HttpError(404,'Webhook não encontrado.');
  await audit('WEBHOOK_DELETED','WEBHOOK',actor,id);
  res.json({success:true});
}));
apiRouter.post('/webhooks/:id/test',route(async(req,res)=>{
  const actor=await requirePermission(req,'integrations.write');
  const id=uuid.parse(req.params.id);
  if(!await one('SELECT id FROM outbound_webhooks WHERE id=$1 AND enabled',[id]))throw new HttpError(404,'Webhook indisponível.');
  const event=await one<{id:string}>(`INSERT INTO webhook_events(webhook_id,event_type,payload,status)
    VALUES($1,'test',jsonb_build_object('test',true),'PENDING') RETURNING id`,[id]);
  const result=await deliverWebhook(event!.id);
  await audit('WEBHOOK_TESTED','WEBHOOK',actor,id,{status:result.status,responseCode:result.responseCode});
  res.json(result);
}));
apiRouter.post(['/api-keys','/workspace/api-keys'],route(async (req,res) => {
  const actor = await requirePermission(req,'integrations.write');
  const data = json(z.object({
    label:trim(100),
    scopes:z.array(z.enum(integrationApiScopes,{error:'Escopo não disponível. Use products.read.'})).min(1),
    expiresAt:z.iso.datetime().optional(),
  }),req);
  const token = 'vza_' + randomBytes(32).toString('base64url');
  const row = await one(`INSERT INTO integration_api_keys(label,token_hash,token_prefix,scopes,expires_at,created_by)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id,label,token_prefix AS "tokenPrefix",scopes,
    expires_at AS "expiresAt",created_at AS "createdAt"`,
  [data.label,createHash('sha256').update(token).digest('hex'),token.slice(0,10),data.scopes,data.expiresAt ?? null,actor.id]);
  await audit('API_KEY_CREATED','API_KEY',actor,row?.id,{scopes:data.scopes});
  res.status(201).json({...row,token});
}));
apiRouter.get('/api-keys',route(async(req,res)=>{await requirePermission(req,'integrations.read');res.json(await rows(`SELECT id,label,token_prefix AS "tokenPrefix",scopes,expires_at AS "expiresAt",revoked_at AS "revokedAt",created_at AS "createdAt" FROM integration_api_keys ORDER BY created_at DESC`));}));
apiRouter.delete('/api-keys/:id',route(async(req,res)=>{const actor=await requirePermission(req,'integrations.write');const id=uuid.parse(req.params.id);const result=await query(`UPDATE integration_api_keys SET revoked_at=coalesce(revoked_at,now()) WHERE id=$1`,[id]);if(!result.rowCount)throw new HttpError(404,'Chave não encontrada.');await audit('API_KEY_REVOKED','API_KEY',actor,id);res.json({success:true});}));
apiRouter.get('/agents/gallery',route(async(req,res)=>{await requireStaff(req);res.json(await rows(`SELECT id,name,description,configuration,enabled,updated_at AS "updatedAt" FROM agent_gallery ORDER BY name`));}));
apiRouter.post('/agents/gallery/:id/enable',route(async(req,res)=>{const actor=await requirePermission(req,'company.write');const id=uuid.parse(req.params.id);const enabled=json(z.object({enabled:z.boolean()}),req).enabled;const row=await one(`UPDATE agent_gallery SET enabled=$1,updated_at=now() WHERE id=$2 RETURNING id,name,enabled`,[enabled,id]);if(!row)throw new HttpError(404,'Agente não encontrado.');await audit('AGENT_GALLERY_UPDATED','AGENT',actor,id,{enabled});res.json(row);}));
apiRouter.get('/api/docs',route(async (req,res) => {
  await requireStaff(req);
  res.json({
    baseUrl:'/api/v1',
    authentication:'Use cookie de sessão nas rotas da equipe e Bearer na rota de integração.',
    integrationScopes:integrationApiScopes,
    endpoints:[
      {method:'GET',path:'/health'},{method:'GET',path:'/conversations'},
      {method:'POST',path:'/conversations/:id/messages'},{method:'GET',path:'/products'},
      {method:'POST',path:'/knowledge/search'},
      {method:'GET',path:integrationProductsPath,authentication:'Bearer',scope:integrationApiScopes[0]},
    ],
  });
}));
apiRouter.get(integrationProductsPath,route(async (req,res) => {
  const bearer = /^Bearer\s+(vza_[A-Za-z0-9_-]+)$/i.exec(req.get('Authorization') ?? '')?.[1];
  if (!bearer) throw new HttpError(401,'Informe um token de integração no cabeçalho Authorization: Bearer.');
  const tenant = tenantId();
  const hash = createHash('sha256').update(bearer).digest('hex');
  const key = await one<{id:string;scopes:string[]}>(`SELECT id,scopes FROM integration_api_keys
    WHERE tenant_id=$1 AND token_hash=$2 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`,[tenant,hash]);
  if (!key) throw new HttpError(403,'Token de integração inválido, expirado ou revogado.');
  const [scope] = integrationApiScopes;
  if (!key.scopes.includes(scope)) throw new HttpError(403,'O token não possui o escopo products.read.');
  const products = await rows(`SELECT sku,name,description,material,capacity,dimensions FROM products
    WHERE tenant_id=$1 AND is_active ORDER BY name LIMIT 500`,[tenant]);
  await audit('API_KEY_USED','API_KEY',undefined,key.id,{scope});
  res.json(products);
}));
apiRouter.use('/integration-api', (_req,res) => {
  res.status(404).json({error:'Recurso da API de integração não disponível. Consulte a documentação.'});
});

// Operational modules share a strict table allowlist. Every write is scoped to
// managers and emits an audit event; clients never choose SQL identifiers.
const moduleTables = {
  wallets: ['contact_wallets', 'name'], tags: ['contact_tags', 'name'], replies: ['quick_replies', 'title'],
  templates: ['whatsapp_templates', 'name'], automations: ['automation_rules', 'name'],
} as const;
apiRouter.get('/workspace/:module', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  const moduleName = req.params.module;
  if (moduleName === 'contacts') {
    const sectors = await conversations.agentDepartments(actor);
    const contacts = await rows(`SELECT c.id,c.name,c.email,c.phone,c.blocked_at AS "blockedAt",c.created_at AS "createdAt",
      coalesce((SELECT json_agg(json_build_object('id',w.id,'name',w.name)) FROM contact_wallet_members m JOIN contact_wallets w ON w.id=m.wallet_id WHERE m.contact_id=c.id),'[]') wallets,
      coalesce((SELECT json_agg(json_build_object('id',t.id,'name',t.name,'color',t.color)) FROM contact_tag_links l JOIN contact_tags t ON t.id=l.tag_id WHERE l.contact_id=c.id),'[]') tags
      FROM contacts c WHERE $1::text[] IS NULL OR EXISTS (SELECT 1 FROM conversations v WHERE v.contact_id=c.id AND v.department=ANY($1))
      ORDER BY c.created_at DESC LIMIT 500`, [sectors]);
    const sensitive = await can(actor,'contacts.read_sensitive');
    return res.json(contacts.map(c => sensitive ? c : { ...c, email: c.email ? '••••••' : null, phone: c.phone ? '••••••' : null }));
  }
  if (moduleName === 'tickets') return res.json(await rows(`SELECT t.*, 'conv-'||c.id AS "conversationId", p.name AS "contactName"
    FROM conversation_tickets t JOIN conversations c ON c.id=t.conversation_id LEFT JOIN contacts p ON p.id=c.contact_id
    WHERE $1::text[] IS NULL OR t.department=ANY($1) ORDER BY t.updated_at DESC LIMIT 500`, [await conversations.agentDepartments(actor)]));
  if (moduleName === 'calls') return res.json(await rows(`SELECT p.* FROM phone_calls p
    WHERE $1::text[] IS NULL OR EXISTS(SELECT 1 FROM conversations c WHERE c.id=p.conversation_id AND c.department=ANY($1))
    ORDER BY p.created_at DESC LIMIT 200`, [await conversations.agentDepartments(actor)]));
  if (['webhooks','webhook-events','api-keys'].includes(moduleName)) await requirePermission(req,'integrations.read');
  if (['funnels','monitor','analytics'].includes(moduleName)) await requireStaff(req,manager);
  if (moduleName === 'webhooks') return res.json(await rows(`SELECT id,name,url,events,enabled,created_at AS "createdAt" FROM outbound_webhooks ORDER BY created_at DESC`));
  if (moduleName === 'webhook-events') return res.json(await rows(`SELECT id,webhook_id AS "webhookId",event_type AS "eventType",status,response_code AS "responseCode",error,attempts,created_at AS "createdAt" FROM webhook_events ORDER BY created_at DESC LIMIT 200`));
  if (moduleName === 'api-keys') return res.json(await rows(`SELECT id,label,token_prefix AS "tokenPrefix",scopes,expires_at AS "expiresAt",revoked_at AS "revokedAt",created_at AS "createdAt" FROM integration_api_keys ORDER BY created_at DESC`));
  if (moduleName === 'agents') return res.json(await rows(`SELECT id,name,description,configuration,enabled FROM agent_gallery ORDER BY name`));
  if (moduleName === 'campaigns') return res.json(await rows(`SELECT c.*,count(d.id)::int AS recipients,count(d.id) FILTER(WHERE d.status='SENT')::int AS sent,count(d.id) FILTER(WHERE d.status='FAILED')::int AS failed FROM whatsapp_campaigns c LEFT JOIN campaign_deliveries d ON d.campaign_id=c.id GROUP BY c.id ORDER BY c.created_at DESC`));
  if (moduleName === 'skills') return res.json(await rows(`SELECT s.user_id AS "userId",u.name,s.skill FROM operator_skills s JOIN users u ON u.id=s.user_id ORDER BY u.name,s.skill`));
  const table = moduleTables[moduleName as keyof typeof moduleTables];
  if (table) return res.json(await rows(`SELECT * FROM ${table[0]} ORDER BY ${table[1]}`));
  if (moduleName === 'funnels') return res.json(await rows(`SELECT status,count(*)::int AS count FROM conversations GROUP BY status ORDER BY status`));
  if (moduleName === 'monitor') return res.json(await rows(`SELECT department,status,count(*)::int AS count FROM conversations WHERE status IN ('WAITING_FOR_HUMAN','HUMAN_ACTIVE','WAITING_FOR_CUSTOMER') GROUP BY department,status ORDER BY department,status`));
  if (moduleName === 'analytics') return res.json(await rows(`SELECT rating,count(*)::int AS count FROM customer_feedback GROUP BY rating ORDER BY rating`));
  throw new HttpError(404, 'Módulo não encontrado.');
}));
apiRouter.post('/workspace/:module', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const moduleName = req.params.module;
  if (moduleName === 'contacts') {
    const data = json(z.object({ name: trim(255), email: z.email().max(255).optional(), phone: z.string().max(50).optional() }), req);
    const row = await one(`INSERT INTO contacts(name,email,phone) VALUES($1,$2,$3) RETURNING id,name,email,phone,created_at AS "createdAt"`, [data.name, data.email || null, data.phone || null]);
    await audit('CONTACT_CREATED', 'CONTACT', actor, row?.id); return res.status(201).json(row);
  }
  if (moduleName === 'tickets') {
    const data = json(z.object({ conversationId: uuid, title: trim(255), description: z.string().max(8000).default(''), priority: z.enum(['LOW','NORMAL','HIGH','URGENT']).default('NORMAL'), department: trim(100), assignedUserId: uuid.nullish() }), req);
    const row = await transaction(async () => { const c = await conversations.getConversation(data.conversationId); if (actor.role === 'AGENT' && c.department !== actor.department && c.assignedUserId !== actor.id) throw new HttpError(403,'Conversa fora da sua fila.'); const t = await one(`INSERT INTO conversation_tickets(conversation_id,title,description,priority,department,assigned_user_id,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [c.id.replace('conv-',''),data.title,data.description,data.priority,data.department,data.assignedUserId || null,actor.id]); await query(`INSERT INTO ticket_events(ticket_id,actor_id,event_type) VALUES($1,$2,'CREATED')`,[t?.id,actor.id]); await audit('TICKET_CREATED','TICKET',actor,t?.id); return t; }); return res.status(201).json(row);
  }
  if (moduleName === 'calls') { const data=json(z.object({conversationId:z.string().optional(),contactId:uuid.nullish(),phone:z.string().regex(phoneNumberRegex),direction:z.enum(['INBOUND','OUTBOUND']).default('OUTBOUND')}),req); const saved=await one<{id:string}>(`INSERT INTO phone_calls(conversation_id,contact_id,direction,status,created_by) VALUES($1,$2,$3,'REQUESTED',$4) RETURNING id`,[data.conversationId?.replace(/^conv-/,'')||null,data.contactId||null,data.direction,actor.id]); await audit('CALL_REQUESTED','PHONE_CALL',actor,saved?.id); try { const result=await requestPhoneCall(data.phone,data.direction); const call=await one(`UPDATE phone_calls SET status=$2,provider_call_id=$3,started_at=now() WHERE id=$1 RETURNING *`,[saved?.id,result.status||'QUEUED',result.id]); return res.status(201).json(call); } catch(error) { await query(`UPDATE phone_calls SET status='FAILED',details=$2 WHERE id=$1`,[saved?.id,{error:error instanceof Error?error.message:'Falha'}]); throw error; } }
  if (moduleName === 'webhooks') {
    const data=json(z.object({name:trim(120),url:z.url({protocol:/^https$/}),secret:trim(200),
        events:z.array(z.union([z.enum(webhookEventTypes),z.literal('*')])).min(1).max(30)}),req);
    const url=await validateWebhookUrl(data.url);
    const row=await one(`INSERT INTO outbound_webhooks(name,url,secret,events,created_by)
      VALUES($1,$2,$3,$4,$5) RETURNING id,name,url,events,enabled`,[data.name,url.toString(),data.secret,data.events,actor.id]);
    await audit('WEBHOOK_CREATED','WEBHOOK',actor,row?.id);
    return res.status(201).json(row);
  }
  if (moduleName === 'skills') { const d=json(z.object({userId:uuid,skill:trim(80)}),req); const row=await one(`INSERT INTO operator_skills(user_id,skill) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING *`,[d.userId,d.skill]); await audit('OPERATOR_SKILL_ADDED','USER',actor,d.userId,{skill:d.skill}); return res.status(201).json(row||{...d}); }
  if (moduleName === 'campaigns') {
    const data = json(z.object({ name:trim(120), templateId:uuid.nullish(), walletId:uuid.nullish(), tagId:uuid.nullish(),
      scheduledAt:z.iso.datetime().optional() }), req);
    if (data.scheduledAt && Date.parse(data.scheduledAt) <= Date.now()) throw new HttpError(400,'Agende a campanha para um horário futuro.');
    if (data.templateId && !await one('SELECT id FROM whatsapp_templates WHERE id=$1 AND provider_status=$2',[data.templateId,'APPROVED']))
      throw new HttpError(409,'Selecione um template aprovado pela Meta.');
    if (data.scheduledAt && !data.templateId) throw new HttpError(400,'Selecione um template aprovado para agendar.');
    const row = await one(`INSERT INTO whatsapp_campaigns(name,template_id,segment,scheduled_at,status,created_by)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,template_id AS "templateId",segment,scheduled_at AS "scheduledAt",status,created_at AS "createdAt"`,
      [data.name,data.templateId ?? null,{walletId:data.walletId ?? null,tagId:data.tagId ?? null},
        data.scheduledAt ?? null,data.scheduledAt ? 'SCHEDULED' : 'DRAFT',actor.id]);
    await audit('CAMPAIGN_CREATED','CAMPAIGN',actor,row?.id);
    return res.status(201).json(row);
  }
  if (moduleName === 'automations') {
    const data=json(z.object({name:trim(120),keyword:trim(120),departmentId:uuid,enabled:z.boolean().default(false)}),req);
    const department=await one<{name:string;customerVisible:boolean}>(
      'SELECT name,customer_visible AS "customerVisible" FROM departments WHERE id=$1',[data.departmentId]);
    if(!department)throw new HttpError(400,'Selecione um setor existente.');
    if(!department.customerVisible)await requirePlanFeature('internalDepartments');
    const row=await one(`INSERT INTO automation_rules(name,trigger_type,conditions,actions,enabled)
      VALUES($1,'MESSAGE_RECEIVED',$2,$3,$4) RETURNING id,name,trigger_type AS "triggerType",conditions,actions,enabled,updated_at AS "updatedAt"`,
      [data.name,{keyword:data.keyword},{type:'HANDOFF_TO_DEPARTMENT',departmentId:data.departmentId},data.enabled]);
    await audit('AUTOMATION_RULE_CREATED','AUTOMATION',actor,row?.id,{department:department.name,enabled:data.enabled});
    return res.status(201).json(row);
  }
  const table=moduleTables[moduleName as keyof typeof moduleTables]; if(table){ const data=json(z.object({name:trim(120),color:z.string().regex(/^#[0-9a-f]{6}$/i).optional(),content:z.string().max(8000).optional(),body:z.string().max(8000).optional(),language:z.string().max(20).optional(),category:z.string().max(40).optional(),triggerType:z.string().max(80).optional(),conditions:z.record(z.string(),z.unknown()).optional(),actions:z.record(z.string(),z.unknown()).optional()}),req); let row; if(moduleName==='wallets') row=await one('INSERT INTO contact_wallets(name) VALUES($1) RETURNING *',[data.name]); else if(moduleName==='tags') row=await one('INSERT INTO contact_tags(name,color) VALUES($1,$2) RETURNING *',[data.name,data.color||'#176548']); else if(moduleName==='replies') row=await one('INSERT INTO quick_replies(title,content) VALUES($1,$2) RETURNING *',[data.name,data.content||'']); else if(moduleName==='templates') row=await one('INSERT INTO whatsapp_templates(name,language,category,body) VALUES($1,$2,$3,$4) RETURNING *',[data.name,data.language||'pt_BR',data.category||'UTILITY',data.body||'']); else if(moduleName==='automations') row=await one('INSERT INTO automation_rules(name,trigger_type,conditions,actions) VALUES($1,$2,$3,$4) RETURNING *',[data.name,data.triggerType||'MANUAL',data.conditions||{},data.actions||{}]); await audit('WORKSPACE_RECORD_CREATED',moduleName.toUpperCase(),actor,row?.id); return res.status(201).json(row); }
  throw new HttpError(404,'Módulo não encontrado.');
}));
apiRouter.post('/workspace/contacts/import/preview', route(async (req,res) => {
  await requireStaff(req,manager);
  res.json(await previewContactImport(json(csvImportRows,req)));
}));
apiRouter.post('/workspace/contacts/import', route(async (req,res) => {
  const actor=await requireStaff(req,manager);
  res.json(await importContacts(actor,json(csvImportRows,req)));
}));
apiRouter.patch('/workspace/:module/:id', route(async (req,res)=>{
 const actor=await requireStaff(req,manager); const id=uuid.parse(req.params.id); const moduleName=req.params.module;
 if(moduleName==='contacts'){
   const d=json(z.object({name:trim(255).optional(),email:z.email().max(255).nullable().optional(),phone:z.string().max(50).nullable().optional(),blocked:z.boolean().optional()}),req);
   if(Object.keys(d).length===0)throw new HttpError(400,'Informe ao menos um campo para atualizar.');
   const r=await one(`UPDATE contacts SET
     name=CASE WHEN $1 THEN $2 ELSE name END,
     email=CASE WHEN $3 THEN $4 ELSE email END,
     phone=CASE WHEN $5 THEN $6 ELSE phone END,
     blocked_at=CASE WHEN $7 THEN CASE WHEN $8 THEN coalesce(blocked_at,now()) ELSE NULL END ELSE blocked_at END
     WHERE id=$9 RETURNING id,name,email,phone,blocked_at AS "blockedAt"`,
     ['name' in d,d.name,'email' in d,d.email,'phone' in d,d.phone,'blocked' in d,d.blocked ?? false,id]);
   if(!r)throw new HttpError(404,'Contato não encontrado.');
   await audit(d.blocked?'CONTACT_BLOCKED':'CONTACT_UPDATED','CONTACT',actor,id);
   return res.json(r);
 }
 if(moduleName==='tickets'){ const d=json(z.object({status:z.enum(['OPEN','IN_PROGRESS','RESOLVED','CLOSED']).optional(),priority:z.enum(['LOW','NORMAL','HIGH','URGENT']).optional(),department:trim(100).optional(),assignedUserId:uuid.nullish().optional(),dispositionId:uuid.nullish().optional()}),req); const r=await one(`UPDATE conversation_tickets SET status=coalesce($1,status),priority=coalesce($2,priority),department=coalesce($3,department),assigned_user_id=coalesce($4,assigned_user_id),disposition_id=coalesce($5,disposition_id),updated_at=now() WHERE id=$6 RETURNING *`,[d.status,d.priority,d.department,d.assignedUserId,d.dispositionId,id]); if(!r)throw new HttpError(404,'Ticket não encontrado.'); await query('INSERT INTO ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,$3,$4)',[id,actor.id,'UPDATED',d]); await audit('TICKET_UPDATED','TICKET',actor,id,d); return res.json(r); }
 if(moduleName==='automations'){
   const data=json(z.object({name:trim(120),keyword:trim(120),departmentId:uuid,enabled:z.boolean()}),req);
   const department=await one<{name:string;customerVisible:boolean}>(
     'SELECT name,customer_visible AS "customerVisible" FROM departments WHERE id=$1',[data.departmentId]);
   if(!department)throw new HttpError(400,'Selecione um setor existente.');
   if(!department.customerVisible)await requirePlanFeature('internalDepartments');
   const row=await one(`UPDATE automation_rules SET name=$1,trigger_type='MESSAGE_RECEIVED',conditions=$2,actions=$3,
     enabled=$4,updated_at=now() WHERE id=$5
     RETURNING id,name,trigger_type AS "triggerType",conditions,actions,enabled,updated_at AS "updatedAt"`,
     [data.name,{keyword:data.keyword},{type:'HANDOFF_TO_DEPARTMENT',departmentId:data.departmentId},data.enabled,id]);
   if(!row)throw new HttpError(404,'Regra não encontrada.');
   await audit('AUTOMATION_RULE_UPDATED','AUTOMATION',actor,id,{department:department.name,enabled:data.enabled});
   return res.json(row);
 }
 throw new HttpError(400,'Este módulo não permite edição por esta rota.');
}));
apiRouter.delete('/workspace/:module/:id', route(async (req,res)=>{ const actor=await requireStaff(req,manager); const id=uuid.parse(req.params.id); const moduleName=req.params.module; const config={wallets:'contact_wallets',tags:'contact_tags',replies:'quick_replies',templates:'whatsapp_templates',automations:'automation_rules',campaigns:'whatsapp_campaigns'} as const; const table=config[moduleName as keyof typeof config]; if(!table)throw new HttpError(400,'Este módulo não permite exclusão.'); const removed=await query(`DELETE FROM ${table} WHERE id=$1`,[id]); if(!removed.rowCount)throw new HttpError(404,'Registro não encontrado.'); await audit('WORKSPACE_RECORD_DELETED',moduleName.toUpperCase(),actor,id); res.json({success:true}); }));
apiRouter.post('/workspace/contacts/:id/relations',route(async(req,res)=>{
  const actor=await requireStaff(req,manager);
  const contactId=uuid.parse(req.params.id);
  const d=json(z.object({
    walletIds:z.array(uuid).max(500).optional(),tagIds:z.array(uuid).max(500).optional(),
    walletId:uuid.nullish().optional(),tagId:uuid.nullish().optional(),
  }),req);
  const walletIds=d.walletIds ?? (d.walletId ? [d.walletId] : undefined);
  const tagIds=d.tagIds ?? (d.tagId ? [d.tagId] : undefined);
  await transaction(async()=>{
    if(!await one('SELECT id FROM contacts WHERE id=$1',[contactId]))throw new HttpError(404,'Contato não encontrado.');
    if(walletIds){
      const valid=await one<{count:number}>(`SELECT count(*)::int AS count FROM contact_wallets WHERE id=ANY($1::uuid[])`,[walletIds]);
      if(valid?.count!==new Set(walletIds).size)throw new HttpError(400,'Uma ou mais carteiras não existem.');
      await query('DELETE FROM contact_wallet_members WHERE contact_id=$1',[contactId]);
      if(walletIds.length)await query('INSERT INTO contact_wallet_members(contact_id,wallet_id) SELECT $1,unnest($2::uuid[]) ON CONFLICT DO NOTHING',[contactId,walletIds]);
    }
    if(tagIds){
      const valid=await one<{count:number}>(`SELECT count(*)::int AS count FROM contact_tags WHERE id=ANY($1::uuid[])`,[tagIds]);
      if(valid?.count!==new Set(tagIds).size)throw new HttpError(400,'Uma ou mais etiquetas não existem.');
      await query('DELETE FROM contact_tag_links WHERE contact_id=$1',[contactId]);
      if(tagIds.length)await query('INSERT INTO contact_tag_links(contact_id,tag_id) SELECT $1,unnest($2::uuid[]) ON CONFLICT DO NOTHING',[contactId,tagIds]);
    }
    await audit('CONTACT_UPDATED','CONTACT',actor,contactId,{walletIds,tagIds});
  });
  res.json({success:true});
}));
apiRouter.post('/workspace/campaigns/:id/dispatch',route(async(req,res)=>{const actor=await requireStaff(req,manager);res.json(await dispatchCampaign(uuid.parse(req.params.id),actor));}));
apiRouter.post('/workspace/templates/sync',route(async(req,res)=>{const actor=await requireStaff(req,manager);const result=await listMetaTemplates();let synced=0;for(const item of result.data){const body=item.components.find(component=>component.type==='BODY')?.text||item.name;await query(`INSERT INTO whatsapp_templates(name,language,category,provider_status,body) VALUES($1,$2,$3,$4,$5) ON CONFLICT(tenant_id,name) DO UPDATE SET language=excluded.language,category=excluded.category,provider_status=excluded.provider_status,body=excluded.body,updated_at=now()`,[item.name,item.language,item.category,item.status,body]);synced++;}await audit('WHATSAPP_TEMPLATES_SYNCED','INTEGRATION',actor,undefined,{count:synced});res.json({synced});}));
apiRouter.post('/workspace/campaign-dispatch',route(async(req,res)=>{const actor=await requireStaff(req,manager);const id=uuid.parse(json(z.object({campaignId:uuid}),req).campaignId);res.json(await dispatchCampaign(id,actor));}));
apiRouter.patch('/workspace/campaigns/:id/template',route(async(req,res)=>{
  const actor=await requireStaff(req,manager);
  const campaignId=uuid.parse(req.params.id);
  const data=json(z.object({templateId:uuid,segment:z.record(z.string(),z.unknown()).optional(),
    scheduledAt:z.iso.datetime().nullable().optional()}),req);
  if(data.scheduledAt && Date.parse(data.scheduledAt)<=Date.now())throw new HttpError(400,'Agende a campanha para um horário futuro.');
  if(!await one('SELECT id FROM whatsapp_templates WHERE id=$1 AND provider_status=$2',[data.templateId,'APPROVED']))
    throw new HttpError(409,'Selecione um template aprovado.');
  const row=await one(`UPDATE whatsapp_campaigns SET template_id=$1,segment=coalesce($2,segment),
    scheduled_at=$3,status=CASE WHEN $3::timestamptz IS NULL THEN 'DRAFT' ELSE 'SCHEDULED' END,updated_at=now()
    WHERE id=$4 AND status<>'RUNNING' RETURNING *`,
    [data.templateId,data.segment ? JSON.stringify(data.segment):null,data.scheduledAt ?? null,campaignId]);
  if(!row)throw new HttpError(404,'Campanha indisponível para edição.');
  await audit('CAMPAIGN_CONFIGURED','CAMPAIGN',actor,campaignId,{scheduledAt:data.scheduledAt ?? null});
  res.json(row);
}));
apiRouter.post('/campaign-dispatch',route(async(req,res)=>{const actor=await requireStaff(req,manager);const id=uuid.parse(json(z.object({campaignId:uuid}),req).campaignId);res.json(await dispatchCampaign(id,actor));}));
async function requirePermission(req: Request, permission: string) {
  const actor = await requireStaff(req);
  await audit('PERMISSION_CHECK', 'AUTHORIZATION', actor, undefined, { permission, method: req.method, path: req.path });
  const allowed = await one<{ allowed: boolean }>(`SELECT coalesce((permissions->>$1)::boolean,false) AS allowed FROM company_roles WHERE role=$2`,[permission,actor.role]);
  if (!allowed?.allowed) throw new HttpError(403,'Seu perfil não possui esta permissão.');
  return actor;
}
async function conversationActor(req: Request) {
  return requireStaff(req, staffRoles);
}
async function can(actor: User, permission: string) {
  const row = await one<{ allowed:boolean }>('SELECT coalesce((permissions->>$1)::boolean,false) allowed FROM company_roles WHERE role=$2',[permission,actor.role]);
  return Boolean(row?.allowed);
}
function redactConversation<T extends { contactEmail?: string; contactPhone?: string }>(value:T, sensitive:boolean):T {
  if (sensitive) return value;
  return { ...value, contactEmail: value.contactEmail ? '••••••••' : undefined, contactPhone: value.contactPhone ? '••••••••' : undefined };
}

function route(handler: (req: Request, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, next: (error?: unknown) => void) => {
    Promise.resolve().then(() => handler(req, res)).catch(next);
  };
}

function limited(max: number, intervalMs: number) {
  const attempts = new Map<string, { until: number; count: number }>();
  const cleanup = setInterval(() => {
    for (const [key, value] of attempts) if (value.until <= Date.now()) attempts.delete(key);
  }, intervalMs);
  cleanup.unref();
  return (req: Request, res: Response, next: () => void) => {
    const key = (tenantId() ?? '') + ':' + (req.ip ?? 'unknown');
    const now = Date.now();
    const previous = attempts.get(key);
    const current = previous && previous.until > now ? previous : { until: now + intervalMs, count: 0 };
    if (++current.count > max) {
      res.set('Retry-After', String(Math.ceil((current.until - now) / 1000))).status(429).json({ error: 'Muitas solicitações. Aguarde e tente novamente.' });
      return;
    }
    attempts.set(key, current);
    next();
  };
}

const widgetLimit = limited(90, 60_000);
apiRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const fetchSite = req.get('Sec-Fetch-Site');
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && fetchSite && !['same-origin','none'].includes(fetchSite))
    return res.status(403).json({ error: 'Origem inválida.' });
  next();
});

apiRouter.get('/health', route(async (_req, res) => {
  const config = await effectiveAIConfig();
  res.json({ status: 'healthy', database: 'connected', aiModel: config.model,
    aiStatus: !config.enabled || !(await getPlan())?.openaiAI ? 'DISABLED' : process.env.OPENAI_API_KEY ? 'CONFIGURED' : 'MISSING_KEY',
    timestamp: new Date().toISOString() });
}));
apiRouter.post('/auth/login', limited(15, 60_000), route(async (req, res) => {
  const data = json(z.object({ email, password: z.string().min(1).max(256) }), req);
  const user = await login(data.email, data.password, res);
  res.json({ user: await staffProfile(user) });
}));
apiRouter.get('/auth/me', route(async (req, res) => {
  res.json(await staffProfile(await requireStaff(req)));
}));
async function staffProfile(actor:User) {
  const roles = await one<{permissions:Record<string,boolean>}>('SELECT permissions FROM company_roles WHERE role=$1',[actor.role]);
  return { ...actor, permissions:roles?.permissions, platformAdmin:await isPlatformAdministrator(actor.id,'platform.tenants.manage') };
}
apiRouter.post('/auth/logout', route(async (req, res) => {
  const user = await currentUser(req);
  if (user) await audit('USER_LOGOUT', 'AUTH', user, user.id);
  await logout(req, res);
  res.json({ success: true });
}));
apiRouter.get('/auth/users', route(async (req, res) => {
  await requireStaff(req);
  res.json(await rows<User>(`SELECT ${userColumns}, EXISTS(SELECT 1 FROM staff_sessions s WHERE s.user_id=u.id AND s.expires_at>now()
    AND s.last_seen_at>now()-interval '5 minutes') AS "isOnline"
    FROM users u WHERE is_active ORDER BY name`));
}));
apiRouter.post('/auth/users', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const data = json(staffInput.extend({ password: z.string().min(12).max(256) }), req);
  const hash = await passwordHash(data.password);
  const role = data.role === 'MANAGER' ? 'SUPERVISOR' : data.role;
  const user = await transaction(async () => {
    if (role === 'AGENT' || role === 'SUPERVISOR') await checkPlanLimit('users');
    const department = await staffDepartment(data.department, data.departmentIds);
    const profile = await one<User>(`INSERT INTO users AS u(name,email,password_hash,role,department,department_scoped)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${userColumns}, false AS "isOnline"`,
      [data.name, data.email.toLowerCase(), hash, role, department, data.departmentIds !== undefined]);
    await replaceDepartments(profile!.id, department, data.departmentIds);
    await audit('USER_CREATED', 'AUTH', actor, profile?.id, { role });
    return profile;
  });
  res.status(201).json(user);
}));
const staffInput = z.object({ name: trim(255), email, department: trim(100).default('Atendimento Geral'),
  departmentIds: z.array(uuid).max(100).optional(), role: z.enum(['ADMIN','SUPERVISOR','MANAGER','AGENT','AUDITOR']) });

async function staffDepartment(department: string, ids?: string[]) {
  if (!ids?.length) return department;
  const first = await one<{name:string}>('SELECT name FROM departments WHERE id=$1', [ids[0]]);
  if (!first) throw new HttpError(400, 'Setor inválido.');
  return first.name;
}

async function replaceDepartments(userId: string, department: string, ids?: string[]) {
  await query('DELETE FROM tenant_user_departments WHERE user_id=$1', [userId]);
  if (!ids) {
    await query(`INSERT INTO tenant_user_departments(user_id,department_id) SELECT $1,id FROM departments
      WHERE lower(name)=lower($2) ON CONFLICT DO NOTHING`, [userId,department]);
    return;
  }
  const inserted = await query(`INSERT INTO tenant_user_departments(user_id,department_id)
    SELECT $1,id FROM departments WHERE id=ANY($2::uuid[])`, [userId,ids]);
  if (inserted.rowCount !== new Set(ids).size) throw new HttpError(400, 'Setor inválido.');
}

apiRouter.get('/auth/staff', route(async (req,res) => {
  await requireStaff(req,administrator);
  res.json(await rows(`SELECT ${userColumns}, array(SELECT d.department_id FROM tenant_user_departments d WHERE d.user_id=u.id)
    AS "departmentIds" FROM users u ORDER BY name`));
}));

apiRouter.put('/auth/users/:id', route(async (req,res) => {
  const actor = await requireStaff(req,administrator);
  const id = uuid.parse(req.params.id);
  if (await isPlatformAdministrator(id,'platform.tenants.manage') && !await isPlatformAdministrator(actor.id,'platform.tenants.manage'))
    throw new HttpError(403,'Colaborador gerenciado pela administração da plataforma.');
  const data = json(staffInput.extend({ active: z.boolean(), password: z.string().min(12).max(256).optional() }),req);
  const role = data.role === 'MANAGER' ? 'SUPERVISOR' : data.role;
  if (id === actor.id && (!data.active || role !== 'ADMIN')) throw new HttpError(409, 'Sua própria conta precisa continuar ativa como administradora.');
  const hash = data.password && await passwordHash(data.password);
  const profile = await transaction(async () => {
    await one('SELECT id FROM tenants WHERE id=active_tenant_id() FOR NO KEY UPDATE');
    const before = await one<{role:string;is_active:boolean}>('SELECT role,is_active FROM users WHERE id=$1 FOR UPDATE', [id]);
    if (!before) throw new HttpError(404, 'Colaborador não encontrado.');
    if (data.active && ['AGENT','SUPERVISOR'].includes(role) && (!before.is_active || !['AGENT','SUPERVISOR'].includes(before.role)))
      await checkPlanLimit('users');
    const department = await staffDepartment(data.department,data.departmentIds);
    const saved = await one(`UPDATE users AS u SET name=$2,email=$3,role=$4,department=$5,is_active=$6,
      password_hash=coalesce($7,password_hash),department_scoped=$8 WHERE id=$1 RETURNING ${userColumns}`,
    [id,data.name,data.email.toLowerCase(),role,department,data.active,hash,data.departmentIds !== undefined]);
    await replaceDepartments(id,department,data.departmentIds);
    if (!data.active || hash) await query('DELETE FROM staff_sessions WHERE user_id=$1', [id]);
    await audit('USER_UPDATED','AUTH',actor,id,{role,active:data.active});
    return saved;
  });
  res.json(profile);
}));

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const brandingAsset = z.preprocess(value => value === '' || value === null ? undefined : value,
  z.union([z.url({protocol:/^https?$/}).max(2048), z.string().regex(/^\/(?!\/)[a-zA-Z0-9/_?=.-]+$/).max(2048)]).optional());
const brandingInput = z.object({ name: trim(120), theme: z.enum(['light','dark']), primaryColor: color, secondaryColor: color,
  logoUrl: brandingAsset, faviconUrl: brandingAsset, privacyUrl:sourceUrl,
  widgetPosition: z.enum(['left','right']).optional(), widgetLauncherLabel: trim(60).nullable().optional() });
apiRouter.get('/branding', route(async (_req,res) => res.json(await getBranding())));
apiRouter.get('/plan', route(async (req,res) => {
  await requireStaff(req);
  res.json(await getPlan());
}));
apiRouter.put('/branding', route(async (req,res) => {
  const actor = await requireStaff(req,administrator);
  const data = json(brandingInput,req);
  res.json(await transaction(async () => {
    await query(`UPDATE tenants SET display_name=$1,theme=$2,primary_color=$3,secondary_color=$4,
      logo_url=$5,favicon_url=$6,widget_privacy_url=$7,
      widget_position=COALESCE($8,widget_position),
      widget_launcher_label=CASE WHEN $9 THEN $10 ELSE widget_launcher_label END WHERE id=active_tenant_id()`,
    [data.name,data.theme,data.primaryColor,data.secondaryColor,data.logoUrl,data.faviconUrl,data.privacyUrl,
      data.widgetPosition,data.widgetLauncherLabel !== undefined,data.widgetLauncherLabel]);
    await audit('TENANT_BRANDING_UPDATED','TENANT',actor,tenantId());
    return getBranding();
  }));
}));
apiRouter.get('/company/domains',route(async (req,res) => {
  await requireStaff(req,administrator);
  res.json(await platform.companyDomains(tenantId()!));
}));
apiRouter.put('/company/domains/custom',route(async (req,res) => {
  const actor = await requireStaff(req,administrator);
  const id = tenantId()!;
  const { host } = json(platform.customDomainInput,req);
  const domains = await withoutTenant(() => platform.configureCompanyDomain(id,host));
  await audit('TENANT_CUSTOM_DOMAIN_UPDATED','TENANT',actor,id,{host});
  res.json(domains);
}));
apiRouter.post('/company/domains/custom/verify',route(async (req,res) => {
  const actor = await requireStaff(req,administrator);
  const id = tenantId()!;
  const verified = await withoutTenant(() => platform.verifyCustomDomain(id));
  await audit('TENANT_CUSTOM_DOMAIN_VERIFIED','TENANT',actor,id);
  res.json(verified);
}));
const adjustablePermissions = ['company.write','billing.read','billing.write','integrations.read','notes.read','notes.write',
  'contacts.read_sensitive', ...workspaceModules.map(modulePermission)] as const;
apiRouter.get('/company/permissions',route(async (req,res) => {
  await requireStaff(req,administrator);
  res.json(await rows("SELECT role,permissions FROM company_roles WHERE role IN ('SUPERVISOR','AGENT','AUDITOR') ORDER BY role"));
}));
apiRouter.put('/company/permissions/:role',route(async (req,res) => {
  const actor = await requireStaff(req,administrator);
  const role = z.enum(['SUPERVISOR','AGENT','AUDITOR']).parse(req.params.role);
  const values = json(z.partialRecord(z.enum(adjustablePermissions),z.boolean()),req);
  for (const module of workspaceModules) {
    if (values[modulePermission(module)] === true && !roleSupportsModule(role, module))
      throw new HttpError(400, 'Este módulo não está disponível para o perfil escolhido.');
  }
  res.json(await transaction(async () => {
    const saved = await one(`UPDATE company_roles SET permissions=permissions||$2::jsonb,updated_at=now()
      WHERE role=$1 RETURNING role,permissions`,[role,values]);
    await audit('COMPANY_ROLE_UPDATED','COMPANY_ROLE',actor,role,values);
    return saved;
  }));
}));

apiRouter.get('/company', route(async (req,res) => { await requirePermission(req,'company.read'); res.json(await company.getCompany()); }));
apiRouter.put('/company', route(async (req,res) => {
  const actor = await requirePermission(req,'company.write');
  const body = json(z.object({ legalName: trim(255).optional(), displayName: trim(255).optional(), taxId: optional(40), timezone: timezone.optional(), address: z.record(z.string(),z.unknown()).optional(), settings: z.record(z.string(),z.unknown()).optional(), messages: z.record(z.string(),trim(8000)).optional(), hours: z.array(z.object({day:z.int().min(0).max(6),enabled:z.boolean(),opensAt:time.optional(),closesAt:time.optional()})).optional() }), req);
  res.json(await company.saveCompany(actor,body));
}));
apiRouter.get('/company/departments', route(async (req,res)=>{ await requirePermission(req,'company.read'); res.json(await company.listDepartments()); }));
const departmentInput = z.object({ name:trim(100), parentId:uuid.nullish(), color:color.default('#0f766e'),
  schedule:z.record(z.string(),z.unknown()).optional(), settings:z.record(z.string(),z.unknown()).optional(),
  customerVisible:z.boolean().optional(), routingRules:z.array(trim(100)).max(30).optional() });
apiRouter.post('/company/departments', route(async (req,res)=>{
  const actor=await requirePermission(req,'company.write');
  res.status(201).json(await company.saveDepartment(actor,json(departmentInput,req)));
}));
apiRouter.put('/company/departments/:id', route(async (req,res)=>{
  const actor=await requirePermission(req,'company.write');
  res.json(await company.saveDepartment(actor,json(departmentInput,req),uuid.parse(req.params.id)));
}));
apiRouter.delete('/company/departments/:id', route(async (req,res)=>{ await company.deleteDepartment(await requirePermission(req,'company.write'),uuid.parse(req.params.id)); res.json({success:true}); }));
function companyPayload(table: 'dispositions'|'holidays'|'units', req: Request) {
  if (table === 'dispositions') return json(z.object({name:trim(100),active:z.boolean().default(true)}),req);
  if (table === 'holidays') return json(z.object({name:trim(150),date:z.iso.date(),recurring:z.boolean().default(false),active:z.boolean().default(true)}),req);
  return json(z.object({chatbotName:trim(100),internalName:trim(100),address:z.record(z.string(),z.unknown()).default({}),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional(),departmentId:uuid.nullish(),active:z.boolean().default(true)}),req);
}
for (const table of ['dispositions','holidays','units'] as const) {
  apiRouter.get('/company/'+table, route(async (req,res)=>{ await requirePermission(req,'company.read'); res.json(await company.listSimple(table)); }));
  apiRouter.post('/company/'+table, route(async (req,res)=>{ const actor=await requirePermission(req,'company.write'); res.status(201).json(await company.saveSimple(actor,table,companyPayload(table,req))); }));
  apiRouter.put('/company/'+table+'/:id', route(async (req,res)=>{ const actor=await requirePermission(req,'company.write'); res.json(await company.saveSimple(actor,table,companyPayload(table,req),uuid.parse(req.params.id))); }));
  apiRouter.delete('/company/'+table+'/:id', route(async (req,res)=>{ await company.deleteSimple(await requirePermission(req,'company.write'),table,uuid.parse(req.params.id)); res.json({success:true}); }));
}
apiRouter.get('/billing', route(async (req,res)=>{ await requirePermission(req,'billing.read'); res.json(await company.getBilling()); }));
apiRouter.put('/billing/account', route(async (req,res)=>{ const actor=await requirePermission(req,'billing.write'); res.json(await company.updateBilling(actor,json(z.object({planName:optional(100),status:z.enum(['ACTIVE','PAUSED','CANCELLED']).optional(),legalName:optional(255),taxId:optional(40),billingEmail:email.optional(),creditBalance:z.number().min(0).optional(),creditLimit:z.number().min(0).optional()}),req))); }));
apiRouter.post('/billing/invoices', route(async (req,res)=>{ const actor=await requirePermission(req,'billing.write'); res.status(201).json(await company.saveInvoice(actor,json(z.object({reference:trim(100),amount:z.number().min(0),dueDate:z.iso.date(),status:z.enum(['OPEN','PAID','OVERDUE','CANCELLED']),invoiceUrl:sourceUrl}),req))); }));
apiRouter.put('/billing/invoices/:id', route(async (req,res)=>{ const actor=await requirePermission(req,'billing.write'); res.json(await company.saveInvoice(actor,json(z.object({reference:trim(100),amount:z.number().min(0),dueDate:z.iso.date(),status:z.enum(['OPEN','PAID','OVERDUE','CANCELLED']),invoiceUrl:sourceUrl}),req),uuid.parse(req.params.id))); }));
apiRouter.post('/billing/communications', route(async (req,res)=>{ const actor=await requirePermission(req,'billing.write'); res.status(201).json(await company.saveCommunication(actor,json(z.object({subject:trim(255),content:trim(20000),channel:z.enum(['EMAIL','WHATSAPP','SYSTEM']),sentAt:z.iso.datetime().optional()}),req))); }));

apiRouter.get('/conversations', route(async (req, res) => {
  const actor = await conversationActor(req);
  const filters = z.object({ status: z.union([statuses,z.enum(['OPEN','DONE'])]).optional(), department:trim(100).optional(),
    channel: channel.optional(), search: z.string().max(255).optional() }).parse(req.query);
  const list = await transaction(async () => {
    const assignments = await conversations.agentDepartments(actor);
    const scoped = await conversations.listConversations(filters.status, filters.channel, filters.search, filters.department, assignments);
    const sensitive = await can(actor,'contacts.read_sensitive');
    return scoped.map(item => redactConversation(item, sensitive));
  });
  res.json(list);
}));
apiRouter.get('/conversations/queue-count', route(async (req, res) => {
  res.json({ count:await conversations.countWaitingConversations(await conversationActor(req)) });
}));
apiRouter.get('/conversations/transfer-queues', route(async (req, res) => {
  await conversationActor(req);
  res.json(await conversations.listTransferQueues());
}));
apiRouter.get('/conversations/:id', route(async (req, res) => {
  const actor = await conversationActor(req);
  const id = req.params.id;
  const after = typeof req.query.after === 'string' ? req.query.after : undefined;
  const detail = await transaction(async () => {
    const conversation = await conversations.getConversation(id);
    await conversations.requireDepartment(actor,conversation.department);
    const permissions = await one<{ contact:boolean; notes:boolean }>(`SELECT
      (permissions->>'contacts.read_sensitive')::boolean AS contact,
      (permissions->>'notes.read')::boolean AS notes FROM company_roles WHERE role=$1`, [actor.role]);
    const canReadNotes = Boolean(permissions?.notes);
    if (!canReadNotes && !after) await audit('SENSITIVE_ACCESS_REDACTED', 'CONVERSATION', actor, id, { fields: ['internalNotes', 'internalMessages'] });
    return {
      conversation: redactConversation(conversation, Boolean(permissions?.contact)),
      messages: await conversations.getMessagesAfter(id, canReadNotes, after),
      internalNotes: canReadNotes ? await conversations.getNotes(id) : [],
    };
  });
  res.json(detail);
}));
apiRouter.delete('/conversations/:id', route(async (req, res) => {
  const actor = await requirePlatform(req, 'platform.tenants.manage');
  await conversations.deleteConversation(req.params.id, actor);
  res.json({ success: true });
}));
apiRouter.post('/conversations/internal',route(async (req,res) => {
  const actor = await conversationActor(req);
  await requirePlanFeature('internalDepartments');
  const input = json(z.object({subject:trim(255),content:messageText,departmentId:uuid}),req);
  res.status(201).json(await conversations.openInternalCase(actor,input));
}));
apiRouter.post('/conversations/:id/messages', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  const { content } = json(z.object({ content: messageText }), req);
  res.status(201).json(await conversations.sendAgent(req.params.id, actor, content));
}));
apiRouter.post('/conversations/:id/notes', route(async (req, res) => {
  const actor = await requirePermission(req, 'notes.write');
  const { content } = json(z.object({ content: messageText }), req);
  res.status(201).json(await conversations.addNote(req.params.id, actor, content));
}));
apiRouter.post('/conversations/:id/take', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  res.json(await conversations.changeStatus(req.params.id, actor, 'HUMAN_ACTIVE', true));
}));
apiRouter.post('/conversations/:id/return-to-bot', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  res.json(await conversations.changeStatus(req.params.id, actor, 'BOT_ACTIVE'));
}));
apiRouter.patch('/conversations/:id/status', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  const data = json(z.object({ status: statuses, dispositionId: uuid.nullish() }), req);
  res.json(await conversations.changeStatus(req.params.id, actor, data.status, false, data.dispositionId));
}));
apiRouter.post('/conversations/:id/transfer', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  const { department, assignedUserId } = json(z.object({ department: trim(100), assignedUserId: uuid.nullish() }), req);
  res.json(await conversations.transferConversation(req.params.id, actor, department, assignedUserId));
}));

apiRouter.get('/widget/config', route(async (_req, res) => {
  const config = await transaction(async () => {
    const branding = await getBranding();
    const enabled = await channelEnabled('widget');
    const welcome = await rows<{message_key:string;content:string}>(`SELECT message_key,content FROM company_messages
      WHERE enabled AND message_key IN ('presentation','start') AND btrim(content)<>''`);
    return {
      enabled, consentVersion: consentVersion(), privacyUrl: branding.privacyUrl ?? legacyEnv('WIDGET_PRIVACY_URL'),
      welcome:Object.fromEntries(welcome.map(({message_key,content})=>[message_key,content])),
      departments:enabled ? await rows("SELECT id,name FROM departments WHERE customer_visible AND coalesce(settings->>'visibleInMenu','true')<>'false' ORDER BY name") : [],
      branding, pollMs: Math.max(1500, Math.min(60000, Number(process.env.POLL_INTERVAL_MS) || 5000)),
    };
  });
  res.set('Access-Control-Allow-Origin','*').json(config);
}));
apiRouter.post('/widget/conversations', widgetLimit, route(async (req, res) => {
  await requirePlanFeature('siteChat');
  if (!await channelEnabled('widget')) throw new HttpError(503, 'O widget está desativado.');
  const data = json(z.object({ contactName: trim(255), contactEmail: email.optional(), departmentId:uuid.optional(),
    consent: z.literal(true), remember:z.boolean().optional() }), req);
  const token = randomBytes(32).toString('hex');
  const conversation = await conversations.createConversation({ ...data, channel: 'WIDGET',
    subject: 'Atendimento pelo widget', consentVersion: consentVersion(), token }, await currentUser(req));
  if (data.remember) res.cookie(widgetCookieName(),token,{...widgetCookieOptions(),maxAge:7*24*60*60*1000});
  res.status(201).json({ conversation: widgetCase(conversation), token });
}));

function widgetCase(conversation: Awaited<ReturnType<typeof conversations.getConversation>>) {
  const { id, contactName, status, channel: source, createdAt, lastMessageAt } = conversation;
  return { id, contactName, status, channel: source, createdAt, lastMessageAt };
}

apiRouter.get('/widget/session',widgetLimit,route(async (req,res) => {
  await requirePlanFeature('siteChat');
  const token = widgetCookieToken(req);
  const conversation = token && await conversations.restoreWidget(token);
  if (!conversation) return res.json(null);
  res.json({conversation:widgetCase(conversation),messages:await conversations.getMessages(conversation.id,false)});
}));

apiRouter.delete('/widget/session',widgetLimit,route(async (req,res) => {
  const token = widgetToken(req);
  if (token && /^[a-f0-9]{64}$/.test(token)) await conversations.revokeWidget(token);
  res.clearCookie(widgetCookieName(),widgetCookieOptions()).json({ success:true });
}));

apiRouter.get('/widget/conversations/:id', route(async (req, res) => {
  const id = req.params.id;
  const after = typeof req.query.after === 'string' ? req.query.after : undefined;
  const detail = await transaction(async () => {
    await requirePlanFeature('siteChat');
    await conversations.verifyWidget(id, widgetToken(req));
    return { conversation: widgetCase(await conversations.getConversation(id)), messages: await conversations.getMessagesAfter(id, false, after) };
  });
  res.json(detail);
}));
apiRouter.post('/widget/conversations/:id/respond', widgetLimit, route(async (req, res) => {
  await requirePlanFeature('siteChat');
  if (!await channelEnabled('widget')) throw new HttpError(503, 'O widget está desativado.');
  const { id } = req.params;
  const { messageId } = json(z.object({ messageId: uuid }), req);
  await conversations.verifyWidget(id, widgetToken(req));
  res.json(await conversations.processWidgetReply(id, messageId));
}));
apiRouter.post('/widget/conversations/:id/messages', widgetLimit, route(async (req, res) => {
  await requirePlanFeature('siteChat');
  if (!await channelEnabled('widget')) throw new HttpError(503, 'O widget está desativado.');
  const id = req.params.id;
  await conversations.verifyWidget(id, widgetToken(req));
  const { content } = json(z.object({ content: messageText }), req);
  const deferAI = req.get('X-Widget-Async-Reply') === 'true';
  res.status(201).json(await conversations.receiveCustomer(id, content, undefined, deferAI));
}));
apiRouter.post('/widget/conversations/:id/feedback', widgetLimit, route(async (req, res) => {
  await requirePlanFeature('siteChat');
  const id = req.params.id;
  await conversations.verifyWidget(id, widgetToken(req));
  const { rating, comment } = json(z.object({ rating: z.int().min(0).max(10), comment: optional(4000) }), req);
  await transaction(async () => {
    const current = await conversations.getConversation(id, true);
    if (current.status !== 'RESOLVED' && current.status !== 'CLOSED')
      throw new HttpError(409, 'A avaliação fica disponível após o encerramento.');
    const key = conversations.conversationId(id);
    if (await one("SELECT 1 FROM customer_feedback WHERE conversation_id=$1 AND channel='WIDGET'", [key]))
      throw new HttpError(409, 'Esta conversa já foi avaliada.');
    await query("INSERT INTO customer_feedback(conversation_id,rating,comment,channel) VALUES ($1,$2,$3,'WIDGET')", [key, rating, comment]);
  });
  res.status(201).json({ success: true });
}));

const knowledgeInput = z.object({ title: trim(255), category: trim(100), content: trim(80_000), sourceUrl,
  isActive: z.boolean().default(true), isVerified: z.boolean().default(false), verificationNotes: optional(5000) });
apiRouter.get('/knowledge', route(async (req, res) => {
  await requireStaff(req);
  const { category, verifiedOnly } = z.object({ category: optional(100), verifiedOnly: z.enum(['true','false']).optional() }).parse(req.query);
  res.json(await catalog.listKnowledge(category, verifiedOnly === 'true'));
}));
apiRouter.post('/knowledge/search', route(async (req, res) => {
  await requireStaff(req);
  res.json(await ragService.searchContext(json(z.object({ query: messageText }), req).query));
}));
apiRouter.post('/knowledge', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const input = json(knowledgeInput, req);
  res.status(201).json(await transaction(async () => {
    await checkPlanLimit('knowledge_documents');
    return catalog.saveKnowledge(actor,input);
  }));
}));
apiRouter.put('/knowledge/:id', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  res.json(await catalog.saveKnowledge(actor, json(knowledgeInput, req), uuid.parse(req.params.id)));
}));
apiRouter.delete('/knowledge/:id', route(async (req, res) => {
  await catalog.deleteKnowledge(await requireStaff(req, manager), uuid.parse(req.params.id));
  res.json({ success: true });
}));

const productInput = z.object({ sku: trim(100).transform(value => value.toUpperCase()), name: trim(255), category: trim(100), description: trim(20_000),
  capacity: optional(50), dimensions: optional(100), material: trim(100), packagingUnit: optional(100), officialSourceUrl: sourceUrl,
  imageUrl: productImageUrl,
  validationStatus: z.enum(['VERIFIED_OFFICIAL','PENDING_VALIDATION','CUSTOM']).default('PENDING_VALIDATION'),
  availability: optional(255), sustainability: optional(2000),
  isActive: z.preprocess(value => {
    if (value === '' || value === null) return undefined;
    if (typeof value !== 'string') return value;
    const normalized=value.trim().toLowerCase();
    if (['true','1','sim','yes'].includes(normalized)) return true;
    if (['false','0','não','nao','no'].includes(normalized)) return false;
    return value;
  }, z.boolean().default(true)) });
const productImportInput = productInput.extend({
  imageUrl: z.preprocess(value => typeof value === 'string' ? value.trim() || undefined : value,
    z.url({ protocol: /^https?$/ }).max(2048).refine(value => {
      const url = URL.parse(value);
      return url !== null && !url.username && !url.password;
    }, 'Informe uma URL de foto sem credenciais.').optional()),
  validationStatus: z.enum(['VERIFIED_OFFICIAL','PENDING_VALIDATION','CUSTOM']).optional(),
  isActive: z.preprocess(value => {
    if (value === '' || value === null) return undefined;
    if (typeof value !== 'string') return value;
    const normalized=value.trim().toLowerCase();
    if (['true','1','sim','yes'].includes(normalized)) return true;
    if (['false','0','não','nao','no'].includes(normalized)) return false;
    return value;
  }, z.boolean().optional()),
});
apiRouter.get('/products', route(async (req, res) => {
  await requireStaff(req);
  const { category, search } = z.object({ category: optional(100), search: optional(255) }).parse(req.query);
  res.json(await catalog.listProducts(category, search));
}));
apiRouter.get('/products/:sku', route(async (req, res) => {
  await requireStaff(req);
  const product = await catalog.getProduct(req.params.sku);
  if (!product) throw new HttpError(404, 'Produto não encontrado.');
  res.json(product);
}));
apiRouter.post('/products', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  res.status(201).json(await catalog.saveProduct(actor, json(productInput, req)));
}));
apiRouter.post('/products/import/preview', route(async (req,res) => {
  await requireStaff(req,manager);
  const records=json(csvImportRows,req);
  const seen=new Set<string>();
  const preview=[];
  for(let index=0;index<records.length;index++){
    const parsed=productImportInput.safeParse(records[index]);
    if(!parsed.success){
      preview.push({status:'ERROR',message:parsed.error.issues.map(issue=>issue.message).join(' ')});
      continue;
    }
    const sku=parsed.data.sku.toUpperCase();
    if(seen.has(sku)){
      preview.push({status:'SKIP',message:`SKU repetido na linha ${records.findIndex((record,position)=>position<index&&String(record.sku??'').trim().toUpperCase()===sku)+2}; a primeira ocorrência será mantida.`});
      continue;
    }
    seen.add(sku);
    const existing=await catalog.getProduct(sku);
    preview.push(existing
      ? {status:'UPDATE',message:`Atualizará o produto existente “${existing.name}”.`}
      : {status:'CREATE',message:'Novo produto.'});
  }
  res.json(preview);
}));
apiRouter.post('/products/import', route(async (req,res) => {
  const actor=await requireStaff(req,manager);
  const products=json(z.array(productImportInput).min(1).max(500),req);
  res.json(await catalog.importProducts(actor,products));
}));
apiRouter.put('/products/:id', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  res.json(await catalog.saveProduct(actor, json(productInput, req), uuid.parse(req.params.id)));
}));
apiRouter.delete('/products/:id', route(async (req, res) => {
  await catalog.deleteProduct(await requireStaff(req, manager), uuid.parse(req.params.id));
  res.json({ success: true });
}));

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const timezone = trim(100).refine(value => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}, 'Fuso horário inválido.');
const aiInput = z.object({ model: z.enum(['gpt-5-nano','gpt-5-mini']), modelMode: z.enum(['PLAN','CUSTOM']),
  systemInstruction: trim(20_000), toneOfVoice: trim(500), confidenceThreshold: z.number().min(0).max(1),
  autoHandoffOnLowConfidence: z.boolean(), enabled: z.boolean(),
  businessHours: z.object({ timezone, days: z.array(z.int().min(0).max(6)).max(7), start: time, end: time })
    .refine(value => value.start < value.end, 'O horário de término deve ser posterior ao início.'),
  toolsEnabled: z.object({ catalogSearch: z.boolean(), knowledgeRAG: z.boolean(), commercialLead: z.boolean(), humanHandoff: z.boolean() }),
});
apiRouter.get('/ai/config', route(async (req, res) => {
  await requireStaff(req, manager);
  res.json(await effectiveAIConfig());
}));
apiRouter.put('/ai/config', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const config = json(aiInput, req);
  res.json(await transaction(async () => {
    await query('UPDATE ai_config SET settings=$1, updated_at=now()', [config]);
    await audit('AI_CONFIG_UPDATED', 'AI_CONFIG', actor, 'default', { model: config.model, enabled: config.enabled });
    return effectiveAIConfig();
  }));
}));
apiRouter.post('/ai/simulate', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const data = json(z.object({ message: messageText }), req);
  const tenantId = await staffTenantId(actor.id);
  const {tokensUsed: _usage,...reply} = await openaiService.generateReply(data.message, [], { tenantId, requestId: randomUUID() });
  res.json(reply);
}));
async function staffTenantId(userId: string) {
  const staff = await one<{ tenant_id: string }>('SELECT tenant_id FROM users WHERE id=$1 AND is_active', [userId]);
  if (!staff) throw new HttpError(401, 'Entre com sua conta da equipe.');
  return staff.tenant_id;
}
apiRouter.get('/ai/credits', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  res.json(await getAICredits(await staffTenantId(actor.id)));
}));
apiRouter.get('/ai/credits/history',route(async(req,res)=>{
  const actor=await requireStaff(req,administrator);
  const tenant=await staffTenantId(actor.id);
  const [grants,requests]=await Promise.all([
    rows(`SELECT id,reference,credits,granted_at AS "grantedAt" FROM ai_credit_grants
      WHERE tenant_id=$1 ORDER BY granted_at DESC LIMIT 100`,[tenant]),
    rows(`SELECT id,package_code AS "packageCode",credits,price_cents AS "priceCents",status,
      requested_at AS "requestedAt",processed_at AS "processedAt" FROM ai_credit_package_requests
      WHERE tenant_id=$1 ORDER BY requested_at DESC LIMIT 100`,[tenant]),
  ]);
  res.json({grants,requests});
}));
apiRouter.post('/ai/credits/package-requests',route(async(req,res)=>{
  const actor=await requireStaff(req,administrator);
  const tenant=await staffTenantId(actor.id);
  const {packageCode}=json(z.object({packageCode:z.enum(aiCreditPackageCodes)}),req);
  const pack=aiCreditPackages[packageCode];
  const request=await transaction(async()=>{
    const saved=await one(`INSERT INTO ai_credit_package_requests(tenant_id,requested_by,package_code,credits,price_cents)
      VALUES($1,$2,$3,$4,$5) RETURNING id,package_code AS "packageCode",credits,price_cents AS "priceCents",
        status,requested_at AS "requestedAt",processed_at AS "processedAt"`,
      [tenant,actor.id,packageCode,pack.credits,pack.priceCents]);
    await audit('AI_CREDIT_PACKAGE_REQUESTED','AI_CREDITS',actor,saved?.id,{packageCode,credits:pack.credits});
    return saved;
  });
  res.status(201).json(request);
}));
apiRouter.put('/ai/credits/fallback', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const { message } = json(z.object({ message: trim(500) }), req);
  const tenantId = await staffTenantId(actor.id);
  res.json(await transaction(async () => {
    const balance = await setAIFallbackMessage(tenantId, message);
    await audit('AI_CREDITS_FALLBACK_UPDATED', 'TENANT', actor, tenantId);
    return balance;
  }));
}));
apiRouter.post('/master/tenants/:tenantId/ai-credit-grants', route(async (req, res) => {
  const actor = await requirePlatform(req,'platform.ai_credits.grant');
  const tenantId = uuid.parse(req.params.tenantId);
  const { credits, reference } = json(z.object({ credits: z.int().min(1).max(2_147_483_647), reference: trim(120) }), req);
  res.json(await withoutTenant(() => grantAICredits(tenantId, actor.id, credits, reference)));
}));
apiRouter.get('/master/ai-credit-package-requests',route(async(req,res)=>{
  await requirePlatform(req,'platform.ai_credits.grant');
  res.json(await withoutTenant(()=>rows(`SELECT r.id,r.tenant_id AS "tenantId",t.slug AS "tenantSlug",
    u.name AS "requestedByName",r.package_code AS "packageCode",r.credits,r.price_cents AS "priceCents",
    r.status,r.requested_at AS "requestedAt",r.processed_at AS "processedAt"
    FROM ai_credit_package_requests r JOIN tenants t ON t.id=r.tenant_id
    JOIN users u ON u.tenant_id=r.tenant_id AND u.id=r.requested_by
    ORDER BY (r.status='REQUESTED') DESC,r.requested_at DESC LIMIT 500`)));
}));
apiRouter.patch('/master/ai-credit-package-requests/:id',route(async(req,res)=>{
  const actor=await requirePlatform(req,'platform.ai_credits.grant');
  const id=uuid.parse(req.params.id);
  const {action}=json(z.object({action:z.enum(['ACTIVATE','REJECT'])}),req);
  const updated=await withoutTenant(()=>transaction(async()=>{
    const request=await one<{id:string;tenantId:string;packageCode:AICreditPackageCode;credits:number;status:string}>(
      `SELECT id,tenant_id AS "tenantId",package_code AS "packageCode",credits,status
        FROM ai_credit_package_requests WHERE id=$1 FOR UPDATE`,[id]);
    if(!request)throw new HttpError(404,'Solicitação de pacote não encontrada.');
    if(request.status!=='REQUESTED')throw new HttpError(409,'Esta solicitação já foi processada.');
    if(action==='ACTIVATE')
      await grantAICredits(request.tenantId,actor.id,request.credits,'package-request:'+request.id);
    return one(`UPDATE ai_credit_package_requests SET status=$1,reviewed_by=$2,processed_at=now()
      WHERE id=$3 RETURNING id,tenant_id AS "tenantId",package_code AS "packageCode",credits,
        price_cents AS "priceCents",status,requested_at AS "requestedAt",processed_at AS "processedAt"`,
      [action==='ACTIVATE'?'ACTIVATED':'REJECTED',actor.id,id]);
  }));
  res.json(updated);
}));

async function requirePlatform(req: Request,permission: string) {
  const actor = await requireStaff(req);
  if (!await isPlatformAdministrator(actor.id,permission)) throw new HttpError(403, 'Ação restrita à administração da plataforma.');
  return actor;
}
apiRouter.get('/master/tenants',route(async (req,res) => {
  await requirePlatform(req,'platform.tenants.manage');
  res.json(await withoutTenant(platform.listTenants));
}));
apiRouter.post('/master/tenants',route(async (req,res) => {
  await requirePlatform(req,'platform.tenants.manage');
  const data = json(platform.tenantInput,req);
  res.status(201).json(await withoutTenant(() => platform.saveTenant(data)));
}));
apiRouter.put('/master/tenants/:id',route(async (req,res) => {
  await requirePlatform(req,'platform.tenants.manage');
  const id = uuid.parse(req.params.id);
  const data = json(platform.tenantInput,req);
  res.json(await withoutTenant(() => platform.saveTenant(data,id)));
}));
apiRouter.post('/master/tenants/:id/verify-domain',route(async (req,res) => {
  await requirePlatform(req,'platform.tenants.manage');
  const id = uuid.parse(req.params.id);
  res.json(await withoutTenant(() => platform.verifyCustomDomain(id)));
}));
apiRouter.get('/master/plans',route(async (req,res) => {
  await requirePlatform(req,'platform.plans.manage');
  res.json(await withoutTenant(platform.listPlans));
}));
apiRouter.post('/master/plans',route(async (req,res) => {
  await requirePlatform(req,'platform.plans.manage');
  const data = json(platform.planInput,req);
  res.status(201).json(await withoutTenant(() => platform.savePlan(data)));
}));
apiRouter.put('/master/plans/:id',route(async (req,res) => {
  await requirePlatform(req,'platform.plans.manage');
  const id = uuid.parse(req.params.id);
  const data = json(platform.planInput,req);
  res.json(await withoutTenant(() => platform.savePlan(data,id)));
}));

apiRouter.get('/reports/overview', route(async (req, res) => {
  await requireStaff(req,compliance);
  const { from, to } = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
    .refine(value => !value.from || !value.to || value.from <= value.to, 'Período inválido.').parse(req.query);
  res.json(await operations.metrics(from, to));
}));
apiRouter.get('/audit-logs', route(async (req, res) => {
  await requireStaff(req, compliance);
  const { search, limit, offset } = z.object({ search: z.string().max(200).default(''),
    limit: z.coerce.number().int().min(1).max(200).default(100), offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
  res.json(await operations.listAudit(search, limit, offset));
}));

apiRouter.get('/privacy/requests', route(async (req, res) => {
  await requireStaff(req, compliance);
  res.json(await operations.listPrivacyRequests());
}));
apiRouter.post('/privacy/requests', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const data = json(z.object({ contactName: trim(255), contactEmail: email.optional(),
    contactPhone: z.string().regex(/^\d{7,20}$/).optional(), contactDocument: optional(50),
    requestType: z.enum(['ACCESS','RECTIFICATION','ANONYMIZATION','DELETION']), justification: optional(8000) })
    .refine(value => Boolean(value.contactEmail || value.contactPhone), 'Informe o e-mail ou telefone cadastrado.'), req);
  res.status(201).json(await operations.createPrivacyRequest(actor, { ...data, contactEmail: data.contactEmail ?? '' }));
}));
apiRouter.patch('/privacy/requests/:id', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const { status, resolutionNotes, confirm, changes } = json(z.object({ status: z.enum(['IN_REVIEW','COMPLETED','REJECTED']),
    resolutionNotes: optional(8000), confirm: z.boolean().optional(), changes: z.object({ contactName: trim(255).optional(), contactEmail: email.optional() }).optional() }), req);
  res.json(await operations.updatePrivacyRequest(actor, uuid.parse(req.params.id), status, resolutionNotes, confirm, changes));
}));
apiRouter.post('/privacy/requests/:id/export', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const { confirm } = json(z.object({ confirm: z.boolean() }), req);
  res.json(await operations.exportSubject(actor, uuid.parse(req.params.id), confirm));
}));
apiRouter.get('/privacy/retention', route(async (req, res) => {
  await requireStaff(req, compliance);
  res.json({ days: await operations.retentionDays() });
}));
apiRouter.put('/privacy/retention', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const { days } = json(z.object({ days: z.int().min(1).max(3650) }), req);
  await transaction(async () => {
    await query('INSERT INTO retention_policy(days) VALUES ($1) ON CONFLICT(tenant_id,id) DO UPDATE SET days=excluded.days', [days]);
    await audit('LGPD_RETENTION_UPDATED', 'PRIVACY', actor, undefined, { days });
  });
  res.json({ days });
}));
apiRouter.post('/privacy/retention/apply', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  json(z.object({ confirm: z.literal(true) }), req);
  res.json(await operations.applyRetention(actor));
}));

apiRouter.get('/deliveries', route(async (req, res) => {
  const actor = await requireStaff(req);
  res.json(await operations.listDeliveries(await conversations.agentDepartments(actor)));
}));
const deliveryInput = z.object({ conversationId: optional(50), orderReference: trim(255), trackingCode: optional(255),
  status: z.enum(['PENDING','DISPATCHED','DELIVERED','ISSUE']) });
apiRouter.post('/deliveries', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  res.status(201).json(await operations.saveDelivery(actor, json(deliveryInput, req),undefined,await conversations.agentDepartments(actor)));
}));
apiRouter.put('/deliveries/:id', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  res.json(await operations.saveDelivery(actor, json(deliveryInput, req), uuid.parse(req.params.id),await conversations.agentDepartments(actor)));
}));

function requestOrigin(req: Request) {
  return (req.secure || process.env.COOKIE_SECURE === 'true' ? 'https://' : 'http://') + req.get('Host');
}
apiRouter.get('/integrations', route(async (req, res) => {
  await requireStaff(req);
  res.json(await listIntegrations(requestOrigin(req)));
}));
const metaInput = z.object({ version: z.string().regex(/^v\d+\.\d+$/), phoneId:z.string().regex(/^\d{1,32}$/),
  businessId:z.string().regex(/^\d{1,32}$/).optional(), accessToken:trim(2048), appSecret:trim(512), verifyToken:trim(255) });
apiRouter.put('/integrations/whatsapp/credentials',route(async (req,res) => {
  const actor = await requireStaff(req,administrator);
  const credentials = json(metaInput,req);
  if (tenantId() !== vitazzaTenantId && credentials.phoneId === process.env.WHATSAPP_PHONE_NUMBER_ID)
    throw new HttpError(409,'Este número já está vinculado a uma empresa.');
  await transaction(async () => {
    await query(`INSERT INTO channel_connections(channel,config) VALUES('whatsapp',$1)
      ON CONFLICT(tenant_id,channel) DO UPDATE SET config=excluded.config,updated_at=now()`, [credentials]);
    await audit('META_CREDENTIALS_UPDATED','INTEGRATION',actor,'whatsapp');
  });
  res.json(await listIntegrations(requestOrigin(req)));
}));
apiRouter.put('/integrations/:channel', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const name = z.enum(channels).parse(req.params.channel);
  if (name === 'widget') await requirePlanFeature('siteChat');
  const { enabled } = json(z.object({ enabled: z.boolean() }), req);
  await transaction(async () => {
    await query('INSERT INTO channel_settings(channel,enabled) VALUES ($1,$2) ON CONFLICT(tenant_id,channel) DO UPDATE SET enabled=excluded.enabled', [name, enabled]);
    await audit('CHANNEL_CONFIGURATION_UPDATED', 'INTEGRATION', actor, name, { enabled });
  });
  res.json(await listIntegrations(requestOrigin(req)));
}));
apiRouter.post('/integrations/:channel/test', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const name = z.enum(channels).parse(req.params.channel);
  if (name === 'widget') await requirePlanFeature('siteChat');
  const ok = name === 'widget' ? await channelEnabled('widget') : await testConnection(name);
  await transaction(async () => {
    await query(`INSERT INTO channel_settings(channel,enabled,tested_at,test_ok) VALUES ($1,$2,now(),$3)
      ON CONFLICT(tenant_id,channel) DO UPDATE SET tested_at=now(),test_ok=excluded.test_ok`, [name, await channelEnabled(name), ok]);
    await audit('CHANNEL_CONNECTION_TESTED', 'INTEGRATION', actor, name, { ok });
  });
  res.json(await listIntegrations(requestOrigin(req)));
}));
apiRouter.get('/integrations/whatsapp/webhook', route(async (req, res) => {
  const { verifyToken:token } = await metaSettings();
  if (!token || req.query['hub.mode'] !== 'subscribe' || !sameSecret(token,req.query['hub.verify_token']) ||
    typeof req.query['hub.challenge'] !== 'string') throw new HttpError(403, 'Verificação inválida.');
  res.type('text/plain').send(req.query['hub.challenge']);
}));

const metaBody = z.object({ entry: z.array(z.object({ changes: z.array(z.object({ value: z.object({
  metadata: z.object({ phone_number_id: z.string() }).optional(),
  contacts: z.array(z.object({ wa_id: z.string(), profile: z.object({ name: trim(255) }) })).optional(),
  messages: z.array(z.object({ id: trim(255), from: z.string().regex(/^\d{7,20}$/), text: z.object({ body: messageText }).optional() })).optional(),
}) })) })) });
apiRouter.post('/integrations/whatsapp/webhook', route(async (req, res) => {
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  const meta = await metaSettings();
  if (!verifyMetaSignature(meta.appSecret,raw, req.get('X-Hub-Signature-256'))) throw new HttpError(403, 'Assinatura inválida.');
  if (!await channelEnabled('whatsapp')) return res.sendStatus(200);
  const body = json(metaBody, req);
  for (const entry of body.entry) for (const { value } of entry.changes) {
    if (!meta.phoneId || value.metadata?.phone_number_id !== meta.phoneId) continue;
    for (const message of value.messages ?? []) {
      if (!message.text) continue;
      const conversation = await transaction(async () => {
        await query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [tenantId() + ':whatsapp:' + message.from]);
        if (await one('SELECT 1 FROM messages WHERE external_id=$1', ['whatsapp:' + message.id])) return;
        const active = await one<{ id: string }>(`SELECT c.id FROM conversations c JOIN contacts p ON p.id=c.contact_id
          WHERE c.channel='WHATSAPP' AND p.phone=$1 AND c.status NOT IN ('RESOLVED','CLOSED') ORDER BY c.last_message_at DESC LIMIT 1`, [message.from]);
        if (active) return active;
        return conversations.createConversation({ channel: 'WHATSAPP', contactPhone: message.from,
          contactName: value.contacts?.find(contact => contact.wa_id === message.from)?.profile.name ?? message.from,
          subject: 'Atendimento pelo WhatsApp' });
      });
      if (conversation) await conversations.receiveCustomer(conversation.id, message.text.body, 'whatsapp:' + message.id);
    }
  }
  res.sendStatus(200);
}));
