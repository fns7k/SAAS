import { createHmac, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import type { Server } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { createApp } from '../server';
import { provisionAdmin } from '../server/auth';
import { closeDatabase, initializeDatabase, query } from '../server/db';
import type { AIConfiguration, Conversation, Delivery, KnowledgeDocument, Product, ReportMetrics, User, WidgetCase } from '../server/types';
import { DRIVE_COLLOR_IMAGE_BY_SKU, DRIVE_IMAGE_BY_MODEL, resolveProductImageUrl } from '../src/data/driveProductImages';
import { folderProductGroups } from '../src/data/folderProductGroups';

const external = process.env.TEST_DATABASE_URL;
if (process.env.TEST_GEMINI === 'true' && !process.env.GEMINI_API_KEY)
  throw new Error('Configure GEMINI_API_KEY para o teste real solicitado.');

async function run() {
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
  const socket = pglite && new PGLiteSocketServer({ db: pglite, host: '127.0.0.1', port: 0 });
  let server: Server | undefined;
  try {
    if (socket) await socket.start();
    process.env.DATABASE_URL = external ?? 'postgresql://postgres:postgres@' + socket!.getServerConn() + '/postgres';
    process.env.SEED_VITAZZA = 'false';
    process.env.COOKIE_SECURE = 'false';
    process.env.ADMIN_EMAIL = 'admin@example.test';
    process.env.ADMIN_NAME = 'Equipe de teste';
    process.env.ADMIN_PASSWORD = 'senha-local-testes-2026';
    if (process.env.TEST_GEMINI !== 'true') delete process.env.GEMINI_API_KEY;

    if (external && (await query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' LIMIT 1")).rowCount)
      throw new Error('TEST_DATABASE_URL precisa apontar para um banco descartável e vazio.');
    await initializeDatabase();
    await initializeDatabase();
    await provisionAdmin();
    server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Endereço do servidor indisponível.');
    const root = 'http://127.0.0.1:' + address.port + '/api/v1';
    let cookie: string | undefined;
    let widgetToken: string | undefined;

    async function call<T = unknown>(path: string, expected: number, options: {
      method?: string; body?: unknown; role?: 'staff'|'widget'; cookieOverride?: string;
    } = {}) {
      const headers = new Headers();
      if (options.body !== undefined) headers.set('Content-Type', 'application/json');
      if (options.role === 'staff' && (options.cookieOverride ?? cookie)) headers.set('Cookie', (options.cookieOverride ?? cookie)!);
      if (options.role === 'widget' && widgetToken) headers.set('X-Widget-Token', widgetToken);
      const response = await fetch(root + path, {
        method: options.method ?? (options.body === undefined ? 'GET' : 'POST'), headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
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
    cookie = logged.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const admin = (await call<User>('/auth/me',200,staff)).data;
    assert.equal(admin.id,logged.data.user.id);
    assert.equal('password_hash' in admin,false);
    const channelStatus=(await call<{channel:string;active:number;total:number}[]>('/channel-status',200,staff)).data;
    assert.deepEqual(channelStatus.map(item=>item.channel),['WHATSAPP','MESSENGER','INSTAGRAM','TELEGRAM','EMAIL','WIDGET']);
    const account=(await call<{name:string;id:string}>('/account',200,staff)).data;assert.ok(account.name&&account.id);
    const apiKey=(await call<{id:string;token:string;tokenPrefix:string}>('/api-keys',201,{...staff,body:{label:'Integração teste',scopes:['conversations.read']}})).data;
    assert.ok(apiKey.token.startsWith('vza_'));assert.ok(apiKey.tokenPrefix);
    assert.ok((await call<Record<string,unknown>[]>('/agents/gallery',200,staff)).data.length>=2);
    assert.ok((await call<{baseUrl:string}>('/api/docs',200,staff)).data.baseUrl==='/api/v1');
    assert.deepEqual((await call<Conversation[]>('/conversations',200,staff)).data,[]);
    const emptyMetrics = (await call<ReportMetrics>('/reports/overview',200,staff)).data;
    assert.equal(emptyMetrics.totalConversations,0);
    assert.equal(emptyMetrics.averageCsat,null);
    assert.equal(emptyMetrics.avgFirstResponseTimeSeconds,null);
    console.log('✓ Migrações idempotentes, autenticação e banco vazio');

    const agent = (await call<User>('/auth/users',201,{ ...staff, body: { name: 'Atendente de teste', email: 'agent@example.test',
      password: 'teste-agente-2026', role: 'AGENT', department: 'SAC' } })).data;
    const agentLogin = await call('/auth/login',200,{ body: { email: agent.email, password: 'teste-agente-2026' } });
    const agentCookie = agentLogin.response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(agentCookie);
    const workspaceContact = (await call<{id:string;name:string}>('/workspace/contacts',201,{...staff,body:{name:'Contato workspace',email:'workspace@example.test',phone:'5511999991111'}})).data;
    const workspaceWallet = (await call<{id:string}>('/workspace/wallets',201,{...staff,body:{name:'Carteira workspace'}})).data;
    const workspaceTag = (await call<{id:string}>('/workspace/tags',201,{...staff,body:{name:'VIP workspace',color:'#176548'}})).data;
    await call('/workspace/contacts/'+workspaceContact.id+'/relations',200,{...staff,body:{walletId:workspaceWallet.id,tagId:workspaceTag.id}});
    const workspaceContacts=(await call<Record<string,unknown>[]>('/workspace/contacts',200,staff)).data;
    assert.ok(workspaceContacts.some(item=>item.id===workspaceContact.id && Array.isArray(item.wallets) && Array.isArray(item.tags)));
    await call('/workspace/contacts/'+workspaceContact.id,200,{...staff,method:'PATCH',body:{name:'Contato bloqueado',blocked:true}});
    assert.ok((await call<Record<string,unknown>[]>('/workspace/contacts',200,staff)).data.some(item=>item.id===workspaceContact.id && item.blockedAt));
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
    assert.equal(billing.account.planName,'Essencial');
    const invoice = (await call<{ id: string }>('/billing/invoices',201,{ ...staff, body:{ reference:'FAT-TESTE-001', amount:199.9, dueDate:'2026-12-10', status:'OPEN' } })).data;
    assert.ok(invoice.id);
    await call('/billing/invoices/'+invoice.id,200,{ ...staff, method:'PUT', body:{ reference:'FAT-TESTE-001', amount:199.9, dueDate:'2026-12-10', status:'PAID' } });
    await call('/billing/communications',201,{ ...staff, body:{ subject:'Aviso de teste', content:'Comunicação financeira persistida.', channel:'SYSTEM' } });
    const department = (await call<{ id: string }>('/company/departments',201,{ ...staff, body:{ name:'Pós-venda', color:'#14532d' } })).data;
    assert.ok(department.id);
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
    const search = (text: string) => call<{ citations: { documentId: string }[]; confidenceScore: number }>('/knowledge/search',200,{ ...staff, body: { query: text } });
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
    if (process.env.TEST_GEMINI === 'true') {
      const reply = (await call<{ replyText: string; sourcesCited: { documentId: string }[] }>(
        '/ai/simulate',200,{ ...staff, body: { message: 'O que a fábrica de teste usa segundo a política sobre cacos reciclados? Cite a fonte.' } })).data;
      assert.ok(reply.replyText);
      assert.ok(reply.sourcesCited.some(source => source.documentId === doc.id));
      console.log('✓ Gemini real com fonte recuperada');
    } else {
      await call('/ai/simulate',503,{ ...staff, body: { message: 'cacos reciclados' } });
      console.log('✓ IA sem credencial retorna 503. Gemini real requer TEST_GEMINI=true.');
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
    const received = await call<{ handoffTriggered: boolean; aiReply: unknown }>(widgetCase + '/messages',201,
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
    const thread = (await call<{ messages: { content: string; senderType: string }[]; internalNotes?: unknown; conversation: WidgetCase }>(widgetCase,200,publicWidget)).data;
    assert.equal(thread.internalNotes,undefined);
    assert.equal(thread.messages.some(message => message.content === 'Nota restrita à equipe' || message.senderType === 'BOT'),false);
    assert.equal(thread.messages.some(message => message.content === 'Resposta oficial da equipe'),true);
    const privateThread = (await call<{ conversation: Conversation; internalNotes: { content: string }[] }>(staffCase,200,staff)).data;
    assert.equal(privateThread.conversation.assignedUserId,admin.id);
    assert.equal(privateThread.internalNotes[0].content,'Nota restrita à equipe');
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
    await call('/knowledge/' + doc.id,200,{ ...staff, method: 'DELETE' });
    // The production catalogue/RAG baseline is installed by migration 005.
    // Deleting the test document must not remove approved Vitazza sources.
    assert.equal((await search('Conteúdo de teste do documento')).data.citations.length,0);
    const events = (await call<{ action: string; userId: string }[]>('/audit-logs?search=' + admin.email,200,staff)).data;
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
    await call('/knowledge/' + seed[0].id,200,{ ...staff, method: 'DELETE' });
    await initializeDatabase();
    assert.ok((await call<KnowledgeDocument[]>('/knowledge',200,staff)).data.length >= 1);
    await call('/auth/logout',200,{ ...staff, body: {} });
    await call('/auth/me',401,staff);
    console.log('✓ Entregas, integrações, LGPD, auditoria e encerramento de sessão');
  } finally {
    if (server) { server.close(); await once(server, 'close'); }
    await closeDatabase();
    await socket?.stop();
    await pglite?.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
