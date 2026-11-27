import { createHash, randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { currentUser, HttpError, login, logout, passwordHash, requireStaff, userColumns } from './auth';
import { audit, getAIConfig, one, query, rows, transaction } from './db';
import * as conversations from './conversations';
import * as catalog from './catalog';
import * as operations from './operations';
import { channelEnabled, channels, listIntegrations, testConnection, verifyMetaSignature, sendWhatsApp, sendWhatsAppTemplate, requestPhoneCall, listMetaTemplates } from './integrations';
import { geminiService } from './gemini';
import { ragService } from './rag';
import * as company from './company';
import type { User } from './types';

export const apiRouter = Router();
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
const widgetToken = (req: Request) => req.get('X-Widget-Token');
const json = <T>(schema: z.ZodType<T>, req: Request) => schema.parse(req.body ?? {});

apiRouter.get('/channel-status',route(async(req,res)=>{await requireStaff(req,staffRoles);const configured={WHATSAPP:Boolean(process.env.WHATSAPP_ACCESS_TOKEN&&process.env.WHATSAPP_PHONE_NUMBER_ID),MESSENGER:Boolean(process.env.MESSENGER_PAGE_TOKEN),INSTAGRAM:Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),TELEGRAM:Boolean(process.env.TELEGRAM_BOT_TOKEN),EMAIL:Boolean(process.env.SMTP_URL),WIDGET:true};const db=await rows<{channel:string;enabled:boolean;lastCheckOk:boolean|null}>(`SELECT channel,enabled,last_check_ok AS "lastCheckOk" FROM channel_connections`);const counts=await rows<{channel:string;active:number;total:number}>(`SELECT CASE channel WHEN 'WHATSAPP' THEN 'WHATSAPP' WHEN 'EMAIL' THEN 'EMAIL' WHEN 'WIDGET' THEN 'WIDGET' ELSE 'OTHER' END channel,count(*) FILTER(WHERE status NOT IN ('RESOLVED','CLOSED'))::int active,count(*)::int total FROM conversations GROUP BY 1`);const list=Object.entries(configured).map(([name,isConfigured])=>{const state=db.find(row=>row.channel===name.toLowerCase());const count=counts.find(row=>row.channel===name);const enabled=state?.enabled??(name==='WIDGET');return {channel:name,enabled,configured:isConfigured,connected:isConfigured&&enabled&&(state?.lastCheckOk??(name==='WIDGET')),active:count?.active||0,total:count?.total||0};});res.json(list);}));
apiRouter.get('/account',route(async(req,res)=>{const actor=await requireStaff(req);const companyConfig=await company.getCompany();const account=await one<{id:string;name:string}>(`SELECT id,name FROM organizations WHERE id IN(SELECT organization_id FROM user_organizations WHERE user_id=$1) ORDER BY created_at LIMIT 1`,[actor.id]);res.json({name:account?.name||companyConfig.displayName,id:account?.id||'local-vitazza',canSwitch:actor.role==='ADMIN'});}));
apiRouter.get('/webhooks',route(async(req,res)=>{await requirePermission(req,'integrations.read');res.json(await rows(`SELECT id,name,url,events,enabled,created_at AS "createdAt",updated_at AS "updatedAt" FROM outbound_webhooks ORDER BY created_at DESC`));}));
apiRouter.get('/webhooks/events',route(async(req,res)=>{await requirePermission(req,'integrations.read');res.json(await rows(`SELECT id,webhook_id AS "webhookId",event_type AS "eventType",status,response_code AS "responseCode",error,attempts,created_at AS "createdAt",delivered_at AS "deliveredAt" FROM webhook_events ORDER BY created_at DESC LIMIT 200`));}));
apiRouter.post('/webhooks',route(async(req,res)=>{const actor=await requirePermission(req,'integrations.write');const d=json(z.object({name:trim(120),url:z.url({protocol:/^https$/}),secret:trim(200),events:z.array(trim(80)).max(30)}),req);const row=await one(`INSERT INTO outbound_webhooks(name,url,secret,events,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,name,url,events,enabled,created_at AS "createdAt"`,[d.name,d.url,d.secret,d.events,actor.id]);await audit('WEBHOOK_CREATED','WEBHOOK',actor,row?.id);res.status(201).json(row);}));
apiRouter.post('/webhooks/:id/test',route(async(req,res)=>{const actor=await requirePermission(req,'integrations.write');const id=uuid.parse(req.params.id);const hook=await one<{url:string;secret:string}>(`SELECT url,secret FROM outbound_webhooks WHERE id=$1 AND enabled`,[id]);if(!hook)throw new HttpError(404,'Webhook indisponível.');const event=await one<{id:string}>(`INSERT INTO webhook_events(webhook_id,event_type,payload,status) VALUES($1,'test',jsonb_build_object('test',true),'PENDING') RETURNING id`,[id]);let status='FAILED',code:number|null=null,error:string|null=null;try{const body=JSON.stringify({id:event?.id,event:'test',createdAt:new Date().toISOString()});const signature=createHash('sha256').update(hook.secret+body).digest('hex');const response=await fetch(hook.url,{method:'POST',headers:{'Content-Type':'application/json','X-Vitazza-Signature':signature},body,redirect:'error',signal:AbortSignal.timeout(8000)});code=response.status;status=response.ok?'DELIVERED':'FAILED';}catch(e){error=e instanceof Error?e.message.slice(0,300):'Falha de conexão';}await query(`UPDATE webhook_events SET status=$2,response_code=$3,error=$4,attempts=1,delivered_at=CASE WHEN $2='DELIVERED' THEN now() END WHERE id=$1`,[event?.id,status,code,error]);await audit('WEBHOOK_TESTED','WEBHOOK',actor,id,{status,code});res.json({status,responseCode:code,error});}));
apiRouter.post('/api-keys',route(async(req,res)=>{const actor=await requirePermission(req,'integrations.write');const d=json(z.object({label:trim(100),scopes:z.array(z.enum(['contacts.read','conversations.read','messages.write','products.read'])).min(1),expiresAt:z.iso.datetime().optional()}),req);const token='vza_'+randomBytes(32).toString('base64url');const prefix=token.slice(0,10);const row=await one(`INSERT INTO integration_api_keys(label,token_hash,token_prefix,scopes,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,label,token_prefix AS "tokenPrefix",scopes,expires_at AS "expiresAt",created_at AS "createdAt"`,[d.label,createHash('sha256').update(token).digest('hex'),prefix,d.scopes,d.expiresAt||null,actor.id]);await audit('API_KEY_CREATED','API_KEY',actor,row?.id,{scopes:d.scopes});res.status(201).json({...row,token});}));
apiRouter.get('/api-keys',route(async(req,res)=>{await requirePermission(req,'integrations.read');res.json(await rows(`SELECT id,label,token_prefix AS "tokenPrefix",scopes,expires_at AS "expiresAt",revoked_at AS "revokedAt",created_at AS "createdAt" FROM integration_api_keys ORDER BY created_at DESC`));}));
apiRouter.delete('/api-keys/:id',route(async(req,res)=>{const actor=await requirePermission(req,'integrations.write');const id=uuid.parse(req.params.id);const result=await query(`UPDATE integration_api_keys SET revoked_at=coalesce(revoked_at,now()) WHERE id=$1`,[id]);if(!result.rowCount)throw new HttpError(404,'Chave não encontrada.');await audit('API_KEY_REVOKED','API_KEY',actor,id);res.json({success:true});}));
apiRouter.get('/agents/gallery',route(async(req,res)=>{await requireStaff(req);res.json(await rows(`SELECT id,name,description,configuration,enabled,updated_at AS "updatedAt" FROM agent_gallery ORDER BY name`));}));
apiRouter.post('/agents/gallery/:id/enable',route(async(req,res)=>{const actor=await requirePermission(req,'company.write');const id=uuid.parse(req.params.id);const enabled=json(z.object({enabled:z.boolean()}),req).enabled;const row=await one(`UPDATE agent_gallery SET enabled=$1,updated_at=now() WHERE id=$2 RETURNING id,name,enabled`,[enabled,id]);if(!row)throw new HttpError(404,'Agente não encontrado.');await audit('AGENT_GALLERY_UPDATED','AGENT',actor,id,{enabled});res.json(row);}));
apiRouter.get('/api/docs',route(async(req,res)=>{await requireStaff(req);res.json({baseUrl:'/api/v1',authentication:'Cookie de sessão da equipe. Chaves de integração são armazenadas com hash e devem ser enviadas como Bearer.',endpoints:[{method:'GET',path:'/health'},{method:'GET',path:'/conversations'},{method:'POST',path:'/conversations/:id/messages'},{method:'GET',path:'/products'},{method:'POST',path:'/knowledge/search'}]});}));
apiRouter.get('/integration-api/products',route(async(req,res)=>{const bearer=/^Bearer\s+(vza_[A-Za-z0-9_-]+)$/.exec(req.get('Authorization')||'')?.[1];if(!bearer)throw new HttpError(401,'Token de integração obrigatório.');const hash=createHash('sha256').update(bearer).digest('hex');const key=await one<{id:string;scopes:string[]}>(`SELECT id,scopes FROM integration_api_keys WHERE token_hash=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`,[hash]);if(!key||!key.scopes.includes('products.read'))throw new HttpError(403,'Token inválido ou sem escopo de produtos.');const products=await rows(`SELECT sku,name,description,material,capacity,dimensions FROM products WHERE active ORDER BY name LIMIT 500`);await audit('API_KEY_USED','API_KEY',undefined,key.id,{scope:'products.read'});res.json(products);}));

// Operational modules share a strict table allowlist. Every write is scoped to
// managers and emits an audit event; clients never choose SQL identifiers.
const moduleTables = {
  wallets: ['contact_wallets', 'name'], tags: ['contact_tags', 'name'], replies: ['quick_replies', 'title'],
  templates: ['whatsapp_templates', 'name'], automations: ['automation_rules', 'name'], campaigns: ['whatsapp_campaigns', 'name'],
} as const;
apiRouter.get('/workspace/:module', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  const moduleName = req.params.module;
  if (moduleName === 'contacts') {
    const contacts = await rows(`SELECT c.id,c.name,c.email,c.phone,c.blocked_at AS "blockedAt",c.created_at AS "createdAt",coalesce((SELECT json_agg(json_build_object('id',w.id,'name',w.name)) FROM contact_wallet_members m JOIN contact_wallets w ON w.id=m.wallet_id WHERE m.contact_id=c.id),'[]') wallets,coalesce((SELECT json_agg(json_build_object('id',t.id,'name',t.name,'color',t.color)) FROM contact_tag_links l JOIN contact_tags t ON t.id=l.tag_id WHERE l.contact_id=c.id),'[]') tags FROM contacts c ORDER BY c.created_at DESC LIMIT 500`);
    return res.json(contacts.map(c => actor.role === 'ADMIN' || actor.role === 'SUPERVISOR' ? c : { ...c, email: c.email ? '••••••' : null, phone: c.phone ? '••••••' : null }));
  }
  if (moduleName === 'tickets') return res.json(await rows(`SELECT t.*, 'conv-'||c.id AS "conversationId", p.name AS "contactName" FROM conversation_tickets t JOIN conversations c ON c.id=t.conversation_id JOIN contacts p ON p.id=c.contact_id WHERE $1::text<>'AGENT' OR c.department=$2 OR c.assigned_user_id=$3 ORDER BY t.updated_at DESC LIMIT 500`, [actor.role, actor.department, actor.id]));
  if (moduleName === 'calls') return res.json(await rows('SELECT * FROM phone_calls ORDER BY created_at DESC LIMIT 200'));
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
  if (moduleName === 'calls') { const data=json(z.object({conversationId:z.string().optional(),contactId:uuid.nullish(),phone:z.string().regex(/^\+?[0-9]{8,20}$/),direction:z.enum(['INBOUND','OUTBOUND']).default('OUTBOUND')}),req); const saved=await one<{id:string}>(`INSERT INTO phone_calls(conversation_id,contact_id,direction,status,created_by) VALUES($1,$2,$3,'REQUESTED',$4) RETURNING id`,[data.conversationId?.replace(/^conv-/,'')||null,data.contactId||null,data.direction,actor.id]); await audit('CALL_REQUESTED','PHONE_CALL',actor,saved?.id); try { const result=await requestPhoneCall(data.phone,data.direction); const call=await one(`UPDATE phone_calls SET status=$2,provider_call_id=$3,started_at=now() WHERE id=$1 RETURNING *`,[saved?.id,result.status||'QUEUED',result.id]); return res.status(201).json(call); } catch(error) { await query(`UPDATE phone_calls SET status='FAILED',details=$2 WHERE id=$1`,[saved?.id,{error:error instanceof Error?error.message:'Falha'}]); throw error; } }
  if (moduleName === 'webhooks') { const d=json(z.object({name:trim(120),url:z.url({protocol:/^https$/}),secret:trim(200),events:z.array(trim(80)).max(30)}),req);const row=await one(`INSERT INTO outbound_webhooks(name,url,secret,events,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,name,url,events,enabled`,[d.name,d.url,d.secret,d.events,actor.id]);await audit('WEBHOOK_CREATED','WEBHOOK',actor,row?.id);return res.status(201).json(row); }
  if (moduleName === 'api-keys') { const d=json(z.object({label:trim(100),scopes:z.array(z.enum(['contacts.read','conversations.read','messages.write'])).min(1)}),req);const token='vza_'+randomBytes(32).toString('base64url');const row=await one(`INSERT INTO integration_api_keys(label,token_hash,token_prefix,scopes,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,label,token_prefix AS "tokenPrefix",scopes`,[d.label,createHash('sha256').update(token).digest('hex'),token.slice(0,10),d.scopes,actor.id]);await audit('API_KEY_CREATED','API_KEY',actor,row?.id,{scopes:d.scopes});return res.status(201).json({...row,token}); }
  if (moduleName === 'skills') { const d=json(z.object({userId:uuid,skill:trim(80)}),req); const row=await one(`INSERT INTO operator_skills(user_id,skill) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING *`,[d.userId,d.skill]); await audit('OPERATOR_SKILL_ADDED','USER',actor,d.userId,{skill:d.skill}); return res.status(201).json(row||{...d}); }
  const table=moduleTables[moduleName as keyof typeof moduleTables]; if(table){ const data=json(z.object({name:trim(120),color:z.string().regex(/^#[0-9a-f]{6}$/i).optional(),content:z.string().max(8000).optional(),body:z.string().max(8000).optional(),language:z.string().max(20).optional(),category:z.string().max(40).optional(),triggerType:z.string().max(80).optional(),conditions:z.record(z.string(),z.unknown()).optional(),actions:z.record(z.string(),z.unknown()).optional()}),req); let row; if(moduleName==='wallets') row=await one('INSERT INTO contact_wallets(name) VALUES($1) RETURNING *',[data.name]); else if(moduleName==='tags') row=await one('INSERT INTO contact_tags(name,color) VALUES($1,$2) RETURNING *',[data.name,data.color||'#176548']); else if(moduleName==='replies') row=await one('INSERT INTO quick_replies(title,content) VALUES($1,$2) RETURNING *',[data.name,data.content||'']); else if(moduleName==='templates') row=await one('INSERT INTO whatsapp_templates(name,language,category,body) VALUES($1,$2,$3,$4) RETURNING *',[data.name,data.language||'pt_BR',data.category||'UTILITY',data.body||'']); else if(moduleName==='automations') row=await one('INSERT INTO automation_rules(name,trigger_type,conditions,actions) VALUES($1,$2,$3,$4) RETURNING *',[data.name,data.triggerType||'MANUAL',data.conditions||{},data.actions||{}]); else if(moduleName==='campaigns') row=await one('INSERT INTO whatsapp_campaigns(name,segment,created_by) VALUES($1,$2,$3) RETURNING *',[data.name,data.conditions||{},actor.id]); await audit('WORKSPACE_RECORD_CREATED',moduleName.toUpperCase(),actor,row?.id); return res.status(201).json(row); }
  throw new HttpError(404,'Módulo não encontrado.');
}));
apiRouter.patch('/workspace/:module/:id', route(async (req,res)=>{
 const actor=await requireStaff(req,manager); const id=uuid.parse(req.params.id); const moduleName=req.params.module;
 if(moduleName==='contacts'){ const d=json(z.object({name:trim(255),email:z.email().max(255).nullable().optional(),phone:z.string().max(50).nullable().optional(),blocked:z.boolean().optional()}),req); const r=await one(`UPDATE contacts SET name=$1,email=$2,phone=$3,blocked_at=CASE WHEN $4 THEN coalesce(blocked_at,now()) ELSE NULL END WHERE id=$5 RETURNING id,name,email,phone,blocked_at AS "blockedAt"`,[d.name,d.email||null,d.phone||null,d.blocked||false,id]); if(!r)throw new HttpError(404,'Contato não encontrado.'); await audit(d.blocked?'CONTACT_BLOCKED':'CONTACT_UPDATED','CONTACT',actor,id); return res.json(r); }
 if(moduleName==='tickets'){ const d=json(z.object({status:z.enum(['OPEN','IN_PROGRESS','RESOLVED','CLOSED']).optional(),priority:z.enum(['LOW','NORMAL','HIGH','URGENT']).optional(),department:trim(100).optional(),assignedUserId:uuid.nullish().optional(),dispositionId:uuid.nullish().optional()}),req); const r=await one(`UPDATE conversation_tickets SET status=coalesce($1,status),priority=coalesce($2,priority),department=coalesce($3,department),assigned_user_id=coalesce($4,assigned_user_id),disposition_id=coalesce($5,disposition_id),updated_at=now() WHERE id=$6 RETURNING *`,[d.status,d.priority,d.department,d.assignedUserId,d.dispositionId,id]); if(!r)throw new HttpError(404,'Ticket não encontrado.'); await query('INSERT INTO ticket_events(ticket_id,actor_id,event_type,details) VALUES($1,$2,$3,$4)',[id,actor.id,'UPDATED',d]); await audit('TICKET_UPDATED','TICKET',actor,id,d); return res.json(r); }
 throw new HttpError(400,'Este módulo não permite edição por esta rota.');
}));
apiRouter.delete('/workspace/:module/:id', route(async (req,res)=>{ const actor=await requireStaff(req,manager); const id=uuid.parse(req.params.id); const moduleName=req.params.module; const config={wallets:'contact_wallets',tags:'contact_tags',replies:'quick_replies',templates:'whatsapp_templates',automations:'automation_rules',campaigns:'whatsapp_campaigns'} as const; const table=config[moduleName as keyof typeof config]; if(!table)throw new HttpError(400,'Este módulo não permite exclusão.'); const removed=await query(`DELETE FROM ${table} WHERE id=$1`,[id]); if(!removed.rowCount)throw new HttpError(404,'Registro não encontrado.'); await audit('WORKSPACE_RECORD_DELETED',moduleName.toUpperCase(),actor,id); res.json({success:true}); }));
apiRouter.post('/workspace/contacts/:id/relations',route(async(req,res)=>{const actor=await requireStaff(req,manager);const contactId=uuid.parse(req.params.id);const d=json(z.object({walletId:uuid.nullish(),tagId:uuid.nullish()}),req);if(!await one('SELECT id FROM contacts WHERE id=$1',[contactId]))throw new HttpError(404,'Contato não encontrado.');if(d.walletId)await query('INSERT INTO contact_wallet_members(contact_id,wallet_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[contactId,d.walletId]);if(d.tagId)await query('INSERT INTO contact_tag_links(contact_id,tag_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[contactId,d.tagId]);await audit('CONTACT_RELATION_ADDED','CONTACT',actor,contactId,d);res.json({success:true});}));
apiRouter.post('/workspace/campaigns/:id/dispatch',route(async(req,res)=>{const actor=await requireStaff(req,manager);if(!await channelEnabled('whatsapp'))throw new HttpError(409,'Ative o canal WhatsApp antes do disparo.');const campaignId=uuid.parse(req.params.id);const campaign=await one<{id:string;template_id:string|null;segment:Record<string,unknown>;status:string}>(`SELECT id,template_id,segment,status FROM whatsapp_campaigns WHERE id=$1`,[campaignId]);if(!campaign)throw new HttpError(404,'Campanha não encontrada.');if(!campaign.template_id)throw new HttpError(409,'Associe um template aprovado à campanha antes de disparar.');const template=await one<{body:string;provider_status:string}>(`SELECT body,provider_status FROM whatsapp_templates WHERE id=$1`,[campaign.template_id]);if(!template||template.provider_status!=='APPROVED')throw new HttpError(409,'O template precisa estar aprovado pela Meta.');const audience=await rows<{id:string;phone:string;name:string}>(`SELECT c.id,c.phone,c.name FROM contacts c WHERE c.phone IS NOT NULL AND c.blocked_at IS NULL AND ($1::text IS NULL OR EXISTS(SELECT 1 FROM contact_wallet_members m WHERE m.contact_id=c.id AND m.wallet_id=$1::uuid)) AND ($2::text IS NULL OR EXISTS(SELECT 1 FROM contact_tag_links t WHERE t.contact_id=c.id AND t.tag_id=$2::uuid)) ORDER BY c.id LIMIT 500`,[typeof campaign.segment.walletId==='string'?campaign.segment.walletId:null,typeof campaign.segment.tagId==='string'?campaign.segment.tagId:null]);await query(`UPDATE whatsapp_campaigns SET status='RUNNING' WHERE id=$1`,[campaignId]);let sent=0,failed=0;for(const contact of audience){await query(`INSERT INTO campaign_deliveries(campaign_id,contact_id,status) VALUES($1,$2,'PENDING') ON CONFLICT DO NOTHING`,[campaignId,contact.id]);try{await sendWhatsApp(contact.phone,template.body.replaceAll('{{nome}}',contact.name));await query(`UPDATE campaign_deliveries SET status='SENT',sent_at=now(),updated_at=now() WHERE campaign_id=$1 AND contact_id=$2`,[campaignId,contact.id]);sent++;}catch(error){await query(`UPDATE campaign_deliveries SET status='FAILED',error=$3,updated_at=now() WHERE campaign_id=$1 AND contact_id=$2`,[campaignId,contact.id,error instanceof Error?error.message.slice(0,300):'Falha no envio']);failed++;}}await query(`UPDATE whatsapp_campaigns SET status='COMPLETED' WHERE id=$1`,[campaignId]);await audit('WHATSAPP_CAMPAIGN_DISPATCHED','CAMPAIGN',actor,campaignId,{recipients:audience.length,sent,failed});res.json({recipients:audience.length,sent,failed});}));
apiRouter.post('/workspace/templates/sync',route(async(req,res)=>{const actor=await requireStaff(req,manager);const result=await listMetaTemplates();let synced=0;for(const item of result.data){const body=item.components.find(component=>component.type==='BODY')?.text||item.name;await query(`INSERT INTO whatsapp_templates(name,language,category,provider_status,body) VALUES($1,$2,$3,$4,$5) ON CONFLICT(name) DO UPDATE SET language=excluded.language,category=excluded.category,provider_status=excluded.provider_status,body=excluded.body,updated_at=now()`,[item.name,item.language,item.category,item.status,body]);synced++;}await audit('WHATSAPP_TEMPLATES_SYNCED','INTEGRATION',actor,undefined,{count:synced});res.json({synced});}));
apiRouter.post('/workspace/campaign-dispatch',route(async(req,res)=>{const actor=await requireStaff(req,manager);const id=uuid.parse(json(z.object({campaignId:uuid}),req).campaignId);const campaign=await one<{template_id:string|null;segment:Record<string,unknown>}>(`SELECT template_id,segment FROM whatsapp_campaigns WHERE id=$1`,[id]);if(!campaign)throw new HttpError(404,'Campanha não encontrada.');if(!campaign.template_id)throw new HttpError(409,'Associe um template aprovado antes de disparar.');const template=await one<{name:string;language:string;provider_status:string}>(`SELECT name,language,provider_status FROM whatsapp_templates WHERE id=$1`,[campaign.template_id]);if(!template||template.provider_status!=='APPROVED')throw new HttpError(409,'Template ainda não aprovado pela Meta.');const contacts=await rows<{id:string;phone:string;name:string}>(`SELECT c.id,c.phone,c.name FROM contacts c WHERE c.phone IS NOT NULL AND c.blocked_at IS NULL AND ($1::text IS NULL OR EXISTS(SELECT 1 FROM contact_wallet_members m WHERE m.contact_id=c.id AND m.wallet_id=$1::uuid)) AND ($2::text IS NULL OR EXISTS(SELECT 1 FROM contact_tag_links t WHERE t.contact_id=c.id AND t.tag_id=$2::uuid)) ORDER BY c.id LIMIT 500`,[typeof campaign.segment.walletId==='string'?campaign.segment.walletId:null,typeof campaign.segment.tagId==='string'?campaign.segment.tagId:null]);let sent=0,failed=0;for(const c of contacts){await query(`INSERT INTO campaign_deliveries(campaign_id,contact_id,status) VALUES($1,$2,'PENDING') ON CONFLICT DO NOTHING`,[id,c.id]);try{await sendWhatsAppTemplate(c.phone,template.name,template.language,c.name);await query(`UPDATE campaign_deliveries SET status='SENT',sent_at=now(),updated_at=now() WHERE campaign_id=$1 AND contact_id=$2`,[id,c.id]);sent++;}catch{await query(`UPDATE campaign_deliveries SET status='FAILED',updated_at=now() WHERE campaign_id=$1 AND contact_id=$2`,[id,c.id]);failed++;}}await query(`UPDATE whatsapp_campaigns SET status=$2,updated_at=now() WHERE id=$1`,[id,failed?'FAILED':'COMPLETED']);await audit('WHATSAPP_CAMPAIGN_DISPATCHED','CAMPAIGN',actor,id,{recipients:contacts.length,sent,failed});res.json({recipients:contacts.length,sent,failed});}));
apiRouter.patch('/workspace/campaigns/:id/template',route(async(req,res)=>{const actor=await requireStaff(req,manager);const campaignId=uuid.parse(req.params.id);const d=json(z.object({templateId:uuid,segment:z.record(z.string(),z.unknown()).optional()}),req);const template=await one('SELECT id FROM whatsapp_templates WHERE id=$1 AND provider_status=$2',[d.templateId,'APPROVED']);if(!template)throw new HttpError(409,'Selecione um template aprovado.');const row=await one(`UPDATE whatsapp_campaigns SET template_id=$1,segment=coalesce($2,segment),updated_at=now() WHERE id=$3 RETURNING *`,[d.templateId,d.segment||null,campaignId]);if(!row)throw new HttpError(404,'Campanha não encontrada.');await audit('CAMPAIGN_CONFIGURED','CAMPAIGN',actor,campaignId);res.json(row);}));
apiRouter.post('/campaign-dispatch',route(async(req,res)=>{const actor=await requireStaff(req,manager);const id=uuid.parse(json(z.object({campaignId:uuid}),req).campaignId);const campaign=await one<{template_id:string|null;segment:Record<string,unknown>}>(`SELECT template_id,segment FROM whatsapp_campaigns WHERE id=$1`,[id]);if(!campaign)throw new HttpError(404,'Campanha não encontrada.');if(!campaign.template_id)throw new HttpError(409,'Associe um template aprovado antes de disparar.');const template=await one<{name:string;language:string;provider_status:string}>(`SELECT name,language,provider_status FROM whatsapp_templates WHERE id=$1`,[campaign.template_id]);if(!template||template.provider_status!=='APPROVED')throw new HttpError(409,'Template ainda não aprovado pela Meta.');res.status(501).json({error:'Disparo disponível após homologar credenciais Meta.'});await audit('CAMPAIGN_DISPATCH_BLOCKED','CAMPAIGN',actor,id,{reason:'META_NOT_HOMOLOGATED'});}));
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
    const key = req.ip ?? 'unknown';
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
  const config = await getAIConfig();
  res.json({ status: 'healthy', database: 'connected', aiModel: config.model,
    aiStatus: !config.enabled ? 'DISABLED' : process.env.GEMINI_API_KEY ? 'CONFIGURED' : 'MISSING_KEY',
    timestamp: new Date().toISOString() });
}));
apiRouter.post('/auth/login', limited(15, 60_000), route(async (req, res) => {
  const data = json(z.object({ email, password: z.string().min(1).max(256) }), req);
  res.json({ user: await login(data.email, data.password, res) });
}));
apiRouter.get('/auth/me', route(async (req, res) => res.json(await requireStaff(req))));
apiRouter.post('/auth/logout', route(async (req, res) => {
  const user = await currentUser(req);
  if (user) await audit('USER_LOGOUT', 'AUTH', user, user.id);
  await logout(req, res);
  res.json({ success: true });
}));
apiRouter.get('/auth/users', route(async (req, res) => {
  await requireStaff(req);
  res.json(await rows<User>(`SELECT ${userColumns}, EXISTS(SELECT 1 FROM staff_sessions s WHERE s.user_id=u.id AND s.expires_at>now()) AS "isOnline"
    FROM users u WHERE is_active ORDER BY name`));
}));
apiRouter.post('/auth/users', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const data = json(z.object({ name: trim(255), email, password: z.string().min(12).max(256), department: trim(100),
    role: z.enum(['ADMIN','SUPERVISOR','AGENT','AUDITOR']) }), req);
  const user = await transaction(async () => {
    const profile = await one<User>(`INSERT INTO users AS u(name,email,password_hash,role,department)
      VALUES ($1,$2,$3,$4,$5) RETURNING ${userColumns}, false AS "isOnline"`, [data.name, data.email.toLowerCase(), await passwordHash(data.password), data.role, data.department]);
    await audit('USER_CREATED', 'AUTH', actor, profile?.id, { role: data.role });
    return profile;
  });
  res.status(201).json(user);
}));

apiRouter.get('/company', route(async (req,res) => { await requirePermission(req,'company.read'); res.json(await company.getCompany()); }));
apiRouter.put('/company', route(async (req,res) => {
  const actor = await requirePermission(req,'company.write');
  const body = json(z.object({ legalName: trim(255).optional(), displayName: trim(255).optional(), taxId: optional(40), timezone: timezone.optional(), address: z.record(z.string(),z.unknown()).optional(), settings: z.record(z.string(),z.unknown()).optional(), messages: z.record(z.string(),trim(8000)).optional(), hours: z.array(z.object({day:z.int().min(0).max(6),enabled:z.boolean(),opensAt:time.optional(),closesAt:time.optional()})).optional() }), req);
  res.json(await company.saveCompany(actor,body));
}));
apiRouter.get('/company/departments', route(async (req,res)=>{ await requirePermission(req,'company.read'); res.json(await company.listDepartments()); }));
apiRouter.post('/company/departments', route(async (req,res)=>{ const actor=await requirePermission(req,'company.write'); res.status(201).json(await company.saveDepartment(actor,json(z.object({name:trim(100),parentId:uuid.nullish(),color:z.string().regex(/^#[0-9a-f]{6}$/i).default('#0f766e'),schedule:z.record(z.string(),z.unknown()).optional(),settings:z.record(z.string(),z.unknown()).optional()}),req))); }));
apiRouter.put('/company/departments/:id', route(async (req,res)=>{ const actor=await requirePermission(req,'company.write'); res.json(await company.saveDepartment(actor,json(z.object({name:trim(100),parentId:uuid.nullish(),color:z.string().regex(/^#[0-9a-f]{6}$/i),schedule:z.record(z.string(),z.unknown()).optional(),settings:z.record(z.string(),z.unknown()).optional()}),req),uuid.parse(req.params.id))); }));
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
  const filters = z.object({ status: z.union([statuses,z.enum(['OPEN','DONE'])]).optional(),
    channel: channel.optional(), search: z.string().max(255).optional() }).parse(req.query);
  const list = await conversations.listConversations(filters.status, filters.channel, filters.search);
  const scoped = actor.role === 'AGENT' ? list.filter(item => item.department === actor.department || item.assignedUserId === actor.id) : list;
  const sensitive = await can(actor,'contacts.read_sensitive');
  res.json(scoped.map(item => redactConversation(item, sensitive)));
}));
apiRouter.get('/conversations/:id', route(async (req, res) => {
  const actor = await conversationActor(req);
  const id = req.params.id;
  const conversation = await conversations.getConversation(id);
  if (actor.role === 'AGENT' && conversation.department !== actor.department && conversation.assignedUserId !== actor.id) throw new HttpError(403,'Conversa fora da sua fila.');
  const sensitive = await can(actor,'contacts.read_sensitive');
  const canReadNotes = await can(actor, 'notes.read');
  if (!canReadNotes) await audit('SENSITIVE_ACCESS_REDACTED', 'CONVERSATION', actor, id, { fields: ['internalNotes', 'internalMessages'] });
  res.json({ conversation: redactConversation(conversation,sensitive), messages: await conversations.getMessages(id, canReadNotes),
    internalNotes: canReadNotes ? await conversations.getNotes(id) : [] });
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

apiRouter.get('/widget/config', route(async (_req, res) => res.json({
  enabled: await channelEnabled('widget'), consentVersion: consentVersion(), privacyUrl: process.env.WIDGET_PRIVACY_URL,
  pollMs: Math.max(1500, Math.min(60000, Number(process.env.POLL_INTERVAL_MS) || 5000)),
})));
apiRouter.post('/widget/conversations', widgetLimit, route(async (req, res) => {
  if (!await channelEnabled('widget')) throw new HttpError(503, 'O widget está desativado.');
  const data = json(z.object({ contactName: trim(255), contactEmail: email.optional(), consent: z.literal(true) }), req);
  const token = randomBytes(32).toString('hex');
  const conversation = await conversations.createConversation({ ...data, channel: 'WIDGET',
    subject: 'Atendimento pelo widget', consentVersion: consentVersion(), token }, await currentUser(req));
  res.status(201).json({ conversation: widgetCase(conversation), token });
}));

function widgetCase(conversation: Awaited<ReturnType<typeof conversations.getConversation>>) {
  const { id, contactName, status, channel: source, createdAt, lastMessageAt } = conversation;
  return { id, contactName, status, channel: source, createdAt, lastMessageAt };
}

apiRouter.get('/widget/conversations/:id', route(async (req, res) => {
  const id = req.params.id;
  await conversations.verifyWidget(id, widgetToken(req));
  res.json({ conversation: widgetCase(await conversations.getConversation(id)), messages: await conversations.getMessages(id, false) });
}));
apiRouter.post('/widget/conversations/:id/messages', widgetLimit, route(async (req, res) => {
  if (!await channelEnabled('widget')) throw new HttpError(503, 'O widget está desativado.');
  const id = req.params.id;
  await conversations.verifyWidget(id, widgetToken(req));
  const { content } = json(z.object({ content: messageText }), req);
  res.status(201).json(await conversations.receiveCustomer(id, content));
}));
apiRouter.post('/widget/conversations/:id/feedback', widgetLimit, route(async (req, res) => {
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
  res.status(201).json(await catalog.saveKnowledge(actor, json(knowledgeInput, req)));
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
  availability: optional(255), sustainability: optional(2000), isActive: z.boolean().default(true) });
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
const aiInput = z.object({ model: z.string().regex(/^gemini-[a-z0-9.-]+$/i).max(100), temperature: z.number().min(0).max(2),
  systemInstruction: trim(20_000), toneOfVoice: trim(500), confidenceThreshold: z.number().min(0).max(1),
  autoHandoffOnLowConfidence: z.boolean(), enabled: z.boolean(),
  businessHours: z.object({ timezone, days: z.array(z.int().min(0).max(6)).max(7), start: time, end: time })
    .refine(value => value.start < value.end, 'O horário de término deve ser posterior ao início.'),
  toolsEnabled: z.object({ catalogSearch: z.boolean(), knowledgeRAG: z.boolean(), commercialLead: z.boolean(), humanHandoff: z.boolean() }),
});
apiRouter.get('/ai/config', route(async (req, res) => {
  await requireStaff(req, manager);
  res.json(await getAIConfig());
}));
apiRouter.put('/ai/config', route(async (req, res) => {
  const actor = await requireStaff(req, manager);
  const config = json(aiInput, req);
  res.json(await transaction(async () => {
    await query('UPDATE ai_config SET settings=$1, updated_at=now()', [config]);
    await audit('AI_CONFIG_UPDATED', 'AI_CONFIG', actor, 'default', { model: config.model, enabled: config.enabled });
    return getAIConfig();
  }));
}));
apiRouter.post('/ai/simulate', route(async (req, res) => {
  await requireStaff(req, manager);
  const data = json(z.object({ message: messageText }), req);
  res.json(await geminiService.generateReply(data.message, []));
}));

apiRouter.get('/reports/overview', route(async (req, res) => {
  await requireStaff(req);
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
    await query('INSERT INTO retention_policy(days) VALUES ($1) ON CONFLICT(id) DO UPDATE SET days=excluded.days', [days]);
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
  await requireStaff(req);
  res.json(await operations.listDeliveries());
}));
const deliveryInput = z.object({ conversationId: optional(50), orderReference: trim(255), trackingCode: optional(255),
  status: z.enum(['PENDING','DISPATCHED','DELIVERED','ISSUE']) });
apiRouter.post('/deliveries', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  res.status(201).json(await operations.saveDelivery(actor, json(deliveryInput, req)));
}));
apiRouter.put('/deliveries/:id', route(async (req, res) => {
  const actor = await requireStaff(req, staffRoles);
  res.json(await operations.saveDelivery(actor, json(deliveryInput, req), uuid.parse(req.params.id)));
}));

apiRouter.get('/integrations', route(async (req, res) => {
  await requireStaff(req);
  res.json(await listIntegrations());
}));
apiRouter.put('/integrations/:channel', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const name = z.enum(channels).parse(req.params.channel);
  const { enabled } = json(z.object({ enabled: z.boolean() }), req);
  await transaction(async () => {
    await query('INSERT INTO channel_settings(channel,enabled) VALUES ($1,$2) ON CONFLICT(channel) DO UPDATE SET enabled=excluded.enabled', [name, enabled]);
    await audit('CHANNEL_CONFIGURATION_UPDATED', 'INTEGRATION', actor, name, { enabled });
  });
  res.json(await listIntegrations());
}));
apiRouter.post('/integrations/:channel/test', route(async (req, res) => {
  const actor = await requireStaff(req, administrator);
  const name = z.enum(channels).parse(req.params.channel);
  const ok = await testConnection(name);
  await transaction(async () => {
    await query(`INSERT INTO channel_settings(channel,enabled,tested_at,test_ok) VALUES ($1,$2,now(),$3)
      ON CONFLICT(channel) DO UPDATE SET tested_at=now(),test_ok=excluded.test_ok`, [name, await channelEnabled(name), ok]);
    await audit('CHANNEL_CONNECTION_TESTED', 'INTEGRATION', actor, name, { ok });
  });
  res.json(await listIntegrations());
}));
apiRouter.get('/integrations/whatsapp/webhook', route(async (req, res) => {
  const token = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (!token || req.query['hub.mode'] !== 'subscribe' || req.query['hub.verify_token'] !== token ||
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
  if (!verifyMetaSignature(raw, req.get('X-Hub-Signature-256'))) throw new HttpError(403, 'Assinatura inválida.');
  if (!await channelEnabled('whatsapp')) return res.sendStatus(200);
  const body = json(metaBody, req);
  for (const entry of body.entry) for (const { value } of entry.changes) {
    if (!process.env.WHATSAPP_PHONE_NUMBER_ID || value.metadata?.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
    for (const message of value.messages ?? []) {
      if (!message.text) continue;
      const conversation = await transaction(async () => {
        await query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', ['whatsapp:' + message.from]);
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
