import { HttpError, digest } from './auth.js';
import { audit, getAIConfig, one, query, rows, tenantId, transaction, vitazzaTenantId } from './db.js';
import { openaiService, withinBusinessHours } from './openai.js';
import { AICreditsExhausted } from './ai-credits.js';
import { handoffEngine, type Handoff } from './handoff.js';
import { sendWhatsApp } from './integrations.js';
import { activeLimit, getCompany, isCompanyOpen } from './company.js';
import { getBranding, getPlan } from './tenancy.js';
import type { ChannelType, Conversation, ConversationStatus, InternalNote, Message, User } from './types.js';

const conversationColumns = `
  'conv-' || c.id AS id, c.contact_id AS "contactId",
  coalesce(p.name,CASE WHEN c.internal_case THEN 'Chamado interno' ELSE 'Contato anonimizado' END) AS "contactName",
  p.email AS "contactEmail", p.phone AS "contactPhone", p.consent_at AS "consentAt", p.consent_version AS "consentVersion", c.channel, c.status, c.priority,
  c.internal_case AS "isInternal",
  c.assigned_user_id AS "assignedUserId", u.name AS "assignedUserName", c.department, c.subject, c.summary,
  c.disposition_id AS "dispositionId",
  c.detected_intent AS "detectedIntent", c.confidence_score::float AS "confidenceScore", 
  c.handoff_reason AS "handoffReason", c.handoff_at AS "handoffAt", c.resolved_at AS "resolvedAt",
  c.closed_at AS "closedAt", c.last_message_at AS "lastMessageAt", c.created_at AS "createdAt"`;
const conversationFrom = 'FROM conversations c LEFT JOIN contacts p ON p.id=c.contact_id LEFT JOIN users u ON u.id=c.assigned_user_id';
const messageColumns = `id, 'conv-' || conversation_id AS "conversationId", sender_type AS "senderType", 
  sender_id AS "senderId", sender_name AS "senderName", content, sources_cited AS "sourcesCited",
  is_internal AS "isInternal", created_at AS "createdAt"`;
const messageSelectColumns = `id, 'conv-' || conversation_id AS "conversationId", sender_type AS "senderType",
  sender_id AS "senderId", CASE WHEN NOT $2 AND sender_type='AGENT'
    AND (SELECT settings->>'showOperatorName' FROM company_settings WHERE id=true)='false'
    THEN 'Atendimento' ELSE sender_name END AS "senderName", content, sources_cited AS "sourcesCited",
  is_internal AS "isInternal", created_at AS "createdAt"`;

export function conversationId(id: string) {
  const value = id.replace(/^conv-/, '');
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new HttpError(404, 'Conversa não encontrada.');
  return value;
}

export async function getConversation(id: string, lock = false) {
  const conversation = await one<Conversation>(`SELECT ${conversationColumns} ${conversationFrom}
    WHERE c.id=$1 ${lock ? 'FOR UPDATE OF c' : ''}`, [conversationId(id)]);
  if (!conversation) throw new HttpError(404, 'Conversa não encontrada.');
  return conversation;
}

export async function deleteConversation(id: string, actor: User) {
  const caseId = conversationId(id);
  await transaction(async () => {
    const result = await query('DELETE FROM conversations WHERE id=$1 AND tenant_id=active_tenant_id()', [caseId]);
    if (!result.rowCount) throw new HttpError(404, 'Conversa não encontrada.');
    await audit('CONVERSATION_DELETED', 'CONVERSATION', actor, id);
  });
}

export async function agentDepartments(actor: User) {
  if (actor.role !== 'AGENT') return null;
  const departments = await rows<{name:string}>(`SELECT d.name FROM tenant_user_departments a
    JOIN departments d ON d.id=a.department_id WHERE a.user_id=$1`, [actor.id]);
  return departments.length || actor.departmentScoped ? departments.map(department => department.name) : [actor.department];
}

export async function requireDepartment(actor: User, department?: string) {
  const assignments = await agentDepartments(actor);
  if (assignments && (!department || !assignments.includes(department))) throw new HttpError(403,'Conversa fora da sua fila.');
}

async function assignNextOperator(department: string) {
  const [company, target] = await Promise.all([
    one<{settings:Record<string,unknown>}>('SELECT settings FROM company_settings WHERE id=true FOR UPDATE'),
    one<{settings:Record<string,unknown>}>('SELECT settings FROM departments WHERE name=$1', [department]),
  ]);
  const sequential = company?.settings.sequentialDistribution === true;
  const onlineOnly = sequential || target?.settings.onlineOnly === true;
  if (!sequential && !onlineOnly) return null;
  const limit = Number(company?.settings.maxActivePerOperator || 0);
  const candidates = await rows<{id:string}>(`SELECT u.id,count(c.id)::int AS active_count
    FROM users u LEFT JOIN conversations c ON c.assigned_user_id=u.id
      AND c.status IN ('HUMAN_ACTIVE','WAITING_FOR_CUSTOMER')
    WHERE u.is_active AND u.role IN ('AGENT','SUPERVISOR')
      AND (u.role='SUPERVISOR' OR u.department=$1 OR EXISTS(
        SELECT 1 FROM tenant_user_departments ud JOIN departments d ON d.id=ud.department_id
        WHERE ud.user_id=u.id AND d.name=$1))
      AND (NOT $2::boolean OR EXISTS(SELECT 1 FROM staff_sessions s WHERE s.user_id=u.id
        AND s.expires_at>now() AND s.last_seen_at>now()-interval '5 minutes'))
    GROUP BY u.id
    HAVING $3::int=0 OR count(c.id)<$3
    ORDER BY u.id`, [department, onlineOnly, limit]);
  if (!candidates.length) return null;

  const rawCursor = company?.settings.assignmentCursor;
  const previous = rawCursor && typeof rawCursor === 'object' && !Array.isArray(rawCursor)
    ? (rawCursor as Record<string, unknown>)[department] : undefined;
  const previousIndex = typeof previous === 'string' ? candidates.findIndex(item => item.id === previous) : -1;
  const selected = candidates[(previousIndex + 1) % candidates.length];
  const cursor = rawCursor && typeof rawCursor === 'object' && !Array.isArray(rawCursor)
    ? { ...(rawCursor as Record<string, unknown>), [department]:selected.id }
    : { [department]:selected.id };
  await query(`UPDATE company_settings SET settings=jsonb_set(settings,'{assignmentCursor}',$1::jsonb,true),updated_at=now() WHERE id=true`,
    [JSON.stringify(cursor)]);
  return selected.id;
}

export function listConversations(status?: string, channel?: string, search = '', department?:string, assignments?:string[]|null) {
  return rows<Conversation>(`SELECT ${conversationColumns} ${conversationFrom}
    WHERE ($1::text IS NULL OR c.status::text=$1
      OR ($1='OPEN' AND c.status IN ('HUMAN_ACTIVE','WAITING_FOR_CUSTOMER'))
      OR ($1='DONE' AND c.status IN ('RESOLVED','CLOSED')))
    AND ($2::text IS NULL OR c.channel::text=$2)
    AND ($3='' OR strpos(lower(concat_ws(' ', p.name,p.email,p.phone,c.subject,c.summary,
      c.detected_intent,c.handoff_reason,'conv-'||c.id)),lower($3))>0)
    AND ($4::text IS NULL OR c.department=$4) AND ($5::text[] IS NULL OR c.department=ANY($5))
    ORDER BY c.last_message_at DESC, c.id DESC`, [status, channel, search.trim().replace(/^#/, ''),department,assignments]);
}

export async function countWaitingConversations(actor: User) {
  const assignments = await agentDepartments(actor);
  const result = await one<{count:number}>(`SELECT count(*)::int AS count FROM conversations
    WHERE status='WAITING_FOR_HUMAN' AND ($1::text[] IS NULL OR department=ANY($1))`, [assignments]);
  return result?.count ?? 0;
}

export async function createConversation(data: {
  contactName: string; contactEmail?: string; contactPhone?: string; channel: ChannelType;
  subject?: string; consentVersion?: string; token?: string; departmentId?: string;
}, actor?: User) {
  return transaction(async () => {
    const selectedDepartment = data.departmentId && await one<{name:string}>(`SELECT name FROM departments
      WHERE id=$1 AND customer_visible AND coalesce(settings->>'visibleInMenu','true')<>'false'`,[data.departmentId]);
    if (data.departmentId && !selectedDepartment) throw new HttpError(400,'Setor indisponível no chat.');
    const contact = await one<{ id: string }>(`INSERT INTO contacts(name,email,phone,channel,consent_at,consent_version)
      VALUES ($1,$2,$3,$4,CASE WHEN $5::text IS NULL THEN NULL ELSE now() END,$5) RETURNING id`,
      [data.contactName, data.contactEmail, data.contactPhone, data.channel, data.consentVersion]);
    const record = await one<{ id: string }>(`INSERT INTO conversations(contact_id,channel,department,subject,widget_token_hash,widget_token_expires_at)
      VALUES ($1,$2,$3,$4,$5,CASE WHEN $5::text IS NOT NULL THEN now()+interval '7 days' END) RETURNING id`,
      [contact?.id, data.channel, selectedDepartment ? selectedDepartment.name : 'Atendimento Geral',
        data.subject, data.token ? digest(data.token) : null]);
    const conversation = await getConversation(record!.id);
    await audit('CONVERSATION_CREATED', 'CONVERSATION', actor, conversation.id, { channel: data.channel });
    return conversation;
  });
}

async function messageAutomation(content: string) {
  const normalize = (value:string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const rules = await rows<{name:string;conditions:Record<string,unknown>;actions:Record<string,unknown>;department:string}>(
    `SELECT r.name,r.conditions,r.actions,d.name AS department
      FROM automation_rules r JOIN departments d ON d.id::text=r.actions->>'departmentId'
      WHERE r.enabled AND r.trigger_type='MESSAGE_RECEIVED'
        AND r.actions->>'type'='HANDOFF_TO_DEPARTMENT'
      ORDER BY r.updated_at,r.id`);
  const message = normalize(content);
  return rules.find(rule => typeof rule.conditions.keyword === 'string'
    && normalize(rule.conditions.keyword).length > 0
    && message.includes(normalize(rule.conditions.keyword)));
}

export async function verifyWidget(id: string, token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token) ||
    !await one('SELECT 1 FROM conversations WHERE id=$1 AND widget_token_hash=$2 AND widget_token_expires_at>now()', [conversationId(id), digest(token)]))
    throw new HttpError(404, 'Sessão de atendimento indisponível.');
}

export async function restoreWidget(token: string) {
  const record = await one<{id:string}>(`SELECT id FROM conversations
    WHERE widget_token_hash=$1 AND widget_token_expires_at>now() AND channel='WIDGET'`,[digest(token)]);
  return record && getConversation(record.id);
}

export async function revokeWidget(token: string) {
  await query('UPDATE conversations SET widget_token_hash=NULL,widget_token_expires_at=NULL WHERE widget_token_hash=$1',[digest(token)]);
}

export async function openInternalCase(actor: User, input: { subject:string; content:string; departmentId:string }) {
  return transaction(async () => {
    const destination = await one<{name:string}>('SELECT name FROM departments WHERE id=$1 AND NOT customer_visible',[input.departmentId]);
    if (!destination) throw new HttpError(400,'Selecione um setor interno válido.');
    const assignedUserId = await assignNextOperator(destination.name);
    const result = await one<{id:string}>(`INSERT INTO conversations(channel,status,department,subject,internal_case,handoff_at)
      VALUES('API',CASE WHEN $3::uuid IS NULL THEN 'WAITING_FOR_HUMAN'::conversation_status ELSE 'HUMAN_ACTIVE'::conversation_status END,$1,$2,true,now())
      RETURNING id`, [destination.name,input.subject,assignedUserId]);
    if (assignedUserId) await query('UPDATE conversations SET assigned_user_id=$2 WHERE id=$1',[result!.id,assignedUserId]);
    await insertMessage(result!.id,'AGENT',actor.name,input.content,{senderId:actor.id});
    await audit('INTERNAL_CASE_OPENED','CONVERSATION',actor,result!.id,{department:destination.name});
    return getConversation(result!.id);
  });
}

export function getMessages(id: string, staff: boolean) {
  return rows<Message>(`SELECT ${messageSelectColumns} FROM messages WHERE conversation_id=$1
    AND ($2 OR NOT is_internal) ORDER BY created_at, id`, [conversationId(id), staff]);
}

export async function getRecentMessages(id: string, staff: boolean, limit: number) {
  const recent = await rows<Message>(`SELECT ${messageSelectColumns} FROM messages WHERE conversation_id=$1
    AND ($2 OR NOT is_internal) AND sender_type<>'SYSTEM'
    ORDER BY created_at DESC, id DESC LIMIT $3`, [conversationId(id), staff, limit]);
  return recent.reverse();
}

export function getMessagesAfter(id: string, staff: boolean, afterId?: string) {
  if (!afterId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(afterId)) return getMessages(id, staff);
  const caseId = conversationId(id);
  return rows<Message>(`SELECT ${messageSelectColumns} FROM messages
    WHERE conversation_id=$1 AND ($2 OR NOT is_internal)
      AND (NOT EXISTS (SELECT 1 FROM messages anchor WHERE anchor.id=$3::uuid AND anchor.conversation_id=$1)
        OR (created_at,id)>(SELECT anchor.created_at,anchor.id FROM messages anchor
          WHERE anchor.id=$3::uuid AND anchor.conversation_id=$1))
    ORDER BY created_at,id`, [caseId, staff, afterId]);
}

const noteColumns = `n.id, 'conv-' || n.conversation_id AS "conversationId", n.author_id AS "authorId",
  u.name AS "authorName", n.content, n.created_at AS "createdAt"`;

export function getNotes(id: string) {
  return rows<InternalNote>(`SELECT ${noteColumns} FROM internal_notes n JOIN users u ON u.id=n.author_id
    WHERE n.conversation_id=$1 ORDER BY n.created_at, n.id`, [conversationId(id)]);
}

export async function addNote(id: string, author: User, content: string) {
  return transaction(async () => {
    await requireDepartment(author,(await getConversation(id, true)).department);
    const note = await one<InternalNote>(`WITH n AS (
      INSERT INTO internal_notes(conversation_id,author_id,content) VALUES ($1,$2,$3) RETURNING *)
      SELECT ${noteColumns} FROM n JOIN users u ON u.id=n.author_id`, [conversationId(id), author.id, content]);
    await audit('INTERNAL_NOTE_ADDED', 'CONVERSATION', author, id, { noteId: note?.id });
    return note;
  });
}

async function insertMessage(id: string, senderType: Message['senderType'], senderName: string, content: string, options?: {
  senderId?: string; sources?: Message['sourcesCited']; tokens?: number; externalId?: string;
}) {
  const record = await one<Message>(`INSERT INTO messages(conversation_id,sender_type,sender_name,content,sender_id,sources_cited,tokens_used,external_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (tenant_id,external_id) DO NOTHING RETURNING ${messageColumns}`,
    [conversationId(id), senderType, senderName, content, options?.senderId, JSON.stringify(options?.sources ?? []),
      options?.tokens ?? null, options?.externalId]);
  if (record) await query('UPDATE conversations SET last_message_at=$2 WHERE id=$1', [conversationId(id), record.createdAt]);
  return record;
}

async function enqueueHuman(id: string, handoff: Handoff, available: boolean, actor?: User) {
  const assignedUserId = await assignNextOperator(handoff.department);
  await query(`UPDATE conversations SET status=CASE WHEN $5::uuid IS NULL THEN 'WAITING_FOR_HUMAN'::conversation_status
      ELSE 'HUMAN_ACTIVE'::conversation_status END, handoff_reason=$2, department=$3,
    priority=$4, assigned_user_id=$5, handoff_at=now(), last_message_at=now() WHERE id=$1`,
    [conversationId(id), handoff.reason, handoff.department, handoff.priority, assignedUserId]);
  await audit('CONVERSATION_HANDOFF_TRIGGERED', 'CONVERSATION', actor, id, { ...handoff, withinBusinessHours: available });
}

async function handoffMessage(conversation: Conversation, handoff: Handoff, available: boolean, fallbackMessage?: string) {
  const messages = (await getCompany()).messages;
  const content = fallbackMessage ?? (available ? (messages.waiting || 'Encaminhei seu atendimento para a equipe.') :
    (messages.out_of_hours || 'Seu atendimento entrou na fila. A equipe responderá durante o horário de atendimento.'));
  if (handoff.department === 'Atendimento Geral' && conversation.department && await one(
    'SELECT 1 FROM departments WHERE name=$1 AND customer_visible',[conversation.department])) {
    handoff = { ...handoff, department:conversation.department };
  }
  const useSacQueue = handoff.reason === 'COMPLAINT_OR_DAMAGE' && await one(
    'SELECT 1 FROM departments WHERE name=$1 AND (customer_visible OR $2::boolean)',
    ['SAC', Boolean((await getPlan())?.internalDepartments)]);
  if (useSacQueue) {
    handoff = { ...handoff, department:'SAC' };
  }
  if (!useSacQueue && handoff.department !== 'Atendimento Geral' && !await one(
    'SELECT 1 FROM departments WHERE name=$1 AND customer_visible', [handoff.department])) {
    const visible = await one<{name:string}>('SELECT name FROM departments WHERE customer_visible ORDER BY name LIMIT 1');
    handoff = { ...handoff, department: visible?.name ?? 'Atendimento Geral' };
  }
  if (handoff.department === 'Atendimento Geral' && tenantId() === vitazzaTenantId && await one(
    'SELECT 1 FROM departments WHERE name=$1 AND (customer_visible OR $2::boolean)',
    ['Atendimento ao Cliente', Boolean((await getPlan())?.internalDepartments)])) {
    handoff = { ...handoff, department: 'Atendimento ao Cliente' };
  }
  await enqueueHuman(conversation.id, handoff, available);
  if (conversation.channel === 'WHATSAPP') {
    try { await sendWhatsApp(conversation.contactPhone, content); }
    catch { await audit('CHANNEL_DELIVERY_FAILED', 'CONVERSATION', undefined, conversation.id, { channel: 'WHATSAPP' }); return null; }
  }
  return await insertMessage(conversation.id, 'SYSTEM', 'Atendimento ' + (await getBranding()).name, content) ?? null;
}

export async function listTransferQueues() {
  const includeInternal = Boolean((await getPlan())?.internalDepartments);
  return rows<{name:string; assigneeIds:string[]}>(`SELECT queues.name,
    ARRAY(SELECT u.id FROM users u WHERE u.is_active AND u.role<>'AUDITOR' AND (
      u.role<>'AGENT' OR EXISTS (
        SELECT 1 FROM tenant_user_departments ud JOIN departments d ON d.id=ud.department_id
        WHERE ud.user_id=u.id AND d.name=queues.name
      ) OR (NOT u.department_scoped AND u.department=queues.name AND NOT EXISTS (
        SELECT 1 FROM tenant_user_departments ud WHERE ud.user_id=u.id
      ))
    )) AS "assigneeIds"
    FROM (SELECT name FROM departments WHERE customer_visible OR $1::boolean
      UNION SELECT 'Atendimento Geral') queues ORDER BY queues.name`, [includeInternal]);
}

export async function receiveCustomer(id: string, content: string, externalId?: string, deferAI = false) {
  const received = await transaction(async () => {
    const conversation = await getConversation(id, true);
    if (['RESOLVED','CLOSED'].includes(conversation.status)) throw new HttpError(409, 'O atendimento foi encerrado.');
    const message = await insertMessage(id, 'CUSTOMER', conversation.contactName, content, { externalId });
    if (message) await audit('CUSTOMER_MESSAGE_RECEIVED','CONVERSATION',undefined,id,{messageId:message.id});
    return { conversation, message };
  });
  if (!received.message) return { message: null, aiReply: null, handoffTriggered: false };
  if (deferAI && received.conversation.status === 'BOT_ACTIVE') {
    return { message: received.message, aiReply: null, handoffTriggered: false, pendingResponse: true };
  }
  return processCustomerReply(id, received.conversation, received.message);
}

async function processCustomerReply(id: string, conversation: Conversation, message: Message) {
  const empty = { message, aiReply: null, handoffTriggered: false };
  if (conversation.status !== 'BOT_ACTIVE') return empty;
  const [config, companyHours, automation, departments, latest] = await Promise.all([
    getAIConfig(),
    isCompanyOpen(),
    messageAutomation(message.content),
    rows<{name:string;routing_rules:string[]}>(
      "SELECT name,routing_rules FROM departments WHERE customer_visible AND coalesce(settings->>'visibleInMenu','true')<>'false' ORDER BY name"),
    one<{id:string}>(`SELECT id FROM messages WHERE conversation_id=$1 AND sender_type='CUSTOMER'
      ORDER BY created_at DESC, id DESC LIMIT 1`, [conversationId(id)]),
  ]);
  if (latest?.id !== message.id) return empty;
  const normalized = (value:string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const queryText = normalized(message.content);
  const configured = departments.find(department => department.routing_rules.some(term => queryText.includes(normalized(term))));
  const standardHandoff = handoffEngine.evaluate(message.content, config);
  const deterministic = standardHandoff?.reason === 'EXPLICIT_REQUEST' ? standardHandoff
    : automation ? { reason:'AUTOMATION_RULE' as const, department:automation.department, priority:'NORMAL' as const, automationName:automation.name }
      : !configured ? standardHandoff : { reason:'OUT_OF_SCOPE' as const, department:configured.name, priority:'NORMAL' as const };
  const available = withinBusinessHours(config);
  let reply: Awaited<ReturnType<typeof openaiService.generateReply>> | undefined;
  let exhausted: AICreditsExhausted | undefined;
  if (!deterministic && config.enabled && (await getPlan())?.openaiAI) {
    try {
      const caseId = conversationId(id);
      const [caseTenant, history] = await Promise.all([
        one<{ tenant_id: string }>('SELECT tenant_id FROM conversations WHERE id=$1', [caseId]),
        getRecentMessages(id, false, 10),
      ]);
      if (!caseTenant) throw new HttpError(404, 'Conversa não encontrada.');
      reply = await openaiService.generateReply(message.content, history,
        { tenantId: caseTenant.tenant_id, requestId: message.id, conversationId: caseId }, config);
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) return empty;
      if (!(error instanceof HttpError)) throw error;
      if (error instanceof AICreditsExhausted) exhausted = error;
      else await audit('AI_PROVIDER_UNAVAILABLE', 'CONVERSATION', undefined, id, { status: error.status });
    }
  }

  return transaction(async () => {
    const current = await getConversation(id, true);
    const latest = await one<{ id: string }>(`SELECT id FROM messages WHERE conversation_id=$1 AND sender_type='CUSTOMER'
      ORDER BY created_at DESC, id DESC LIMIT 1`, [conversationId(id)]);
    if (current.status !== 'BOT_ACTIVE' || latest?.id !== message.id) return empty;
    if (reply) {
      await query('UPDATE conversations SET detected_intent=$2, confidence_score=$3 WHERE id=$1',
        [conversationId(id), reply.detectedIntent, reply.confidenceScore]);
      await query('INSERT INTO ai_usage_records(conversation_id, model_name, total_tokens) VALUES ($1,$2,$3)',
        [conversationId(id), reply.model, reply.tokensUsed ?? 0]);
    }
    const handoff = deterministic ?? reply?.handoff ??
      (!reply ? { reason: exhausted ? 'AI_CREDITS_EXHAUSTED' as const : 'AI_UNAVAILABLE' as const,
        department: 'Atendimento Geral', priority: 'NORMAL' as const } : undefined);
    if (handoff) {
      const triageIntents = { EXPLICIT_REQUEST: 'Solicitação de atendimento humano',
        COMPLAINT_OR_DAMAGE: 'Reclamação ou avaria', WHOLESALE_NEGOTIATION: 'Negociação no atacado',
        AUTOMATION_RULE: 'Regra de automação: ' + (deterministic?.automationName ?? '') };
      if (deterministic && deterministic.reason in triageIntents) {
        const intent = triageIntents[deterministic.reason as keyof typeof triageIntents];
        await query('UPDATE conversations SET detected_intent=$2, confidence_score=NULL WHERE id=$1', [conversationId(id), intent]);
      }
      await handoffMessage(current, handoff, available && companyHours.open, exhausted?.fallbackMessage);
      return { ...empty, handoffTriggered: true };
    }
    if (!reply) return empty;
    if (current.channel === 'WHATSAPP') {
      try { await sendWhatsApp(current.contactPhone, reply.replyText); }
      catch {
        await audit('CHANNEL_DELIVERY_FAILED', 'CONVERSATION', undefined, id, { channel: 'WHATSAPP' });
        await enqueueHuman(id, { reason: 'OUT_OF_SCOPE', department: 'Atendimento Geral', priority: 'NORMAL' }, available);
        return { ...empty, handoffTriggered: true };
      }
    }
    const aiReply = await insertMessage(id, 'BOT', 'Assistente Virtual ' + (await getBranding()).name, reply.replyText,
      { sources: reply.sourcesCited, tokens: reply.tokensUsed });
    if (reply.resolved && /\b(resolvid[oa]|resolveu|solucionad[oa])\b/i.test(message.content)) {
      await query("UPDATE conversations SET status='RESOLVED', resolved_at=now(), resolved_by='AI' WHERE id=$1", [conversationId(id)]);
      await audit('CONVERSATION_RESOLVED_BY_AI', 'CONVERSATION', undefined, id);
    }
    return { message, aiReply, handoffTriggered: false };
  });
}

export async function processWidgetReply(id: string, messageId: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(messageId)) {
    throw new HttpError(404, 'Mensagem não encontrada.');
  }
  const conversation = await getConversation(id);
  if (conversation.channel !== 'WIDGET') throw new HttpError(404, 'Conversa não encontrada.');
  const message = await one<Message>(`SELECT ${messageColumns} FROM messages
    WHERE id=$1 AND conversation_id=$2 AND sender_type='CUSTOMER'`, [messageId, conversationId(id)]);
  if (!message) throw new HttpError(404, 'Mensagem não encontrada.');
  return processCustomerReply(id, conversation, message);
}

export async function sendAgent(id: string, actor: User, content: string) {
  return transaction(async () => {
    const conversation = await getConversation(id, true);
    await requireDepartment(actor,conversation.department);
    if (!['HUMAN_ACTIVE','WAITING_FOR_CUSTOMER'].includes(conversation.status) || conversation.assignedUserId !== actor.id)
      throw new HttpError(409, 'Assuma o atendimento antes de responder.');
    if (conversation.channel === 'WHATSAPP') await sendWhatsApp(conversation.contactPhone, content);
    if (conversation.channel === 'EMAIL' || (conversation.channel === 'API' && !conversation.isInternal))
      throw new HttpError(409, 'O canal desta conversa não tem envio configurado.');
    const message = await insertMessage(id, 'AGENT', actor.name, content, { senderId: actor.id });
    if (message) await audit('AGENT_MESSAGE_SENT','CONVERSATION',actor,id,{messageId:message.id});
    return { message, aiReply: null };
  });
}

export async function changeStatus(id: string, actor: User, status: ConversationStatus, take = false, dispositionId?: string | null) {
  return transaction(async () => {
    const current = await getConversation(id, true);
    await requireDepartment(actor,current.department);
    if (status === 'BOT_ACTIVE' && current.isInternal) throw new HttpError(409,'Chamados internos são atendidos pela equipe.');
    if (!handoffEngine.isValidTransition(current.status, status))
      throw new HttpError(409, 'Transição de atendimento inválida.');
    if (current.assignedUserId && current.assignedUserId !== actor.id && actor.role === 'AGENT')
      throw new HttpError(403, 'O atendimento já possui um responsável.');
    if (status === 'HUMAN_ACTIVE' && !take && !current.assignedUserId) throw new HttpError(409, 'Assuma o atendimento primeiro.');
    if (take && !await activeLimit(actor.id)) throw new HttpError(409, 'O limite de atendimentos ativos deste operador foi atingido.');
    if ((status === 'RESOLVED' || status === 'CLOSED') && dispositionId) {
      const disposition = await one<{ id: string }>('SELECT id FROM dispositions WHERE id=$1 AND active', [dispositionId]);
      if (!disposition) throw new HttpError(400, 'Tabulação inválida ou inativa.');
    }
    if (status === 'CLOSED' || status === 'RESOLVED') {
      const setting = await one<{ settings: Record<string, unknown> }>('SELECT settings FROM company_settings WHERE id=true');
      if (setting?.settings?.requireDisposition === true && !dispositionId && !current.dispositionId)
        throw new HttpError(409, 'Selecione uma tabulação antes de encerrar o atendimento.');
    }
    if (current.status === status && !take) return current;
    await query(`UPDATE conversations SET status=$2::conversation_status, last_message_at=now(),
      assigned_user_id=CASE WHEN $3 THEN $4::uuid WHEN $2::conversation_status IN ('BOT_ACTIVE','WAITING_FOR_HUMAN') THEN NULL ELSE assigned_user_id END,
      handoff_at=CASE WHEN $2::conversation_status='WAITING_FOR_HUMAN' THEN coalesce(handoff_at,now()) ELSE handoff_at END,
      resolved_at=CASE WHEN $2::conversation_status='RESOLVED' THEN now() WHEN $2::conversation_status IN ('BOT_ACTIVE','HUMAN_ACTIVE') THEN NULL ELSE resolved_at END,
      closed_at=CASE WHEN $2::conversation_status='CLOSED' THEN now() ELSE NULL END,
      disposition_id=coalesce($5::uuid, disposition_id),
      resolved_by=CASE WHEN $2::conversation_status='RESOLVED' THEN 'HUMAN' WHEN $2::conversation_status='CLOSED' THEN coalesce(resolved_by,'HUMAN')
        WHEN $2::conversation_status IN ('BOT_ACTIVE','HUMAN_ACTIVE') THEN NULL ELSE resolved_by END
      WHERE id=$1`, [conversationId(id), status, take, actor.id, dispositionId || null]);
    await audit(take ? 'CONVERSATION_TAKEN_BY_AGENT' : 'CONVERSATION_STATUS_CHANGED', 'CONVERSATION', actor, id,
      { previousStatus: current.status, status });
    return getConversation(id);
  });
}

export async function transferConversation(id: string, actor: User, department: string, assignedUserId?: string | null) {
  return transaction(async () => {
    const current = await getConversation(id, true);
    await requireDepartment(actor,current.department);
    if (['RESOLVED','CLOSED'].includes(current.status)) throw new HttpError(409, 'Reabra o atendimento para transferi-lo.');
    if (current.assignedUserId && current.assignedUserId !== actor.id && actor.role === 'AGENT')
      throw new HttpError(403, 'O atendimento já possui um responsável.');
    const target = await one<{customer_visible:boolean;settings:Record<string,unknown>}>('SELECT customer_visible,settings FROM departments WHERE name=$1',[department]);
    if (!target && department !== 'Atendimento Geral') throw new HttpError(400,'Setor de destino não encontrado.');
    if (target?.customer_visible === false && !(await getPlan())?.internalDepartments) throw new HttpError(403,'Setores internos indisponíveis no plano.');
    if (assignedUserId) {
      const assignee = await one<User>(`SELECT id,role,department,department_scoped AS "departmentScoped"
        FROM users WHERE id=$1 AND is_active AND role<>'AUDITOR'`, [assignedUserId]);
      if (!assignee || (assignee.role === 'AGENT' && !(await agentDepartments(assignee))?.includes(department)))
        throw new HttpError(400, 'Atendente inválido para o setor de destino.');
      if (!await activeLimit(assignedUserId)) throw new HttpError(409,'O limite de atendimentos ativos deste operador foi atingido.');
      if (target?.settings.onlineOnly === true && !await one(`SELECT 1 FROM staff_sessions WHERE user_id=$1
        AND expires_at>now() AND last_seen_at>now()-interval '5 minutes'`,[assignedUserId]))
        throw new HttpError(409,'O setor aceita apenas operadores conectados.');
    }
    const selectedUserId = assignedUserId || await assignNextOperator(department);
    await query(`UPDATE conversations SET department=$2, assigned_user_id=$3,
      status=(CASE WHEN $3::uuid IS NULL THEN 'WAITING_FOR_HUMAN' ELSE 'HUMAN_ACTIVE' END)::conversation_status,
      handoff_at=coalesce(handoff_at,now()), last_message_at=now() WHERE id=$1`, [conversationId(id), department, selectedUserId]);
    await audit('CONVERSATION_TRANSFERRED', 'CONVERSATION', actor, id, { department, assignedUserId:selectedUserId });
    return getConversation(id);
  });
}
