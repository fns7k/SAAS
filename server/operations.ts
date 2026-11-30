import { HttpError } from './auth.js';
import { conversationId } from './conversations.js';
import { audit, one, query, rows, transaction } from './db.js';
import type { AuditLog, Delivery, PrivacyRequest, ReportMetrics, User } from './types.js';

export async function metrics(from?: string, to?: string): Promise<ReportMetrics> {
  const result = await one<ReportMetrics>(`
    WITH scoped AS (
      SELECT * FROM conversations WHERE ($1::date IS NULL OR created_at >= ($1::date::timestamp AT TIME ZONE 'America/Sao_Paulo'))
      AND ($2::date IS NULL OR created_at < (($2::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
    ), counts AS (
      SELECT count(*)::int AS total,
        count(*) FILTER(WHERE status NOT IN ('RESOLVED','CLOSED'))::int AS open,
        count(*) FILTER(WHERE status='BOT_ACTIVE')::int AS bot,
        count(*) FILTER(WHERE status='WAITING_FOR_HUMAN')::int AS waiting,
        count(*) FILTER(WHERE status IN ('HUMAN_ACTIVE','WAITING_FOR_CUSTOMER'))::int AS human,
        count(*) FILTER(WHERE resolved_by='AI')::int AS resolved_ai,
        count(*) FILTER(WHERE resolved_by='HUMAN')::int AS resolved_human,
        count(*) FILTER(WHERE handoff_at IS NOT NULL OR assigned_user_id IS NOT NULL OR
          EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=scoped.id AND m.sender_type='AGENT'))::int AS transferred,
        avg(confidence_score)::float AS confidence,
        avg(extract(epoch FROM (coalesce(resolved_at,closed_at)-created_at))/60)::float AS resolution_minutes
      FROM scoped
    ), first_response AS (
      SELECT avg(extract(epoch FROM (response_at-customer_at)))::float AS seconds
      FROM (SELECT c.id, min(m.created_at) FILTER(WHERE m.sender_type='CUSTOMER') AS customer_at,
        min(m.created_at) FILTER(WHERE m.sender_type IN ('AGENT','BOT')) AS response_at
        FROM scoped c JOIN messages m ON m.conversation_id=c.id GROUP BY c.id) m
      WHERE response_at >= customer_at
    ), feedback AS (
      SELECT count(*)::int AS total, avg(rating)::float AS csat FROM customer_feedback f JOIN scoped c ON c.id=f.conversation_id
    )
    SELECT counts.total AS "totalConversations", open AS "openConversations", bot AS "botActive", waiting AS "waitingForHuman",
      human AS "humanActive", resolved_ai AS "resolvedByAI", resolved_human AS "resolvedByHuman", transferred AS "transferredToHuman",
      coalesce(100.0*resolved_ai/nullif(resolved_ai+resolved_human,0),0)::float AS "resolutionRate",
      coalesce(100.0*transferred/nullif(counts.total,0),0)::float AS "transferRate",
      confidence AS "averageConfidence", resolution_minutes AS "avgResolutionTimeMinutes",
      feedback.csat AS "averageCsat", feedback.total AS "totalFeedbackCount", first_response.seconds AS "avgFirstResponseTimeSeconds",
      '{"WIDGET":0,"WHATSAPP":0,"EMAIL":0,"API":0}'::jsonb || coalesce((SELECT jsonb_object_agg(channel,n) FROM
        (SELECT channel,count(*) n FROM scoped GROUP BY channel) t),'{}') AS channels,
      coalesce((SELECT jsonb_object_agg(intent,n) FROM
        (SELECT coalesce(detected_intent,'Sem classificação') intent,count(*) n FROM scoped GROUP BY 1) t),'{}') AS intents,
      coalesce((SELECT jsonb_object_agg(handoff_reason,n) FROM
        (SELECT handoff_reason,count(*) n FROM scoped WHERE handoff_reason IS NOT NULL GROUP BY handoff_reason) t),'{}') AS "handoffReasons"
    FROM counts JOIN feedback ON true JOIN first_response ON true`, [from, to]);
  return result!;
}

const privacyColumns = `id, contact_name AS "contactName", contact_email AS "contactEmail", contact_phone AS "contactPhone", contact_document AS "contactDocument",
  request_type AS "requestType", status, justification, resolution_notes AS "resolutionNotes",
  resolved_by AS "resolvedBy", created_at AS "createdAt", updated_at AS "updatedAt"`;

export function listPrivacyRequests() {
  return rows<PrivacyRequest>(`SELECT ${privacyColumns} FROM privacy_requests ORDER BY created_at DESC`);
}

export async function createPrivacyRequest(actor: User, data: Pick<PrivacyRequest,'contactName'|'contactEmail'|'contactPhone'|'contactDocument'|'requestType'|'justification'>) {
  return transaction(async () => {
    const request = await one<PrivacyRequest>(`INSERT INTO privacy_requests(contact_name,contact_email,contact_document,request_type,justification,contact_phone)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${privacyColumns}`,
      [data.contactName, data.contactEmail.toLowerCase(), data.contactDocument, data.requestType, data.justification, data.contactPhone]);
    await audit('LGPD_REQUEST_SUBMITTED', 'PRIVACY', actor, request?.id, { type: data.requestType });
    return request;
  });
}

type Subject = Pick<PrivacyRequest, 'contactEmail' | 'contactPhone'>;

const subjects = (subject: Subject) => [subject.contactEmail || '', subject.contactPhone || ''];
const matchSubject = "(($1<>'' AND lower(p.email)=lower($1)) OR ($2<>'' AND p.phone=$2))";

async function subjectData(subject: Subject) {
  const identifiers = subjects(subject);
  const contacts = await rows(`SELECT p.* FROM contacts p WHERE ${matchSubject}`, identifiers);
  const conversations = await rows(`SELECT to_jsonb(c) - 'widget_token_hash' - 'widget_token_expires_at' AS conversation
    FROM conversations c JOIN contacts p ON p.id=c.contact_id WHERE ${matchSubject}`, identifiers);
  const messages = await rows(`SELECT m.conversation_id, m.sender_type, m.content, m.created_at FROM messages m
    JOIN conversations c ON c.id=m.conversation_id JOIN contacts p ON p.id=c.contact_id
    WHERE ${matchSubject} AND NOT m.is_internal AND m.sender_type<>'SYSTEM' ORDER BY m.created_at`, identifiers);
  const feedback = await rows(`SELECT f.conversation_id, f.rating, f.comment, f.created_at FROM customer_feedback f
    JOIN conversations c ON c.id=f.conversation_id JOIN contacts p ON p.id=c.contact_id WHERE ${matchSubject}`, identifiers);
  return { contacts, conversations, messages, feedback };
}

export async function exportSubject(actor: User, id: string, confirm: boolean) {
  if (!confirm) throw new HttpError(400, 'Confirme a exportação após verificar a identidade do titular.');
  return transaction(async () => {
    const request = await one<PrivacyRequest>(`SELECT ${privacyColumns} FROM privacy_requests WHERE id=$1 FOR UPDATE`, [id]);
    if (!request || request.requestType !== 'ACCESS' || request.status === 'REJECTED') throw new HttpError(404, 'Pedido de acesso indisponível.');
    const data = await subjectData(request);
    await query("UPDATE privacy_requests SET status='COMPLETED', resolved_by=$2, updated_at=now() WHERE id=$1", [id, actor.id]);
    await audit('LGPD_DATA_EXPORTED', 'PRIVACY', actor, id, { contacts: data.contacts.length });
    return data;
  });
}

export async function updatePrivacyRequest(actor: User, id: string, status: PrivacyRequest['status'], notes?: string, confirm?: boolean, changes?: { contactName?: string; contactEmail?: string }) {
  return transaction(async () => {
    const request = await one<PrivacyRequest>(`SELECT ${privacyColumns} FROM privacy_requests WHERE id=$1 FOR UPDATE`, [id]);
    if (!request) throw new HttpError(404, 'Solicitação não encontrada.');
    if (['COMPLETED','REJECTED'].includes(request.status)) throw new HttpError(409, 'Solicitação encerrada.');
    const destructive = status === 'COMPLETED' && ['ANONYMIZATION','DELETION'].includes(request.requestType);
    if (status === 'COMPLETED' && request.requestType === 'ACCESS') throw new HttpError(409, 'Use a ação de exportar para concluir.');
    if (status === 'COMPLETED' && request.requestType === 'RECTIFICATION') {
      if (!confirm || (!changes?.contactName && !changes?.contactEmail))
        throw new HttpError(400, 'Confirme a operação e informe os dados corrigidos.');
      const corrected = await query(`UPDATE contacts p SET name=coalesce($3,name), email=coalesce($4,email), updated_at=now()
        WHERE ${matchSubject}`, [...subjects(request), changes.contactName, changes.contactEmail?.toLowerCase()]);
      if (!corrected.rowCount) throw new HttpError(404, 'Nenhum contato encontrado para retificação.');
      await audit('LGPD_DATA_RECTIFIED', 'PRIVACY', actor, id, { contacts: corrected.rowCount });
    }
    if (destructive) {
      if (!confirm) throw new HttpError(400, 'Confirme a operação após verificar a identidade do titular.');
      const contacts = await rows<{ id: string }>(`SELECT p.id FROM contacts p WHERE ${matchSubject} FOR UPDATE`, subjects(request));
      const ids = contacts.map(contact => contact.id);
      const conversations = await rows<{ id: string }>('SELECT id FROM conversations WHERE contact_id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [ids]);
      const conversationIds = conversations.map(conversation => conversation.id);
      await query('DELETE FROM internal_notes WHERE conversation_id=ANY($1::uuid[])', [conversationIds]);
      await query('DELETE FROM customer_feedback WHERE conversation_id=ANY($1::uuid[])', [conversationIds]);
      await query('DELETE FROM messages WHERE conversation_id=ANY($1::uuid[])', [conversationIds]);
      await query('DELETE FROM deliveries WHERE conversation_id=ANY($1::uuid[])', [conversationIds]);
      if (request.requestType === 'DELETION') await query('DELETE FROM conversations WHERE id=ANY($1::uuid[])', [conversationIds]);
      else await query(`UPDATE conversations SET contact_id=NULL, widget_token_hash=NULL,widget_token_expires_at=NULL,subject=NULL, summary=NULL,
        detected_intent=NULL, confidence_score=NULL, status='CLOSED', closed_at=coalesce(closed_at,now())
        WHERE id=ANY($1::uuid[])`, [conversationIds]);
      await query('DELETE FROM contacts WHERE id=ANY($1::uuid[])', [ids]);
      await query(`UPDATE privacy_requests SET contact_name='Titular removido', contact_email='',
        contact_phone=NULL, contact_document=NULL, justification=NULL, resolution_notes=NULL
        WHERE ($1<>'' AND lower(contact_email)=lower($1)) OR ($2<>'' AND contact_phone=$2)`, subjects(request));
      await audit(request.requestType === 'DELETION' ? 'LGPD_DATA_DELETED' : 'LGPD_DATA_ANONYMIZED', 'PRIVACY', actor, id,
        { contacts: ids.length, conversations: conversationIds.length });
    }
    const updated = await one<PrivacyRequest>(`UPDATE privacy_requests SET status=$2, resolution_notes=$3,
      resolved_by=$4, updated_at=now() WHERE id=$1 RETURNING ${privacyColumns}`, [id, status, destructive ? null : notes, actor.id]);
    await audit('LGPD_REQUEST_UPDATED', 'PRIVACY', actor, id, { status });
    return updated;
  });
}

export async function retentionDays() {
  const saved = await one<{ days: number }>('SELECT days FROM retention_policy');
  return saved?.days ?? Number(process.env.DATA_RETENTION_DAYS || 365);
}

export async function applyRetention(actor?: User) {
  return transaction(async () => {
    const days = await retentionDays();
    const result = await query(`DELETE FROM conversations WHERE status IN ('RESOLVED','CLOSED')
      AND greatest(resolved_at,closed_at,last_message_at) < now() - make_interval(days => $1)`, [days]);
    const contacts = await query(`DELETE FROM contacts p WHERE p.created_at < now() - make_interval(days => $1)
      AND NOT EXISTS(SELECT 1 FROM conversations c WHERE c.contact_id=p.id)`, [days]);
    if (actor || result.rowCount || contacts.rowCount)
      await audit('LGPD_RETENTION_APPLIED', 'PRIVACY', actor, undefined, { days, conversations: result.rowCount, contacts: contacts.rowCount });
    return { conversations: result.rowCount ?? 0, contacts: contacts.rowCount ?? 0 };
  });
}

export function listAudit(search: string, limit: number, offset: number) {
  return rows<AuditLog>(`SELECT id, user_id AS "userId", user_email AS "userEmail", action, resource_type AS "resourceType",
    resource_id AS "resourceId", details, created_at AS "createdAt" FROM audit_logs
    WHERE strpos(lower(concat_ws(' ',action,resource_type,resource_id,user_email)),lower($1)) > 0 OR $1=''
    ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`, [search, limit, offset]);
}

const deliveryColumns = `id, 'conv-' || conversation_id AS "conversationId", order_reference AS "orderReference",
  tracking_code AS "trackingCode", status, updated_at AS "updatedAt"`;

const deliveryDepartment = `coalesce((SELECT c.department FROM conversations c WHERE c.id=deliveries.conversation_id),'Logística')`;

export function listDeliveries(sectors: string[]|null) {
  return rows<Delivery>(`SELECT ${deliveryColumns} FROM deliveries
    WHERE $1::text[] IS NULL OR ${deliveryDepartment}=ANY($1) ORDER BY updated_at DESC`, [sectors]);
}

export async function saveDelivery(actor: User, delivery: Omit<Delivery,'updatedAt'|'id'>, id?: string, sectors?:string[]|null) {
  return transaction(async () => {
    const conversation = delivery.conversationId ? conversationId(delivery.conversationId) : null;
    if (sectors) {
      const target = conversation ? await one<{department:string}>('SELECT department FROM conversations WHERE id=$1',[conversation]) : {department:'Logística'};
      if (!target || !sectors.includes(target.department)) throw new HttpError(403,'Pedido fora dos seus setores.');
      if (id && !await one(`SELECT id FROM deliveries WHERE id=$1 AND ${deliveryDepartment}=ANY($2::text[]) FOR UPDATE`,[id,sectors]))
        throw new HttpError(404,'Entrega não encontrada.');
    }
    const parameters = [conversation, delivery.orderReference,
      delivery.trackingCode, delivery.status];
    const saved = id ? await one<Delivery>(`UPDATE deliveries SET conversation_id=$1, order_reference=$2, tracking_code=$3,
      status=$4, updated_at=now() WHERE id=$5 RETURNING ${deliveryColumns}`, [...parameters, id]) :
      await one<Delivery>(`INSERT INTO deliveries(conversation_id,order_reference,tracking_code,status)
        VALUES ($1,$2,$3,$4) RETURNING ${deliveryColumns}`, parameters);
    if (!saved) throw new HttpError(404, 'Entrega não encontrada.');
    await audit(id ? 'DELIVERY_UPDATED' : 'DELIVERY_CREATED', 'DELIVERY', actor, saved.id, { status: saved.status });
    return saved;
  });
}
