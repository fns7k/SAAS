import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { createServer as createHttpServer, request as httpRequest, type Server } from 'node:http';
import { promisify } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { createApp } from '../server';
import vercelDispatch from '../api/dispatch';
import { provisionAdmin } from '../server/auth';
import { AICreditsExhausted, chargeAIRequest } from '../server/ai-credits';
import { enforceGrounding, resolveAIModel } from '../server/openai';
import { closeDatabase, initializeDatabase, query, vitazzaTenantId, withTenant } from '../server/db';
import { validateWebhookUrl } from '../server/webhooks';
import { integrationApiScopes, integrationProductsPath } from '../shared/integrationApi';
import { phoneNumberPattern } from '../shared/phone';
import type { AIConfiguration, Conversation, Delivery, KnowledgeDocument, Product, ReportMetrics, User, WidgetCase } from '../server/types';
import { DRIVE_COLLOR_IMAGE_BY_SKU, DRIVE_IMAGE_BY_MODEL, resolveProductImageUrl } from '../src/data/driveProductImages';
import { folderProductGroups } from '../src/data/folderProductGroups';
import { parseCsv } from '../src/utils/csv';

const external = process.env.TEST_DATABASE_URL;
if (process.env.TEST_OPENAI === 'true' && !process.env.OPENAI_API_KEY)
  throw new Error('Configure OPENAI_API_KEY para o teste real solicitado.');

async function run() {
  const phoneFieldPattern = new RegExp('^(?:' + phoneNumberPattern + ')$','v');
  assert.equal(phoneFieldPattern.test('+5511999999999'),true);
  assert.equal(phoneFieldPattern.test('5511999999999'),true);
  assert.equal(phoneFieldPattern.test('++5511999999999'),false);
  assert.equal(phoneFieldPattern.test('5512'),false);
  assert.equal((await validateWebhookUrl('https://104.20.23.154')).hostname,'104.20.23.154');
  assert.equal((await validateWebhookUrl('https://[2606:4700::6810:84e5]')).hostname,'[2606:4700::6810:84e5]');
  for (const url of ['https://127.0.0.1','https://10.0.0.1','https://[::1]','https://[fc00::1]','https://[::ffff:7f00:1]']) {
    await assert.rejects(validateWebhookUrl(url),/HTTPS públicos/);
  }
  const parsedCsv = parseCsv('\uFEFFNome;Email;Observação\r\n"Maria; Silva";maria@example.test;"Texto com ""aspas"""\r\n');
  assert.deepEqual(parsedCsv.headers,['Nome','Email','Observação']);
  assert.deepEqual(parsedCsv.rows,[['Maria; Silva','maria@example.test','Texto com "aspas"']]);
  assert.throws(() => parseCsv('nome,email\n"linha sem fechar,teste@example.test'),/aspas não fechadas/);
  const grounded = enforceGrounding({
    replyText:'A informação inventada é esta.',detectedIntent:'duvida',confidenceScore:0.9,
    sourceNumbers:[4],requestsHuman:false,requiresSources:true,resolved:true,
  },[]);
  assert.equal(grounded.missingSources,true);
  assert.match(grounded.replyText,/Não encontrei uma informação confirmada/);
  assert.deepEqual(grounded.sourcesCited,[]);
  assert.equal(resolveAIModel('PLAN','gpt-5-mini','essencial'),'gpt-5-nano');
  assert.equal(resolveAIModel('PLAN','gpt-5-nano','profissional'),'gpt-5-mini');
  assert.equal(resolveAIModel('CUSTOM','gpt-5-mini','essencial'),'gpt-5-mini');
  assert.equal(resolveAIModel('PLAN','legacy-model','outro','invalid'),'gpt-5-nano');
  console.log('✓ Leitura CSV com delimitador, aspas e resposta segura quando faltam fontes');

  const photoFiles = (await readdir('public/folder-vtzz/products')).filter(file => file.endsWith('.png')).sort();
  assert.equal(photoFiles.length, 79);
  assert.deepEqual(photoFiles, folderProductGroups.flatMap(group => group.skus.map(sku => sku + '.png')).sort());
  assert.equal(Object.keys(DRIVE_COLLOR_IMAGE_BY_SKU).length, 267);
  assert.equal(Object.keys(DRIVE_IMAGE_BY_MODEL).length, 49);
  assert.equal(resolveProductImageUrl(' 1496c-es '), '/folder-vtzz/products/1496C-ES.png');
  const modelPhoto = 'https://drive.google.com/thumbnail?id=1qvFrmKhQLpl9e3dskOErqikMnUUtK61r&sz=w640';
  assert.equal(resolveProductImageUrl('1306'), modelPhoto);
  assert.equal(resolveProductImageUrl(' 1306t-am ', modelPhoto), 'https://drive.google.com/thumbnail?id=1rjbhUKH53jDYHV5M3lQ1p0hqCqCIvPZ-&sz=w640');
  assert.equal(resolveProductImageUrl('1306T-ZZ'), undefined);
  assert.equal(resolveProductImageUrl('1306T-ZZ', modelPhoto), undefined);
  assert.equal(resolveProductImageUrl('1306T-ZZ', 'https://images.unsplash.com/tst'), undefined);
  assert.equal(resolveProductImageUrl('1306T-ZZ', 'https://example.test/custom.png'), 'https://example.test/custom.png');
  assert.equal(resolveProductImageUrl('1306T-ZZ', 'javascript:alert(1)'), undefined);
  console.log('✓ Acervo com 79 fotos locais, 267 variantes e 49 modelos e resolução exata por SKU');

  const pglite = external ? undefined : await PGlite.create();
  const socket = pglite && new PGLiteSocketServer({ db: pglite, host: '127.0.0.1', port: 0, maxConnections: 10 });
  let server: Server | undefined;
  let vercelServer: Server | undefined;
  try {
    if (socket) await socket.start();
    process.env.DATABASE_URL = external ?? 'postgresql://postgres:postgres@' + socket!.getServerConn() + '/postgres';
    process.env.SEED_VITAZZA = 'false';
    process.env.COOKIE_SECURE = 'false';
    process.env.SESSION_SECRET = randomBytes(32).toString('hex');
    process.env.SAAS_BASE_DOMAIN = 'localhost';
    process.env.ADMIN_EMAIL = 'admin@example.test';
    process.env.ADMIN_NAME = 'Equipe de teste';
    process.env.ADMIN_PASSWORD = 'senha-local-testes-2026';
    if (process.env.TEST_OPENAI !== 'true') delete process.env.OPENAI_API_KEY;

    if (external && (await query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' LIMIT 1")).rowCount)
      throw new Error('TEST_DATABASE_URL precisa apontar para um banco descartável e vazio.');
    if (pglite) {
      // The original Compose setup installed this schema before it had a migration ledger.
      await query(await readFile('database/migrations/001_initial_schema.sql', 'utf8'));
      await query("INSERT INTO product_categories(name) VALUES ('Categoria existente')");
    }
    const prepare = () => promisify(execFile)(process.execPath, ['--import', 'tsx', 'server/prepare.ts'], {
      env: { ...process.env, DATABASE_MIGRATION_URL: process.env.DATABASE_URL, APP_URL: 'http://localhost:3000' },
    });
    await prepare();
    const applied = () => query('SELECT name, applied_at FROM schema_migrations ORDER BY name').then(result => result.rows);
    const firstRun = await applied();
    assert.deepEqual(firstRun.map(row => row.name), (await readdir('database/migrations')).filter(name => name.endsWith('.sql')).sort());
    if (pglite) assert.equal((await query("SELECT 1 FROM product_categories WHERE name='Categoria existente'")).rowCount, 1);
    await prepare();
    assert.deepEqual(await applied(), firstRun);
    await initializeDatabase();
    await provisionAdmin();
    server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Endereço do servidor indisponível.');
    const root = 'http://127.0.0.1:' + address.port + '/api/v1';
    let cookie: string | undefined;
    let widgetToken: string | undefined;

    async function fetchWithHost(url:string, method:string, headers:Headers, body?:string) {
      return new Promise<Response>((resolve,reject) => {
        const request = httpRequest(url,{method,headers:Object.fromEntries(headers)}, response => {
          response.setEncoding('utf8');
          let text = '';
          response.on('data', chunk => { text += chunk; });
          response.once('error',reject);
          response.once('end',() => {
            const headers = new Headers();
            for (const [name,value] of Object.entries(response.headers)) {
              for (const part of Array.isArray(value) ? value : value ? [value] : []) headers.append(name,part);
            }
            resolve(new Response(text || null,{status:response.statusCode,headers}));
          });
        });
        request.once('error',reject);
        request.end(body);
      });
    }

    async function call<T = unknown>(path: string, expected: number, options: {
      method?: string; body?: unknown; role?: 'staff'|'widget'; cookieOverride?: string; host?: string;
      rawCookie?:string; authorization?:string; asyncWidgetReply?:boolean;
    } = {}) {
      const headers = new Headers();
      if (options.host) headers.set('Host', options.host);
      if (options.rawCookie) headers.set('Cookie', options.rawCookie);
      if (options.authorization) headers.set('Authorization', options.authorization);
      if (options.asyncWidgetReply) headers.set('X-Widget-Async-Reply','true');
      if (options.body !== undefined) headers.set('Content-Type', 'application/json');
      if (options.role === 'staff' && (options.cookieOverride ?? cookie)) headers.set('Cookie', (options.cookieOverride ?? cookie)!);
      if (options.role === 'widget' && widgetToken) headers.set('X-Widget-Token', widgetToken);
      const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
      const body = options.body === undefined ? undefined : JSON.stringify(options.body);
      const response = options.host ? await fetchWithHost(root+path,method,headers,body)
        : await fetch(root+path,{method,headers,body});
      const raw = await response.text();
      assert.equal(response.status, expected, path + ' ' + raw);
      return { data: (raw && response.headers.get('content-type')?.includes('json') ? JSON.parse(raw) : raw) as T, response };
    }

    const staff = { role: 'staff' } as const;
    const publicWidget = { role: 'widget' } as const;
    assert.equal((await call<{ database: string }>('/health',200)).data.database,'connected');
    await call('/conversations',401);
    await call('/auth/login',401,{ body: { email: process.env.ADMIN_EMAIL, password: 'inválida' } });
    const logged = await call<{ user: User }>('/auth/login',200,{ body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
    assert.match(logged.response.headers.get('set-cookie') ?? '', /SameSite=Lax/i);
    cookie = logged.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const admin = (await call<User>('/auth/me',200,staff)).data;
    assert.equal(admin.id,logged.data.user.id);
    assert.equal('password_hash' in admin,false);
    const publicPlans=(await call<Array<{slug:string;monthlyPriceCents:number;setupFeeCents:number|null;monthlyAICredits:number}>>('/public/plans',200)).data;
    assert.deepEqual(publicPlans.map(plan=>[plan.slug,plan.monthlyPriceCents,plan.setupFeeCents,plan.monthlyAICredits]),[
      ['essencial',9900,14900,3000],['profissional',24900,29900,10000],['enterprise',69900,null,50000],
    ]);
    const channelStatus=(await call<{channel:string;active:number;total:number}[]>('/channel-status',200,staff)).data;
    assert.deepEqual(channelStatus.map(item=>item.channel),['WHATSAPP','MESSENGER','INSTAGRAM','TELEGRAM','EMAIL','WIDGET']);
    const account=(await call<{name:string;id:string}>('/account',200,staff)).data;assert.ok(account.name&&account.id);
    const apiKey=(await call<{id:string;token:string;tokenPrefix:string}>('/api-keys',201,{...staff,body:{label:'Integração teste',scopes:integrationApiScopes}})).data;
    assert.ok(apiKey.token.startsWith('vza_'));assert.ok(apiKey.tokenPrefix);
    const bearer = {authorization:'Bearer ' + apiKey.token};
    const unsupportedKey = {label:'Escopo inexistente',scopes:['conversations.read']};
    await call('/api-keys',400,{...staff,body:unsupportedKey});
    await call('/workspace/api-keys',400,{...staff,body:unsupportedKey});
    await call(integrationProductsPath,401);
    await call('/integration-api/conversations',404,bearer);
    const legacyKey = (await call<{id:string;token:string}>('/workspace/api-keys',201,{...staff,body:{
      label:'Chave legada',scopes:integrationApiScopes,
    }})).data;
    await withTenant(vitazzaTenantId,() => query('UPDATE integration_api_keys SET scopes=$1 WHERE id=$2',[['conversations.read'],legacyKey.id]));
    const missingScope = await call<{error:string}>(integrationProductsPath,403,{authorization:'Bearer ' + legacyKey.token});
    assert.match(missingScope.data.error,/escopo products.read/);
    const docs = (await call<{integrationScopes:string[];endpoints:{path:string;authentication?:string}[]}>('/api/docs',200,staff)).data;
    assert.deepEqual(docs.integrationScopes,integrationApiScopes);
    assert.ok(docs.endpoints.some(item=>item.path===integrationProductsPath && item.authentication==='Bearer'));
    const oldPhoneProvider = process.env.PHONE_PROVIDER_URL;
    delete process.env.PHONE_PROVIDER_URL;
    try {
      const phoneResponse = await call<{error:string}>('/workspace/calls',503,{...staff,body:{phone:'+5511999999999'}});
      assert.match(phoneResponse.data.error,/Provedor telefônico não configurado/);
      await call('/workspace/calls',400,{...staff,body:{phone:'5512'}});
      assert.ok((await call<{status:string}[]>('/workspace/calls',200,staff)).data.some(item=>item.status==='FAILED'));
    } finally {
      if (oldPhoneProvider !== undefined) process.env.PHONE_PROVIDER_URL = oldPhoneProvider;
    }
    assert.ok((await call<Record<string,unknown>[]>('/agents/gallery',200,staff)).data.length>=2);
    assert.ok((await call<{baseUrl:string}>('/api/docs',200,staff)).data.baseUrl==='/api/v1');
    assert.deepEqual((await call<Conversation[]>('/conversations',200,staff)).data,[]);
    const emptyMetrics = (await call<ReportMetrics>('/reports/overview',200,staff)).data;
    assert.equal(emptyMetrics.totalConversations,0);
    assert.equal(emptyMetrics.averageCsat,null);
    assert.equal(emptyMetrics.avgFirstResponseTimeSeconds,null);
    console.log('✓ Preparação repetida, migrações registradas, dados existentes preservados e autenticação');

    await call('/company/departments',201,{ ...staff, body:{ name:'SAC' } });
    const agent = (await call<User>('/auth/users',201,{ ...staff, body: { name: 'Atendente de teste', email: 'agent@example.test',
      password: 'teste-agente-2026', role: 'AGENT', department: 'SAC' } })).data;
    const departmentRoster = (await call<Array<{name:string;memberCount:number}>>('/company/departments',200,staff)).data;
    assert.equal(departmentRoster.find(item=>item.name==='SAC')?.memberCount,1);
    const agentLogin = await call('/auth/login',200,{ body: { email: agent.email, password: 'teste-agente-2026' } });
    const agentCookie = agentLogin.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(agentCookie);
    const agentAccess = { ...staff, cookieOverride: agentCookie };
    await call('/channel-status',403,agentAccess);
    await call('/integrations',403,agentAccess);
    await call('/company/permissions/AGENT',400,{...staff,method:'PUT',body:{'module.integrations':true}});
    let supervisorCookie: string | undefined;
    for (const role of ['SUPERVISOR','AUDITOR'] as const) {
      const email = role.toLowerCase() + '@channels.example.test';
      const password = 'teste-perfil-canais-2026';
      await call('/auth/users',201,{...staff,body:{name:'Perfil teste '+role,email,password,role,department:'SAC'}});
      const result = await call('/auth/login',200,{body:{email,password}});
      const roleCookie = result.response.headers.get('set-cookie')?.split(';')[0];
      assert.ok(roleCookie);
      if (role === 'SUPERVISOR') supervisorCookie = roleCookie;
      const access = { ...staff, cookieOverride: roleCookie };
      await call('/channel-status',role === 'SUPERVISOR' ? 200 : 403,access);
      await call('/integrations',role === 'SUPERVISOR' ? 200 : 403,access);
      await call('/integrations/widget/test',403,{...access,body:{}});
    }
    assert.ok(supervisorCookie);
    const supervisorAccess = {...staff,cookieOverride:supervisorCookie};
    await call('/company/permissions/SUPERVISOR',200,{...staff,method:'PUT',body:{'module.inbox':false}});
    await call('/channel-status',200,supervisorAccess);
    await call('/company/permissions/SUPERVISOR',200,{...staff,method:'PUT',body:{'module.inbox':true,'module.integrations':false}});
    await call('/channel-status',403,supervisorAccess);
    await call('/integrations',403,supervisorAccess);
    await call('/company/permissions/SUPERVISOR',200,{...staff,method:'PUT',body:{'module.integrations':true}});
    await call('/company/permissions/AGENT',200,{...staff,method:'PUT',body:{'module.company':false}});
    await call('/company',403,agentAccess);
    await call('/company/dispositions',200,agentAccess);
    await call('/company/permissions/AGENT',200,{...staff,method:'PUT',body:{'module.company':true}});
    await call('/workspace/contacts',200,agentAccess);
    await call('/company/permissions/AGENT',403,{...agentAccess,method:'PUT',body:{'module.contacts':false}});
    await call('/company/permissions/AGENT',400,{...staff,method:'PUT',body:{'module.finance':true,'module.dashboard':true}});
    await call('/company/permissions/AGENT',200,{...staff,method:'PUT',body:{'module.contacts':false}});
    assert.equal((await call<{permissions:Record<string,boolean>}>('/auth/me',200,agentAccess)).data.permissions['module.contacts'],false);
    await call('/workspace/contacts',403,agentAccess);
    await call('/workspace/%63ontacts',403,agentAccess);
    await call('/workspace/tickets',200,agentAccess);
    await call('/workspace/contacts',200,staff);
    await call('/company/permissions/AGENT',200,{...staff,method:'PUT',body:{'module.contacts':true}});
    await call('/workspace/contacts',200,agentAccess);
    console.log('✓ Acesso por perfil aplicado à sessão ativa e às rotas de dados');
    await call('/workspace/contacts',201,{...staff,body:{name:'Contato sem e-mail'}});
    const workspaceContact = (await call<{id:string;name:string}>('/workspace/contacts',201,{...staff,body:{name:'Contato workspace',email:'workspace@example.test',phone:'5511999991111'}})).data;
    const contactRows = [
      {name:'Contato atualizado via CSV',email:'WORKSPACE@example.test',phone:'+55 (11) 99999-1111',companyName:'Empresa Importada',documentCpfCnpj:'12345678901',isBusiness:'sim'},
      {name:'Novo contato CSV',email:'novo@example.test',phone:'(11) 99999-2222',companyName:'Nova empresa',documentCpfCnpj:'11223344000155',isBusiness:'PJ'},
      {name:'Repetição CSV',email:'novo@example.test',phone:'5511999992222'},
      {name:'Sem identificador',email:'',phone:''},
    ];
    const contactPreview = (await call<Array<{status:string}>>('/workspace/contacts/import/preview',200,{...staff,body:contactRows})).data;
    assert.deepEqual(contactPreview.map(item=>item.status),['UPDATE','CREATE','SKIP','ERROR']);
    const contactImport = (await call<{created:number;updated:number;skipped:number}>('/workspace/contacts/import',200,
      {...staff,body:contactRows.slice(0,2)})).data;
    assert.deepEqual(contactImport,{created:1,updated:1,skipped:0});
    const importedContact = await query<{company_name:string;is_business:boolean}>(
      'SELECT company_name,is_business FROM contacts WHERE email=$1',['novo@example.test']);
    assert.equal(importedContact.rows[0].company_name,'Nova empresa');
    assert.equal(importedContact.rows[0].is_business,true);
    const workspaceWallet = (await call<{id:string}>('/workspace/wallets',201,{...staff,body:{name:'Carteira workspace'}})).data;
    const workspaceTag = (await call<{id:string}>('/workspace/tags',201,{...staff,body:{name:'VIP workspace',color:'#176548'}})).data;
    await call('/workspace/wallets',403,{...staff,cookieOverride:agentCookie,body:{name:'Carteira não autorizada'}});
    await call('/workspace/tags/'+workspaceTag.id,403,{...staff,cookieOverride:agentCookie,method:'DELETE'});
    await call('/workspace/contacts/'+workspaceContact.id+'/relations',200,{...staff,body:{walletId:workspaceWallet.id,tagId:workspaceTag.id}});
    const readGroups = () => call<Record<string,unknown>[]>('/workspace/contacts',200,staff)
      .then(result => result.data.find(item=>item.id===workspaceContact.id));
    const initiallyLinked = await readGroups();
    assert.deepEqual(initiallyLinked?.wallets,[{id:workspaceWallet.id,name:'Carteira workspace'}]);
    assert.deepEqual(initiallyLinked?.tags,[{id:workspaceTag.id,name:'VIP workspace',color:'#176548'}]);
    const secondWallet = (await call<{id:string}>('/workspace/wallets',201,{...staff,body:{name:'Carteira substituta'}})).data;
    await call('/workspace/contacts/'+workspaceContact.id+'/relations',200,{...staff,body:{walletIds:[secondWallet.id],tagIds:[]}});
    const workspaceContacts=(await call<Record<string,unknown>[]>('/workspace/contacts',200,staff)).data;
    const linkedContact=workspaceContacts.find(item=>item.id===workspaceContact.id);
    assert.ok(linkedContact && Array.isArray(linkedContact.wallets) && Array.isArray(linkedContact.tags));
    assert.deepEqual((linkedContact.wallets as Array<{id:string}>).map(item=>item.id),[secondWallet.id]);
    assert.deepEqual(linkedContact.tags,[]);
    await call('/workspace/contacts/'+workspaceContact.id+'/relations',200,{...staff,body:{walletIds:[secondWallet.id],tagIds:[workspaceTag.id]}});
    await call('/workspace/wallets/'+secondWallet.id,200,{...staff,method:'DELETE'});
    await call('/workspace/tags/'+workspaceTag.id,200,{...staff,method:'DELETE'});
    const unlinkedContact = await readGroups();
    assert.deepEqual(unlinkedContact?.wallets,[]);
    assert.deepEqual(unlinkedContact?.tags,[]);
    assert.ok(!(await call<{id:string}[]>('/workspace/wallets',200,staff)).data.some(item=>item.id===secondWallet.id));
    assert.ok(!(await call<{id:string}[]>('/workspace/tags',200,staff)).data.some(item=>item.id===workspaceTag.id));
    await call('/workspace/contacts/'+workspaceContact.id,200,{...staff,method:'PATCH',body:{name:'Contato bloqueado',blocked:true}});
    const updatedContact=(await call<Record<string,unknown>[]>('/workspace/contacts',200,staff)).data.find(item=>item.id===workspaceContact.id);
    assert.ok(updatedContact?.blockedAt);
    assert.equal(updatedContact?.email,'workspace@example.test');
    const quickReply=(await call<{id:string}>('/workspace/replies',201,{...staff,body:{name:'Saudação teste',content:'Olá {{nome}}'}})).data;
    assert.ok((await call<Record<string,unknown>[]>('/workspace/replies',200,staff)).data.some(item=>item.id===quickReply.id));
    const workspaceTemplate=(await call<{id:string;provider_status:string}>('/workspace/templates',201,{...staff,body:{name:'template teste',body:'Olá {{nome}}'}})).data;
    assert.equal(workspaceTemplate.provider_status,'DRAFT');
    const campaign=(await call<{id:string}>('/workspace/campaigns',201,{...staff,body:{name:'campanha teste'}})).data;
    await call('/campaign-dispatch',409,{...staff,body:{campaignId:campaign.id}});
    const company = (await call<{ displayName: string; timezone: string; hours: unknown[] }>('/company',200,staff)).data;
    assert.equal(company.timezone,'America/Sao_Paulo');
    await call('/company',200,{ ...staff, method:'PUT', body:{ displayName:'Vitazza Atendimento', settings:{ maxActivePerOperator: 2 } } });
    await call('/company',403,{ ...staff, cookieOverride: agentCookie, method:'PUT', body:{ displayName:'Não autorizado' } });
    await call('/billing',403,{ ...staff, cookieOverride: agentCookie });
    const billing = (await call<{ account: { planName: string }; invoices: unknown[] }>('/billing',200,staff)).data;
    assert.equal(billing.account.planName,'Vitazza inicial');
    const invoice = (await call<{ id: string }>('/billing/invoices',201,{ ...staff, body:{ reference:'FAT-TESTE-001', amount:199.9, dueDate:'2026-12-10', status:'OPEN' } })).data;
    assert.ok(invoice.id);
    await call('/billing/invoices/'+invoice.id,200,{ ...staff, method:'PUT', body:{ reference:'FAT-TESTE-001', amount:199.9, dueDate:'2026-12-10', status:'PAID' } });
    await call('/billing/communications',201,{ ...staff, body:{ subject:'Aviso de teste', content:'Comunicação financeira persistida.', channel:'SYSTEM' } });
    const department = (await call<{ id: string }>('/company/departments',201,{ ...staff, body:{ name:'Pós-venda', color:'#14532d' } })).data;
    assert.ok(department.id);
    const primaryAutomation = (await call<{id:string;name:string;conditions:{keyword:string};actions:{departmentId:string};enabled:boolean}>(
      '/workspace/automations',201,{...staff,body:{
        name:'Encaminhar orçamento',keyword:'orçamento',departmentId:department.id,enabled:true,
      }})).data;
    assert.deepEqual(
      (({id,name,conditions,actions,enabled})=>({id,name,conditions,actions,enabled}))(primaryAutomation),
      {id:primaryAutomation.id,name:'Encaminhar orçamento',conditions:{keyword:'orçamento'},
        actions:{type:'HANDOFF_TO_DEPARTMENT',departmentId:department.id},enabled:true},
    );
    await call('/workspace/automations/'+primaryAutomation.id,403,{...staff,cookieOverride:agentCookie,
      method:'PATCH',body:{name:'Sem permissão',keyword:'teste',departmentId:department.id,enabled:false}});
    await call('/workspace/automations/'+primaryAutomation.id,200,{...staff,method:'PATCH',body:{
      name:'Encaminhar vendas',keyword:'cotação',departmentId:department.id,enabled:false,
    }});
    const reloadedAutomations = (await call<Array<{id:string;name:string;conditions:{keyword:string};enabled:boolean}>>(
      '/workspace/automations',200,staff)).data;
    assert.ok(reloadedAutomations.some(rule=>rule.id===primaryAutomation.id&&rule.name==='Encaminhar vendas'
      &&rule.conditions.keyword==='cotação'&&!rule.enabled));
    console.log('✓ Criação e edição de automações com persistência após nova leitura');
    const holiday = (await call<{ id: string }>('/company/holidays',201,{ ...staff, body:{ name:'Feriado de teste', date:'2026-12-25', recurring:false } })).data;
    assert.ok(holiday.id);
    const unit = (await call<{ id: string }>('/company/units',201,{ ...staff, body:{ chatbotName:'Vitazza Mogi', internalName:'Mogi', address:{ city:'Mogi das Cruzes' }, departmentId:department.id } })).data;
    assert.ok(unit.id);
    await call('/company/departments/'+department.id,200,{ ...staff, method:'PUT', body:{ name:'Pos-venda Vitazza', color:'#14532d', settings:{ visibleInMenu:true, onlineOnly:true } } });
    assert.ok((await call<Array<{id:string;name:string}>>('/company/departments',200,staff)).data.some(item=>item.id===department.id&&item.name==='Pos-venda Vitazza'));
    await call('/company/units',400,{ ...staff, body:{ chatbotName:'Invalida', internalName:'Invalida', latitude:100 } });
    await call('/company/units/'+unit.id,200,{ ...staff, method:'PUT', body:{ chatbotName:'Vitazza Mogi', internalName:'Mogi das Cruzes', address:{ city:'Mogi das Cruzes',state:'SP' }, latitude:-23.52, longitude:-46.18, departmentId:department.id, active:true } });
    assert.ok((await call<Array<{id:string;internalName:string}>>('/company/units',200,staff)).data.some(item=>item.id===unit.id&&item.internalName==='Mogi das Cruzes'));
    await call('/company/units/'+unit.id,200,{ ...staff, method:'DELETE' });
    await call('/company/holidays/'+holiday.id,200,{ ...staff, method:'DELETE' });
    await call('/company/departments/'+department.id,200,{ ...staff, method:'DELETE' });
    await call('/ai/config',403,{ ...staff, cookieOverride: agentCookie });

    const productBody = { name: 'Produto de teste', sku: 'TST-2026', category: 'Teste', description: 'Boleira de vidro para homologação',
      material: 'Vidro', availability: 'Disponível', sustainability: 'Embalagem de papelão reaproveitado', validationStatus: 'CUSTOM' };
    const customPhoto = 'https://example.test/produto.png';
    const product = (await call<Product>('/products',201,{ ...staff, body: { ...productBody, imageUrl: ' ' + customPhoto + ' ' } })).data;
    const productRows = [
      {sku:'tst-2026',name:'Produto atualizado por CSV',category:'Teste',description:'Dados atualizados',material:'Vidro',validationStatus:'CUSTOM',isActive:'true'},
      {sku:'BULK-1',name:'Produto importado',category:'Teste',description:'Novo produto',material:'Vidro',validationStatus:'PENDING_VALIDATION',isActive:'false'},
      {sku:'BULK-1',name:'SKU repetido',category:'Teste',description:'Ignorar repetição',material:'Vidro'},
    ];
    const productPreview = (await call<Array<{status:string}>>('/products/import/preview',200,{...staff,body:productRows})).data;
    assert.deepEqual(productPreview.map(item=>item.status),['UPDATE','CREATE','SKIP']);
    const productImport = (await call<{created:number;updated:number;skipped:number}>('/products/import',200,
      {...staff,body:productRows.slice(0,2)})).data;
    assert.deepEqual(productImport,{created:1,updated:1,skipped:0});
    assert.equal((await call<Product>('/products/BULK-1',200,staff)).data.isActive,false);
    const integrationProducts = (await call<{sku:string}[]>(integrationProductsPath,200,bearer)).data;
    assert.ok(integrationProducts.some(item=>item.sku==='TST-2026'));
    assert.ok(!integrationProducts.some(item=>item.sku==='BULK-1'));
    assert.equal(product.imageUrl, customPhoto);
    await call('/products',409,{ ...staff, body: productBody });
    const updates = { ...productBody, availability: 'Sob encomenda' };
    await call('/products/' + product.id,200,{ ...staff, method: 'PUT', body: updates });
    const updatedProduct = (await call<Product>('/products/TST-2026',200,staff)).data;
    assert.equal(updatedProduct.availability,'Sob encomenda');
    assert.equal(updatedProduct.imageUrl, customPhoto);
    await call('/products/' + product.id,400,{ ...staff, method: 'PUT', body: { ...updates, imageUrl: 'javascript:alert(1)' } });
    const removedPhoto = (await call<Product>('/products/' + product.id,200,{ ...staff, method: 'PUT', body: { ...updates, imageUrl: null } })).data;
    assert.equal(removedPhoto.imageUrl, null);

    const docBody = { title: 'Vitazza Teste — política de reciclagem', category: 'Sustentabilidade',
      content: 'Amostra de homologação: o índice busca fachadas fotovoltaicas e reciclagem de cacos.', isVerified: true };
    const doc = (await call<KnowledgeDocument>('/knowledge',201,{ ...staff, body: docBody })).data;
    const search = (text: string) => call<{ contextText: string; citations: { documentId: string }[]; confidenceScore: number }>('/knowledge/search',200,{ ...staff, body: { query: text } });
    for (const question of ['onde fica a loja', 'onde fica a empresa', 'Em que cidade vocês ficam?']) {
      const location = (await search(question)).data;
      assert.match(location.contextText, /^\[1\] Política comercial e atendimento Vitazza\n.*Mogi das Cruzes/);
      assert.doesNotMatch(location.contextText, /\[\d+\] Sustentabilidade e materiais Vitazza/);
    }
    assert.equal((await search('fotovoltaicas')).data.citations[0].documentId,doc.id);
    assert.equal((await search('TST-2026')).data.citations[0].documentId,product.id);
    assert.equal((await search('papelão')).data.citations[0].documentId,product.id);
    assert.equal((await search('hiperboloide')).data.citations.length,0);
    await call('/knowledge/' + doc.id,200,{ ...staff, method: 'PUT', body: { ...docBody, content: 'A fábrica de teste usa cacos reciclados.' } });
    assert.equal((await search('fotovoltaicas')).data.citations.length,0);
    assert.equal((await search('fábrica de teste')).data.citations[0].documentId,doc.id);
    console.log('✓ CRUD de catálogo e conhecimento, indexação e recuperação SQL');

    const config = (await call<AIConfiguration>('/ai/config',200,staff)).data;
    await call('/ai/config',200,{ ...staff, method: 'PUT', body: { ...config, confidenceThreshold: 0.7, enabled: true } });
    if (process.env.TEST_OPENAI === 'true') {
      const reply = (await call<{ replyText: string; sourcesCited: { documentId: string }[] }>(
        '/ai/simulate',200,{ ...staff, body: { message: 'O que a fábrica de teste usa segundo a política sobre cacos reciclados? Cite a fonte.' } })).data;
      assert.ok(reply.replyText);
      assert.ok(reply.sourcesCited.some(source => source.documentId === doc.id));
      console.log('✓ OpenAI real com fonte recuperada');
    } else {
      await call('/ai/simulate',503,{ ...staff, body: { message: 'cacos reciclados' } });
      console.log('✓ IA sem credencial retorna 503. OpenAI real requer TEST_OPENAI=true.');
    }

    const data = { contactName: 'Visitante de teste', contactEmail: 'titular@example.test', consent: true };
    await call('/widget/conversations',400,{ body: { ...data, consent: false } });
    const session = (await call<{ conversation: WidgetCase; token: string }>('/widget/conversations',201,{ body: data })).data;
    widgetToken = session.token;
    const id = session.conversation.id;
    const widgetCase = '/widget/conversations/' + id;
    const staffCase = '/conversations/' + id;
    await call(widgetCase,404);
    await call(staffCase,401,publicWidget);
    const received = await call<{ message:{id:string}; handoffTriggered: boolean; aiReply: unknown }>(widgetCase + '/messages',201,
      { ...publicWidget, body: { content: 'Quero falar com um atendente humano.' } });
    assert.equal(received.data.handoffTriggered,true);
    assert.equal(received.data.aiReply,null);
    const queue = (await call<Conversation[]>('/conversations?status=WAITING_FOR_HUMAN&search=' + encodeURIComponent('#' + id),200,staff)).data;
    assert.equal(queue[0].id,id);
    assert.equal((await call<Conversation[]>('/conversations?search=EXPLICIT_REQUEST',200,staff)).data[0].id,id);
    await call(staffCase + '/messages',409,{ ...staff, body: { content: 'Antes de assumir' } });
    await call(staffCase + '/take',200,{ ...staff, body: { agentId: 'ignorado' } });
    await call(staffCase + '/notes',201,{ ...staff, body: { content: 'Nota restrita à equipe' } });
    await call(staffCase + '/messages',201,{ ...staff, body: { content: 'Resposta oficial da equipe' } });
    await call(widgetCase + '/messages',201,{ ...publicWidget, body: { content: 'O atendente está vendo?' } });
    const thread = (await call<{ messages: { id:string; content: string; senderType: string }[]; internalNotes?: unknown; conversation: WidgetCase }>(widgetCase,200,publicWidget)).data;
    assert.equal(thread.internalNotes,undefined);
    assert.equal(thread.messages.some(message => message.content === 'Nota restrita à equipe' || message.senderType === 'BOT'),false);
    assert.equal(thread.messages.some(message => message.content === 'Resposta oficial da equipe'),true);
    const delta = (await call<{messages:{content:string}[]}>(widgetCase + '?after=' + received.data.message.id,200,publicWidget)).data;
    assert.equal(delta.messages.some(message => message.content === 'Quero falar com um atendente humano.'),false);
    assert.equal(delta.messages.at(-1)?.content,'O atendente está vendo?');
    // A cursor from another conversation must degrade to the full thread instead of leaking or truncating.
    assert.equal((await call<{messages:{content:string}[]}>(widgetCase + '?after=' + randomUUID(),200,publicWidget))
      .data.messages.some(message => message.content === 'Quero falar com um atendente humano.'),true);
    // A malformed cursor is ignored rather than rejected, so a stale client can always recover.
    assert.equal((await call<{messages:{content:string}[]}>(widgetCase + '?after=nao-e-uuid',200,publicWidget))
      .data.messages.some(message => message.content === 'Quero falar com um atendente humano.'),true);
    // The staff endpoint must honour the same incremental contract.
    const staffDelta = (await call<{messages:{content:string}[]}>(staffCase + '?after=' + received.data.message.id,200,staff)).data;
    assert.equal(staffDelta.messages.some(message => message.content === 'Quero falar com um atendente humano.'),false);
    assert.equal(staffDelta.messages.some(message => message.content === 'Nota restrita à equipe'),false);
    const privateThread = (await call<{ conversation: Conversation; internalNotes: { content: string }[] }>(staffCase,200,staff)).data;
    assert.equal(privateThread.conversation.assignedUserId,admin.id);
    assert.equal(privateThread.internalNotes[0].content,'Nota restrita à equipe');
    const queues = (await call<Array<{name:string; assigneeIds:string[]}>>('/conversations/transfer-queues',200,staff)).data;
    assert.ok(queues.find(queue => queue.name === 'SAC')?.assigneeIds.includes(agent.id));
    assert.equal(queues.find(queue => queue.name === 'Atendimento Geral')?.assigneeIds.includes(agent.id),false);
    await call(staffCase + '/transfer',200,{ ...staff, body: { assignedUserId: agent.id, department: 'SAC' } });
    await call(staffCase + '/messages',409,{ ...staff, body: { content: 'Sem atribuição' } });
    await call(staffCase + '/return-to-bot',200,{ ...staff, cookieOverride: agentCookie, body: {} });
    await call(staffCase + '/take',200,{ ...staff, cookieOverride: agentCookie, body: {} });
    await call(staffCase + '/status',200,{ ...staff, cookieOverride: agentCookie, method: 'PATCH', body: { status: 'RESOLVED' } });
    await call(widgetCase + '/messages',409,{ ...publicWidget, body: { content: 'Encerrado' } });
    await call(widgetCase + '/feedback',201,{ ...publicWidget, body: { rating: 5 } });
    await call(widgetCase + '/feedback',409,{ ...publicWidget, body: { rating: 4 } });

    const report = (await call<ReportMetrics>('/reports/overview',200,staff)).data;
    assert.equal(report.resolvedByHuman,1);
    assert.equal(report.transferredToHuman,1);
    assert.equal(report.averageCsat,5);
    assert.ok(report.avgFirstResponseTimeSeconds !== null);
    assert.equal((await call<ReportMetrics>('/reports/overview?from=2000-01-01&to=2000-01-02',200,staff)).data.totalConversations,0);
    console.log('✓ Conversa, busca, fila, handoff, pausa da IA, notas restritas, reatribuição, resolução e KPIs');

    // Fast send: the customer message is confirmed and persisted before any AI work starts.
    const fastSession = (await call<{ conversation: WidgetCase; token: string }>('/widget/conversations',201,{ body: data })).data;
    const outerToken = widgetToken;
    widgetToken = fastSession.token;
    const fastPath = '/widget/conversations/' + fastSession.conversation.id;
    const fast = await call<{ message: { id: string; senderType: string }; aiReply: unknown; pendingResponse?: boolean }>(
      fastPath + '/messages',201,{ ...publicWidget, body: { content: 'Preciso de ajuda com meu pedido.' }, asyncWidgetReply: true });
    assert.equal(fast.data.pendingResponse,true);
    assert.equal(fast.data.aiReply,null);
    assert.equal(fast.data.message.senderType,'CUSTOMER');
    // The message is already readable by the team while the reply is still being produced.
    const fastCase = (await call<{ messages: { content: string }[] }>(fastPath,200,publicWidget)).data;
    assert.equal(fastCase.messages.at(-1)?.content,'Preciso de ajuda com meu pedido.');
    // Without OPENAI_API_KEY the AI step fails and the conversation must fall back to a human.
    const fastReply = (await call<{ handoffTriggered: boolean }>(fastPath + '/respond',200,
      { ...publicWidget, body: { messageId: fast.data.message.id } })).data;
    assert.equal(fastReply.handoffTriggered,true);
    // Replaying the same message id must not duplicate anything.
    const replay = (await call<{ handoffTriggered: boolean; aiReply: unknown }>(fastPath + '/respond',200,
      { ...publicWidget, body: { messageId: fast.data.message.id } })).data;
    assert.equal(replay.handoffTriggered,false);
    assert.equal(replay.aiReply,null);
    const replayCase = (await call<{ conversation: WidgetCase; messages: { content: string }[] }>(fastPath,200,publicWidget)).data;
    assert.equal(replayCase.conversation.status,'WAITING_FOR_HUMAN');
    assert.equal(replayCase.messages.filter(message => message.content === 'Preciso de ajuda com meu pedido.').length,1);
    // A message id from another conversation must not be answerable through this session.
    await call(fastPath + '/respond',404,{ ...publicWidget, body: { messageId: received.data.message.id } });
    // An unknown id is rejected, and a malformed one is rejected by schema validation.
    await call(fastPath + '/respond',404,{ ...publicWidget, body: { messageId: randomUUID() } });
    await call(fastPath + '/respond',400,{ ...publicWidget, body: { messageId: 'nao-e-uuid' } });
    widgetToken = outerToken;
    console.log('✓ Envio rápido confirmado, resposta assíncrona, transbordo por falha da IA e retomada idempotente');

    const delivery = (await call<Delivery>('/deliveries',201,{ ...staff, body: { conversationId: id, orderReference: 'PED-TESTE', status: 'PENDING' } })).data;
    await call('/deliveries/' + delivery.id,200,{ ...staff, method: 'PUT', body: { ...delivery, status: 'DELIVERED' } });
    await call('/integrations/widget',200,{ ...staff, method: 'PUT', body: { enabled: false } });
    await call('/widget/conversations',503,{ body: data });
    await call('/integrations/widget',200,{ ...staff, method: 'PUT', body: { enabled: true } });
    await call('/integrations/whatsapp/webhook',403,{ body: { entry: [] } });
    const secret = randomBytes(24).toString('hex');
    const verify = randomBytes(24).toString('hex');
    process.env.WHATSAPP_APP_SECRET = secret;
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = verify;
    process.env.WHATSAPP_PHONE_NUMBER_ID = '10001';
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    const whatsapp = '/integrations/whatsapp/webhook';
    assert.equal((await call(whatsapp + '?hub.mode=subscribe&hub.verify_token=' + verify + '&hub.challenge=accepted',200)).data,'accepted');
    const phone = '551100001234';
    const payload = JSON.stringify({ entry: [{ changes: [{ value: {
      metadata: { phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID },
      contacts: [{ wa_id: phone, profile: { name: 'Contato de teste Meta' } }],
      messages: [{ id: 'event-test-1', from: phone, text: { body: 'Quero falar com um atendente humano.' } }],
    } }] }] });
    const signature = 'sha256=' + createHmac('sha256',secret).update(payload).digest('hex');
    for (let i = 0; i < 2; i++) {
      const sent = await fetch(root + whatsapp, { method: 'POST', body: payload,
        headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature } });
      assert.equal(sent.status,200,await sent.text());
    }
    const cases = (await call<Conversation[]>('/conversations?channel=WHATSAPP&search=' + phone,200,staff)).data;
    assert.equal(cases.length,1);
    const history = (await call<{ messages: unknown[] }>('/conversations/' + cases[0].id,200,staff)).data;
    assert.equal(history.messages.length,1);
    const whatsappAccess = (await call<{ id: string }>('/privacy/requests',201,{ ...staff,
      body: { contactName: 'Contato de teste Meta', contactPhone: phone, requestType: 'ACCESS' } })).data;
    const whatsappData = (await call<{ contacts: { phone: string }[] }>('/privacy/requests/' + whatsappAccess.id + '/export',200,
      { ...staff, body: { confirm: true } })).data;
    assert.equal(whatsappData.contacts[0].phone,phone);
    const rectification = (await call<{ id: string }>('/privacy/requests',201,{ ...staff,
      body: { contactName: 'Contato de teste Meta', contactPhone: phone, requestType: 'RECTIFICATION' } })).data;
    await call('/privacy/requests/' + rectification.id,200,{ ...staff, method: 'PATCH',
      body: { status: 'COMPLETED', confirm: true, changes: { contactName: 'Contato corrigido' } } });
    assert.equal((await call<{ conversation: Conversation }>('/conversations/' + cases[0].id,200,staff)).data.conversation.contactName,'Contato corrigido');
    const anonymization = (await call<{ id: string }>('/privacy/requests',201,{ ...staff,
      body: { contactName: 'Contato corrigido', contactPhone: phone, requestType: 'ANONYMIZATION' } })).data;
    await call('/privacy/requests/' + anonymization.id,200,{ ...staff, method: 'PATCH',
      body: { status: 'COMPLETED', confirm: true } });
    const anonymous = (await call<{ conversation: Conversation; messages: unknown[] }>('/conversations/' + cases[0].id,200,staff)).data;
    assert.equal(anonymous.conversation.contactPhone,null);
    assert.equal(anonymous.messages.length,0);
    const privacyRequest = (requestType: string) => call<{ id: string }>('/privacy/requests',201,{ ...staff,
      body: { contactName: data.contactName, contactEmail: data.contactEmail, requestType } });
    const access = (await privacyRequest('ACCESS')).data;
    await call('/privacy/requests/' + access.id + '/export',400,{ ...staff, body: { confirm: false } });
    const exported = (await call<{ contacts: { consent_at: string }[]; messages: unknown[] }>('/privacy/requests/' + access.id + '/export',200,{ ...staff, body: { confirm: true } })).data;
    assert.ok(exported.contacts[0].consent_at);
    assert.ok(exported.messages.length > 0);
    assert.equal(JSON.stringify(exported).includes('Nota restrita à equipe'),false);
    assert.equal(JSON.stringify(exported).includes('widget_token_hash'),false);
    const deletion = (await privacyRequest('DELETION')).data;
    const deletePath = '/privacy/requests/' + deletion.id;
    await call(deletePath,400,{ ...staff, method: 'PATCH', body: { status: 'COMPLETED' } });
    await call(deletePath,200,{ ...staff, method: 'PATCH', body: { status: 'COMPLETED', confirm: true } });
    await call(widgetCase,404,publicWidget);
    await call(staffCase,404,staff);
    await call('/privacy/retention',200,{ ...staff, method: 'PUT', body: { days: 90 } });
    await call('/privacy/retention/apply',200,{ ...staff, body: { confirm: true } });
    await call('/products/' + product.id,200,{ ...staff, method: 'DELETE' });
    const bulkProduct = (await call<Product>('/products/BULK-1',200,staff)).data;
    await call('/products/' + bulkProduct.id,200,{ ...staff, method: 'DELETE' });
    await call('/knowledge/' + doc.id,200,{ ...staff, method: 'DELETE' });
    // The production catalogue/RAG baseline is installed by migration 005.
    // Deleting the test document must not remove approved Vitazza sources.
    assert.equal((await search('Conteúdo de teste do documento')).data.citations.length,0);
    const events = (await call<{ action: string; userId: string }[]>('/audit-logs?limit=200&search=' + admin.email,200,staff)).data;
    for (const action of ['USER_LOGIN_SUCCESS','INTERNAL_NOTE_ADDED','CONVERSATION_TAKEN_BY_AGENT','AI_CONFIG_UPDATED','PRODUCT_CREATED',
      'PRODUCT_DELETED','KNOWLEDGE_UPDATED','LGPD_DATA_EXPORTED','LGPD_DATA_DELETED','DELIVERY_UPDATED']) {
      assert.ok(events.some(event => event.action === action && event.userId === admin.id), action);
    }
    const migrations = (await readdir('database/migrations')).filter(name => name.endsWith('.sql')).sort();
    const appliedMigrations = await query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name');
    assert.deepEqual(appliedMigrations.rows.map(row => row.name), migrations);
    process.env.SEED_VITAZZA = 'true';
    await initializeDatabase();
    await initializeDatabase();
    const seed = (await call<KnowledgeDocument[]>('/knowledge',200,staff)).data;
    assert.ok(seed.length >= 2);
    assert.ok((await search('Guttermann')).data.citations.length > 0);
    assert.match((await search('Qual é o endereço da empresa?')).data.contextText,
      /^\[1\] Endereço da Vitazza.*\n.*Rua Guttermann/);
    await call('/knowledge/' + seed[0].id,200,{ ...staff, method: 'DELETE' });
    await initializeDatabase();
    assert.ok((await call<KnowledgeDocument[]>('/knowledge',200,staff)).data.length >= 1);

    const tenantId = '00000000-0000-4000-8000-000000000001';
    const grantPath = '/master/tenants/' + tenantId + '/ai-credit-grants';
    const grantBody = { credits: 2, reference: 'pedido-teste' };
    await call(grantPath,403,{ ...staff, body: grantBody });
    await query('INSERT INTO platform_administrators(user_id) VALUES ($1)', [admin.id]);
    const {lead:commercialLead}=(await call<{lead:{id:string}}>('/public/leads',201,{body:{
      name:'Demonstração teste',company:'Empresa teste',whatsapp:'+5511999999999',email:'lead@example.test',
      planSlug:'essencial',message:'Interesse em demonstração',
    }})).data;
    await call('/master/commercial-leads/'+commercialLead.id,200,{...staff,method:'PATCH',body:{status:'CONTACTED'}});
    assert.ok((await call<Array<{id:string;status:string}>>('/master/commercial-leads',200,staff))
      .data.some(lead=>lead.id===commercialLead.id&&lead.status==='CONTACTED'));
    const {lead:enterpriseLead}=(await call<{lead:{id:string}}>('/public/leads',201,{body:{
      name:'Enterprise teste',company:'Empresa teste',whatsapp:'+5511999999999',email:'enterprise@example.test',
      planSlug:'Enterprise / White-Label (R$ 999+/mês)',message:'Proposta White-Label',
    }})).data;
    await call('/public/leads',201,{body:{
      name:'Profissional teste',company:'Empresa teste',whatsapp:'+5511999999999',email:'pro@example.test',
      planSlug:'Profissional (R$ 400/mês)',
    }});
    assert.ok((await call<Array<{id:string;planSlug:string|null}>>('/master/commercial-leads',200,staff))
      .data.some(lead=>lead.id===enterpriseLead.id&&lead.planSlug==='enterprise'));
    const {lead:packageLead}=(await call<{lead:{id:string}}>('/public/leads',201,{body:{
      name:'Recarga teste',company:'Empresa teste',whatsapp:'+5511999999999',email:'recarga@example.test',
      extraPackage:'credits-3000',message:'Solicitação de recarga',
    }})).data;
    await call('/public/leads',400,{body:{
      name:'Lead inválido',company:'Empresa teste',whatsapp:'+5511999999999',email:'invalido@example.test',
      planSlug:'essencial',extraPackage:'credits-3000',
    }});
    assert.ok((await call<Array<{id:string;extraPackage:string}>>('/master/commercial-leads',200,staff))
      .data.some(lead=>lead.id===packageLead.id&&lead.extraPackage==='credits-3000'));
    const tenantAdmin = {name:'Admin próprio',role:'ADMIN',department:'Atendimento Geral',
      email:'tenant-admin@example.test',password:'senha-teste-admin-2026'};
    await call('/auth/users',201,{...staff,body:tenantAdmin});
    const tenantAdminLogin = await call('/auth/login',200,{body:tenantAdmin});
    const tenantAdminCookie = tenantAdminLogin.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(tenantAdminCookie);
    await call('/auth/users/'+admin.id,403,{...staff,cookieOverride:tenantAdminCookie,method:'PUT',
      body:{...tenantAdmin,email:admin.email,active:true}});
    await call(grantPath,200,{ ...staff, body: grantBody });
    await call(grantPath,200,{ ...staff, body: grantBody });
    await call(grantPath,409,{ ...staff, body: { ...grantBody, credits: 3 } });
    const currentMonthUsage = await query<{ used: number }>(`SELECT coalesce(sum(monthly_credits),0)::int AS used
      FROM ai_usage_logs WHERE tenant_id=$1 AND period_start=date_trunc('month', now() AT TIME ZONE 'UTC')::date`, [tenantId]);
    await query('UPDATE tenant_subscriptions SET ai_credit_override=$2 WHERE tenant_id=$1',
      [tenantId, currentMonthUsage.rows[0].used + 1]);
    let providerCalls = 0;
    const consume = (totalTokenCount: number) => chargeAIRequest({ tenantId, requestId: randomUUID(), model: 'openai-test' },
      async () => {
        providerCalls++;
        return { usage: { inputTokens: 500, outputTokens: 200, totalTokens: totalTokenCount } };
      });
    await consume(1001);
    const balances = await Promise.allSettled([consume(1001), consume(1001)]);
    assert.equal(providerCalls, 2);
    const refused = balances.find(result => result.status === 'rejected');
    assert.ok(refused?.reason instanceof AICreditsExhausted, String(refused?.reason));
    const ledger = await query(`SELECT prompt_tokens,completion_tokens,monthly_credits,extra_credits,overage_credits
      FROM ai_usage_logs WHERE tenant_id=$1 AND model_name='openai-test' ORDER BY monthly_credits DESC`, [tenantId]);
    assert.deepEqual(ledger.rows, [
      { prompt_tokens: 500, completion_tokens: 200, monthly_credits: 1, extra_credits: 1, overage_credits: 0 },
      { prompt_tokens: 500, completion_tokens: 200, monthly_credits: 0, extra_credits: 1, overage_credits: 1 },
    ]);
    const fallback = 'A equipe vai continuar este atendimento.';
    await call('/ai/credits/fallback',200,{ ...staff, method: 'PUT', body: { message: fallback } });
    assert.equal((await call<{ exhausted: boolean }>('/ai/credits',200,staff)).data.exhausted, true);
    const fallbackSession = (await call<{ conversation: WidgetCase; token: string }>('/widget/conversations',201,{ body: data })).data;
    widgetToken = fallbackSession.token;
    const fallbackPath = '/widget/conversations/' + fallbackSession.conversation.id;
    const fallbackMessage = await call<{ message: { id: string }; pendingResponse?: boolean }>(fallbackPath + '/messages',201,
      { ...publicWidget, body: { content: 'Qual é a capacidade deste copo?' }, asyncWidgetReply:true });
    assert.equal(fallbackMessage.data.pendingResponse,true);
    const fallbackReply = await call<{ handoffTriggered: boolean }>(
      fallbackPath + '/respond',200,{ ...publicWidget, body:{messageId:fallbackMessage.data.message.id} });
    assert.equal(fallbackReply.data.handoffTriggered, true);
    const fallbackCase = (await call<{ conversation: WidgetCase; messages: { content: string }[] }>(fallbackPath,200,publicWidget)).data;
    assert.equal(fallbackCase.conversation.status, 'WAITING_FOR_HUMAN');
    assert.ok(fallbackCase.messages.some(message => message.content === fallback));
    await call('/ai/credits/package-requests',201,{...staff,cookieOverride:tenantAdminCookie,
      body:{packageCode:'credits-3000'}});
    await call('/ai/credits/package-requests',400,{...staff,cookieOverride:tenantAdminCookie,
      body:{packageCode:'unlisted-package'}});
    const creditHistory=(await call<{grants:Array<{credits:number}>;requests:Array<{id:string;status:string}>}>(
      '/ai/credits/history',200,{...staff,cookieOverride:tenantAdminCookie})).data;
    assert.equal(creditHistory.requests.length,1);
    assert.equal(creditHistory.requests[0].status,'REQUESTED');
    const packageQueue=(await call<Array<{id:string;tenantSlug:string}>>('/master/ai-credit-package-requests',200,staff)).data;
    assert.equal(packageQueue.find(request=>request.id===creditHistory.requests[0].id)?.tenantSlug,'vitazza');
    const activated=(await call<{status:string}>('/master/ai-credit-package-requests/'+creditHistory.requests[0].id,200,
      {...staff,method:'PATCH',body:{action:'ACTIVATE'}})).data;
    assert.equal(activated.status,'ACTIVATED');
    assert.equal((await call<{extraRemaining:number}>('/ai/credits',200,{...staff,cookieOverride:tenantAdminCookie})).data.extraRemaining,3000);
    await call('/master/ai-credit-package-requests/'+creditHistory.requests[0].id,409,
      {...staff,method:'PATCH',body:{action:'ACTIVATE'}});
    console.log('✓ Franquia mensal, pacote idempotente, saldo concorrente e fallback humano sem chamada à OpenAI');

    const planData = {
      slug:'essencial-teste', name:'Essencial teste', monthlyPriceCents:9900, setupFeeCents:null, monthlyAICredits:12, active:true,
      maxAgents:1, maxDepartments:2, maxRagDocuments:1, siteChat:true, openaiAI:false, whatsappMeta:false,
      orderManagement:false, advancedReports:false, customDomain:false, internalDepartments:false,
    };
    const basicPlan = (await call<{id:string}>('/master/plans',201,{ ...staff, body:planData })).data;
    const proPlan = (await call<{id:string}>('/master/plans',201,{ ...staff, body:{
      ...planData,slug:'pro-teste',name:'Profissional teste',openaiAI:true,whatsappMeta:true,orderManagement:true,
      advancedReports:true,customDomain:true,internalDepartments:true,monthlyAICredits:80,maxDepartments:4,
    } })).data;
    const newTenant = {
      slug:'oficina',name:'Oficina',active:true,planId:basicPlan.id,
      admin:{name:'Outra administradora',email:admin.email,password:'senha-oficina-testes-2026'},
    };
    process.env.SAAS_BASE_DOMAIN = 'circleatendimento.com.br';
    process.env.APP_URL = 'https://app.circleatendimento.com.br';
    await call('/master/tenants',400,{ ...staff, body:{ ...newTenant, subdomain:'app.circleatendimento.com.br' } });
    for (const customDomain of ['circleatendimento.vercel.app','circledeskatendimento.vercel.app']) {
      await call('/master/tenants',400,{ ...staff, body:{ ...newTenant, planId:proPlan.id, customDomain } });
    }
    const second = (await call<{id:string;subdomain:string}>('/master/tenants',201,{ ...staff, body:newTenant })).data;
    assert.equal(second.subdomain,'oficina.circleatendimento.com.br');
    const secondaryHost = { host:second.subdomain };
    const foreignKey = await call<{error:string}>(integrationProductsPath,403,{...bearer,...secondaryHost});
    assert.match(foreignKey.data.error,/inválido, expirado ou revogado/);
    await call('/api-keys/'+apiKey.id,200,{...staff,method:'DELETE'});
    await call(integrationProductsPath,403,bearer);
    await call('/branding',404,{ host:'dominio-desconhecido.test' });
    for (const host of ['circleatendimento.com.br','app.circleatendimento.com.br','circleatendimento.vercel.app','circledeskatendimento.vercel.app']) {
      const brand = await call<{name:string}>('/branding',200,{ host });
      assert.equal(brand.data.name,'Vitazza');
    }
    const fallbackLogin = await call<{localLogin:boolean;platformLoginUrl:string}>('/public/tenants/vitazza/access',200,secondaryHost);
    assert.equal(fallbackLogin.data.localLogin,false);
    assert.equal(fallbackLogin.data.platformLoginUrl,'https://app.circleatendimento.com.br/login/vitazza');
    process.env.APP_URL = 'https://circledeskatendimento.vercel.app';
    const migratedLogin = await call<{platformLoginUrl:string}>('/public/tenants/vitazza/access',200,secondaryHost);
    assert.equal(migratedLogin.data.platformLoginUrl,'https://circleatendimento.vercel.app/login/vitazza');
    const newHostLogin = await call<{localLogin:boolean}>('/public/tenants/vitazza/access',200,{host:'circleatendimento.vercel.app'});
    assert.equal(newHostLogin.data.localLogin,true);
    process.env.APP_URL = 'https://app.circleatendimento.com.br';
    const otherLogin = await call<{user:User}>('/auth/login',200,{ ...secondaryHost, body:newTenant.admin });
    const otherCookie = otherLogin.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(otherCookie);
    const otherStaff = { ...staff,...secondaryHost,cookieOverride:otherCookie };
    const secondaryWallet = (await call<{id:string}>('/workspace/wallets',201,{...otherStaff,body:{name:'Carteira isolada'}})).data;
    const secondaryTag = (await call<{id:string}>('/workspace/tags',201,{...otherStaff,body:{name:'Etiqueta isolada'}})).data;
    await call('/workspace/contacts/'+workspaceContact.id+'/relations',400,{...staff,body:{walletIds:[secondaryWallet.id],tagIds:[]}});
    await call('/workspace/contacts/'+workspaceContact.id+'/relations',400,{...staff,body:{walletIds:[],tagIds:[secondaryTag.id]}});
    await call('/workspace/wallets/'+secondaryWallet.id,404,{...staff,method:'DELETE'});
    await call('/workspace/tags/'+secondaryTag.id,404,{...staff,method:'DELETE'});
    assert.ok(!(await call<{id:string}[]>('/workspace/wallets',200,staff)).data.some(item=>item.id===secondaryWallet.id));
    assert.ok(!(await call<{id:string}[]>('/workspace/tags',200,staff)).data.some(item=>item.id===secondaryTag.id));
    assert.notEqual(otherLogin.data.user.id,admin.id);
    const secondaryDepartments = (await call<Array<{id:string;customerVisible:boolean}>>(
      '/company/departments',200,otherStaff)).data;
    const secondaryDepartment = secondaryDepartments.find(item=>item.customerVisible);
    assert.ok(secondaryDepartment);
    const secondaryAutomation = (await call<{id:string}>('/workspace/automations',201,{...otherStaff,body:{
      name:'Regra oficina',keyword:'oficina',departmentId:secondaryDepartment.id,enabled:true,
    }})).data;
    assert.deepEqual((await call<Array<{id:string}>>('/workspace/automations',200,staff)).data
      .some(rule=>rule.id===secondaryAutomation.id),false);
    assert.deepEqual((await call<Array<{id:string}>>('/workspace/automations',200,otherStaff)).data
      .some(rule=>rule.id===primaryAutomation.id),false);
    await call('/workspace/automations/'+primaryAutomation.id,200,{...staff,method:'DELETE'});
    assert.deepEqual((await call<Array<{id:string}>>('/workspace/automations',200,staff)).data
      .some(rule=>rule.id===primaryAutomation.id),false);
    await call('/auth/me',401,{ ...staff,...secondaryHost });
    await call('/auth/me',401,{ ...staff,cookieOverride:otherCookie });
    await call('/master/tenants',403,otherStaff);
    await call('/conversations/' + fallbackSession.conversation.id,404,otherStaff);
    await call(fallbackPath,404,{ ...publicWidget,...secondaryHost });
    assert.deepEqual((await call('/conversations',200,otherStaff)).data,[]);
    assert.deepEqual((await call('/products',200,otherStaff)).data,[]);
    assert.deepEqual((await call('/knowledge',200,otherStaff)).data,[]);
    const isolated = await withTenant(second.id,() => query<{ id:string }>('SELECT id FROM users'));
    assert.deepEqual(isolated.rows.map(row => row.id),[otherLogin.data.user.id]);
    await assert.rejects(withTenant(second.id,() => query(`INSERT INTO contacts(name,channel,tenant_id)
      VALUES('Fora do escopo','WIDGET',$1)`,[tenantId])),{ code:'42501' });
    await call('/widget/config?tenant=vitazza',404,secondaryHost);
    const branding = { name:'Oficina Azul',theme:'dark',primaryColor:'#152c80',secondaryColor:'#be5a39',logoUrl:'/assets/oficina.png',faviconUrl:'/assets/oficina.ico', widgetPosition:'left', widgetLauncherLabel:'Fale com a Oficina' };
    await call('/branding',200,{ ...otherStaff,method:'PUT',body:branding });
    await call('/company',200,{...otherStaff,method:'PUT',body:{messages:{presentation:'Bem-vindo à Oficina Azul',start:'Escolha um setor.'}}});
    const scopedBrand = await call<{branding:typeof branding;enabled:boolean}>('/widget/config?tenant=oficina',200);
    assert.equal(scopedBrand.data.branding.name,branding.name);
    assert.equal(scopedBrand.data.branding.theme,'dark');
    assert.equal(scopedBrand.data.branding.primaryColor,branding.primaryColor);
    assert.equal(scopedBrand.data.branding.secondaryColor,branding.secondaryColor);
    assert.equal(scopedBrand.data.branding.widgetPosition,'left');
    assert.equal(scopedBrand.data.branding.widgetLauncherLabel,'Fale com a Oficina');
    assert.equal(scopedBrand.response.headers.get('cache-control'),'no-store');
    const defaultWidget = await call<{branding:typeof branding}>('/widget/config',200);
    assert.equal(defaultWidget.data.branding.widgetPosition,'right');
    assert.equal(defaultWidget.data.branding.widgetLauncherLabel,null);
    await call('/branding',400,{...otherStaff,method:'PUT',body:{...branding,widgetPosition:'center'}});
    const {widgetPosition,widgetLauncherLabel,...previousBranding} = branding;
    await call('/branding',200,{...otherStaff,method:'PUT',body:previousBranding});
    const compatibleWidget = await call<{branding:typeof branding}>('/widget/config?tenant=oficina',200);
    assert.equal(compatibleWidget.data.branding.widgetPosition,widgetPosition);
    assert.equal(compatibleWidget.data.branding.widgetLauncherLabel,widgetLauncherLabel);
    await call('/branding',200,{...otherStaff,method:'PUT',body:{...branding,theme:'light',widgetLauncherLabel:null}});
    const lightWidget = await call<{branding:typeof branding}>('/widget/config?tenant=oficina',200);
    assert.equal(lightWidget.data.branding.theme,'light');
    assert.equal(lightWidget.data.branding.widgetLauncherLabel,null);
    assert.equal((await call<{name:string}>('/branding',200)).data.name,'Vitazza');
    const widgetConfig = await call<{welcome:{presentation:string}}>('/widget/config?tenant=oficina',200);
    assert.equal(widgetConfig.data.welcome.presentation,'Bem-vindo à Oficina Azul');
    const savedSession = await call<{conversation:WidgetCase;token:string}>('/widget/conversations?tenant=oficina',201,
      {body:{...data,remember:true}});
    const widgetCookie = savedSession.response.headers.get('set-cookie');
    assert.ok(widgetCookie?.includes('HttpOnly'));
    const rawCookie = widgetCookie!.split(';')[0];
    assert.equal((await call<{conversation:WidgetCase}>('/widget/session?tenant=oficina',200,{rawCookie})).data.conversation.id,
      savedSession.data.conversation.id);
    assert.equal((await call('/widget/session',200,{rawCookie})).data,null);
    await call('/widget/session?tenant=oficina',200,{method:'DELETE',rawCookie});
    assert.equal((await call('/widget/session?tenant=oficina',200,{rawCookie})).data,null);
    widgetToken = savedSession.data.token;
    await call('/widget/conversations/'+savedSession.data.conversation.id+'?tenant=oficina',404,publicWidget);
    await call('/company/domains/custom',403,{...otherStaff,method:'PUT',body:{host:'chat.oficina.test'}});
    const links = (await call<{channel:string;embedSnippet?:string}[]>('/integrations',200,otherStaff)).data;
    assert.ok(links.find(item => item.channel==='widget')?.embedSnippet?.includes('data-tenant="oficina"'));
    await call('/analytics',404,otherStaff);
    await call('/reports/overview',403,otherStaff);
    await call('/deliveries',403,otherStaff);
    await call('/integrations/whatsapp',403,{ ...otherStaff,method:'PUT',body:{enabled:true} });
    await call('/company/departments',403,{ ...otherStaff,body:{name:'Financeiro',customerVisible:false} });
    const externalDepartment = (await call<{id:string}>('/company/departments',201,{ ...otherStaff,body:{name:'Comercial',routingRules:['cotação']} })).data;
    await call('/company/departments',409,{ ...otherStaff,body:{name:'Terceiro setor'} });
    const staffBody = { name:'Atendente oficina',email:agent.email,role:'AGENT',password:'senha-agente-oficina-2026',departmentIds:[externalDepartment.id] };
    const secondaryAgent = (await call<{id:string}>('/auth/users',201,{ ...otherStaff,body:staffBody })).data;
    await call('/auth/users',409,{ ...otherStaff,body:{...staffBody,email:'outro@example.test'} });
    await call('/auth/users/'+admin.id,404,{ ...otherStaff,method:'PUT',body:{...staffBody,active:true} });
    const note = { title:'Manual oficina',category:'Atendimento',content:'Documento exclusivo da Oficina Azul.',isVerified:true };
    const otherDoc = (await call<{id:string}>('/knowledge',201,{ ...otherStaff,body:note })).data;
    await call('/knowledge',409,{ ...otherStaff,body:note });
    await call('/knowledge/'+otherDoc.id,404,{ ...staff,method:'PUT',body:note });
    assert.ok((await call<KnowledgeDocument[]>('/knowledge',200,staff)).data.every(item => item.id !== otherDoc.id));
    const otherCase = (await call<{conversation:WidgetCase;token:string}>('/widget/conversations?tenant=oficina',201,{body:data})).data;
    widgetToken = otherCase.token;
    await call('/widget/conversations/'+otherCase.conversation.id+'/respond?tenant=vitazza',404,
      { ...publicWidget,body:{messageId:randomUUID()} });
    const otherMessage = (await call<{message:{id:string};pendingResponse:boolean}>(
      '/widget/conversations/'+otherCase.conversation.id+'/messages?tenant=oficina',201,
      { ...publicWidget,body:{content:'Preciso de cotação de peças.'},asyncWidgetReply:true })).data;
    assert.equal(otherMessage.pendingResponse,true);
    await call('/widget/conversations/'+otherCase.conversation.id+'/respond?tenant=oficina',200,
      { ...publicWidget,body:{messageId:otherMessage.message.id} });
    const scopedQueue = (await call<Conversation[]>('/conversations?department=Comercial',200,otherStaff)).data;
    assert.equal(scopedQueue[0].id,otherCase.conversation.id);
    const otherAgentLogin = await call('/auth/login',200,{ ...secondaryHost,body:staffBody });
    const otherAgentCookie = otherAgentLogin.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(otherAgentCookie);
    const otherAgent = { ...otherStaff,cookieOverride:otherAgentCookie };
    await call('/company/permissions/AGENT',200,{...otherStaff,method:'PUT',body:{'module.catalog':false}});
    await call('/products',403,otherAgent);
    await call('/products',200,agentAccess);
    assert.equal((await call<Conversation[]>('/conversations',200,otherAgent)).data.length,1);
    await call('/conversations/internal',403,{ ...otherStaff,body:{departmentId:externalDepartment.id,subject:'Chamado',content:'Teste'} });
    await call('/conversations/'+otherCase.conversation.id,404,staff);
    await call('/auth/users/'+secondaryAgent.id,200,{ ...otherStaff,method:'PUT',
      body:{...staffBody,password:undefined,name:'Atendente atualizado',active:true} });
    const {admin:_initialAdmin,...tenantUpdate} = newTenant;
    await call('/master/tenants/'+second.id,200,{ ...staff,method:'PUT',body:{...tenantUpdate,name:branding.name,planId:proPlan.id,customDomain:'chat.oficina.test'} });
    assert.deepEqual((await call<{grants:unknown[];requests:unknown[]}>('/ai/credits/history',200,otherStaff)).data,
      {grants:[],requests:[]});
    await call('/company/domains/custom',400,{...otherStaff,method:'PUT',body:{host:'reservado.circleatendimento.com.br'}});
    await call('/company/domains/custom',200,{...otherStaff,method:'PUT',body:{host:'chat.oficina.test'}});
    await call('/branding',404,{host:'chat.oficina.test'});
    const resolveTxt = Resolver.prototype.resolveTxt;
    let dnsRecords = [['vitazza-tenant=outra-empresa']];
    Resolver.prototype.resolveTxt = async hostname => {
      assert.equal(hostname,'_vitazza.chat.oficina.test');
      return dnsRecords;
    };
    try {
      await call('/master/tenants/'+second.id+'/verify-domain',409,{...staff,body:{}});
      dnsRecords = [['vitazza-tenant=', second.id]];
      await call('/master/tenants/'+second.id+'/verify-domain',200,{...staff,body:{}});
    } finally {
      Resolver.prototype.resolveTxt = resolveTxt;
    }
    assert.equal((await call<{name:string}>('/branding',200,{host:'chat.oficina.test'})).data.name,branding.name);
    assert.equal((await call<{monthlyAllowance:number}>('/ai/credits',200,otherStaff)).data.monthlyAllowance,80);
    await call('/reports/overview',200,otherStaff);
    type ChannelState = {channel:string;configured:boolean};
    const whatsappState = (list:ChannelState[]) => list.find(item=>item.channel==='whatsapp');
    assert.equal(whatsappState((await call<ChannelState[]>('/integrations',200,otherStaff)).data)?.configured,false);
    const isolatedMeta = {version:'v21.0',phoneId:'990000000000001',businessId:'990000000000002',
      accessToken:'token-isolado-da-oficina',appSecret:'segredo-isolado-da-oficina',verifyToken:'verificacao-isolada-da-oficina'};
    const savedMeta = await call<ChannelState[]>('/integrations/whatsapp/credentials',200,{...otherStaff,method:'PUT',body:isolatedMeta});
    assert.equal(whatsappState(savedMeta.data)?.configured,true);
    for (const response of [savedMeta,await call('/integrations',200,otherStaff),await call('/integrations',200,staff)]) {
      const text = JSON.stringify(response.data);
      for (const secret of [isolatedMeta.accessToken,isolatedMeta.appSecret,isolatedMeta.verifyToken]) assert.ok(!text.includes(secret));
    }
    const verifyPath = '/integrations/whatsapp/webhook?hub.mode=subscribe&hub.challenge=ok&hub.verify_token=';
    assert.equal((await call(verifyPath+isolatedMeta.verifyToken,200,secondaryHost)).data,'ok');
    await call(verifyPath+isolatedMeta.verifyToken,403);
    await call(verifyPath+process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,403,secondaryHost);
    const isolatedPayload = JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:isolatedMeta.phoneId},
      messages:[{id:'isolado-1',from:'5511900001111',text:{body:'Mensagem para a oficina'}}]}}]}]});
    const isolatedSignature = 'sha256='+createHmac('sha256',isolatedMeta.appSecret).update(isolatedPayload).digest('hex');
    assert.equal((await fetch(root+'/integrations/whatsapp/webhook',{method:'POST',body:isolatedPayload,
      headers:{'Content-Type':'application/json','X-Hub-Signature-256':isolatedSignature}})).status,403);
    assert.equal((await query(`SELECT 1 FROM messages WHERE external_id='whatsapp:isolado-1'`)).rowCount,0);
    assert.equal((await query(`SELECT count(DISTINCT tenant_id)::int AS total FROM channel_connections WHERE channel='whatsapp'
      AND config->>'phoneId'=$1`,[isolatedMeta.phoneId])).rows[0].total,1);
    const internal = (await call<{id:string}>('/company/departments',201,{ ...otherStaff,body:{name:'Financeiro',customerVisible:false} })).data;
    const ticket = (await call<Conversation>('/conversations/internal',201,{ ...otherStaff,
      body:{departmentId:internal.id,subject:'Chamado financeiro',content:'Pedido pelo painel'} })).data;
    assert.equal(ticket.isInternal,true);
    const visible = (await call<{departments:Array<{id:string}>}>('/widget/config?tenant=oficina',200)).data.departments;
    assert.ok(visible.some(item => item.id === externalDepartment.id));
    assert.ok(visible.every(item => item.id !== internal.id));
    await call('/widget/conversations?tenant=oficina',400,{ body:{...data,departmentId:internal.id} });
    await call('/conversations/'+ticket.id,403,otherAgent);
    await call('/conversations/'+ticket.id+'/take',403,{ ...otherAgent,body:{} });
    await call('/conversations/'+ticket.id+'/take',200,{ ...otherStaff,body:{} });
    await call('/conversations/'+ticket.id+'/messages',201,{ ...otherStaff,body:{content:'Chamado atendido.'} });
    await call('/auth/users/'+secondaryAgent.id,200,{ ...otherStaff,method:'PUT',body:{...staffBody,departmentIds:[],active:true,password:undefined} });
    assert.deepEqual((await call('/conversations',200,otherAgent)).data,[]);
    await call('/deliveries',400,{ ...otherStaff,body:{orderReference:'ID alheio',conversationId:fallbackSession.conversation.id,status:'PENDING'} });
    await call('/master/tenants/'+second.id,200,{ ...staff,method:'PUT',body:{...tenantUpdate,name:branding.name,planId:basicPlan.id} });
    await call('/branding',404,{host:'chat.oficina.test'});
    await call('/reports/overview',403,otherStaff);
    await call('/master/plans/'+basicPlan.id,200,{...staff,method:'PUT',body:{...planData,siteChat:false}});
    await call('/widget/conversations?tenant=oficina',403,{body:data});
    assert.equal((await call<{enabled:boolean}>('/widget/config?tenant=oficina',200)).data.enabled,false);
    const cronSecret = randomBytes(32).toString('hex');
    process.env.CRON_SECRET = cronSecret;
    await call('/cron/maintenance',404);
    assert.ok((await call<{completed:number}>('/cron/maintenance',200,{authorization:'Bearer '+cronSecret})).data.completed >= 2);
    assert.equal((await call<{completed:number}>('/cron/maintenance',200,{authorization:'Bearer '+cronSecret})).data.completed,0);
    vercelServer = createHttpServer(vercelDispatch).listen(0,'127.0.0.1');
    process.env.COOKIE_SECURE = 'true';
    await once(vercelServer,'listening');
    const vercelAddress = vercelServer.address();
    assert.ok(vercelAddress && typeof vercelAddress !== 'string');
    const vercelRoot = 'http://127.0.0.1:'+vercelAddress.port;
    const routed = await fetch(vercelRoot+'/api/dispatch?__route=v1%2Fwidget%2Fconfig&tenant=oficina');
    assert.equal(routed.status,200);
    assert.equal((await routed.json()).branding.name,'Oficina Azul');
    assert.equal((await fetch(vercelRoot+'/api/dispatch?__route=health')).status,200);
    assert.equal((await fetch(vercelRoot+'/api/dispatch')).status,404);
    const complaint = (await call<{conversation:WidgetCase;token:string}>('/widget/conversations',201,{body:data})).data;
    widgetToken = complaint.token;
    const complaintMessage = await call<{handoffTriggered:boolean}>('/widget/conversations/'+complaint.conversation.id+'/messages',201,
      {...publicWidget,body:{content:'O vidro do produto quebrou ao sair da geladeira.'}});
    assert.equal(complaintMessage.data.handoffTriggered,true);
    const complaintCase = await call<{conversation:Conversation}>('/conversations/'+complaint.conversation.id,200,
      {...staff,cookieOverride:agentCookie});
    assert.equal(complaintCase.data.conversation.department,'SAC');
    await call('/company/departments',201,{...staff, body:{name:'Atendimento ao Cliente', customerVisible:false}});
    const customerService = (await call<{conversation:WidgetCase;token:string}>('/widget/conversations',201,{body:data})).data;
    widgetToken = customerService.token;
    await call('/widget/conversations/'+customerService.conversation.id+'/messages',201,
      {...publicWidget,body:{content:'Quero falar com um atendente humano.'}});
    const routedToService = await call<{conversation:Conversation}>('/conversations/'+customerService.conversation.id,200,staff);
    assert.equal(routedToService.data.conversation.department,'Atendimento ao Cliente');
    const scopedQueueCount = await call<{count:number}>('/conversations/queue-count',200,{...staff,cookieOverride:agentCookie});
    const scopedList = await call<Conversation[]>('/conversations?status=WAITING_FOR_HUMAN',200,{...staff,cookieOverride:agentCookie});
    assert.equal(scopedQueueCount.data.count,scopedList.data.length);
    const deleteCase = '/conversations/'+complaint.conversation.id;
    await call(deleteCase,403,{...staff,cookieOverride:agentCookie,method:'DELETE'});
    await call(deleteCase,200,{...staff,method:'DELETE'});
    await call(deleteCase,404,staff);
    console.log('✓ Tenant independente por domínio, autenticação e RLS, marca do widget, limites e troca de plano');
    await call('/auth/logout',200,{ ...staff, body: {} });
    await call('/auth/me',401,staff);
    console.log('✓ Entregas, integrações, LGPD, auditoria e encerramento de sessão');
  } finally {
    if (vercelServer) { vercelServer.close(); await once(vercelServer,'close'); }
    if (server) { server.close(); await once(server, 'close'); }
    await closeDatabase();
    await socket?.stop();
    await pglite?.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
