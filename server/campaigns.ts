import { HttpError } from './auth.js';
import { audit, one, query, rows, transaction } from './db.js';
import { channelEnabled, sendWhatsAppTemplate, whatsappConfigured } from './integrations.js';
import type { User } from './types.js';

type Campaign = {
  id: string;
  templateId: string | null;
  segment: Record<string, unknown>;
  status: string;
  scheduledAt: Date | null;
};

export async function dispatchCampaign(id: string, actor?: User) {
  const campaign = await transaction(async () => {
    const current = await one<Campaign>(`SELECT id,template_id AS "templateId",segment,status,scheduled_at AS "scheduledAt"
      FROM whatsapp_campaigns WHERE id=$1 FOR UPDATE`, [id]);
    if (!current) throw new HttpError(404, 'Campanha não encontrada.');
    if (current.status === 'RUNNING') throw new HttpError(409, 'A campanha já está sendo processada.');
    if (!current.templateId) throw new HttpError(409, 'Associe um template aprovado à campanha antes de disparar.');
    if (!await channelEnabled('whatsapp')) throw new HttpError(409, 'Ative o canal WhatsApp antes do disparo.');
    if (!await whatsappConfigured()) throw new HttpError(409, 'Configure as credenciais da WhatsApp Cloud API antes do disparo.');
    const template = await one<{ name: string; language: string; body: string; providerStatus: string }>(
      `SELECT name,language,body,provider_status AS "providerStatus" FROM whatsapp_templates WHERE id=$1`,
      [current.templateId],
    );
    if (!template || template.providerStatus !== 'APPROVED') throw new HttpError(409, 'O template precisa estar aprovado pela Meta.');
    if (/\{\{\s*\d+\s*\}\}/.test(template.body) && (template.body.match(/\{\{\s*\d+\s*\}\}/g) ?? []).length > 1)
      throw new HttpError(409, 'Este template tem mais de uma variável no corpo; use um template com uma variável ou sem variáveis.');
    await query(`UPDATE whatsapp_campaigns SET status='RUNNING',updated_at=now() WHERE id=$1`, [id]);
    return { current, template };
  });

  const audience = await rows<{ id: string; phone: string; name: string }>(
    `SELECT c.id,c.phone,c.name FROM contacts c
      WHERE c.phone IS NOT NULL AND c.blocked_at IS NULL AND c.consent_at IS NOT NULL
        AND ($1::text IS NULL OR EXISTS(SELECT 1 FROM contact_wallet_members m WHERE m.contact_id=c.id AND m.wallet_id=$1::uuid))
        AND ($2::text IS NULL OR EXISTS(SELECT 1 FROM contact_tag_links t WHERE t.contact_id=c.id AND t.tag_id=$2::uuid))
      ORDER BY c.id LIMIT 500`,
    [typeof campaign.current.segment.walletId === 'string' ? campaign.current.segment.walletId : null,
      typeof campaign.current.segment.tagId === 'string' ? campaign.current.segment.tagId : null],
  );
  let sent = 0;
  let failed = 0;
  for (const contact of audience) {
    const delivery = await one<{ id: string; status: string }>(
      `INSERT INTO campaign_deliveries(campaign_id,contact_id,status)
        VALUES($1,$2,'PENDING') ON CONFLICT(campaign_id,contact_id) DO UPDATE
        SET status=CASE WHEN campaign_deliveries.status='SENT' THEN 'SENT' ELSE 'PENDING' END,
          error=NULL,updated_at=now()
        RETURNING id,status`,
      [id, contact.id],
    );
    if (delivery?.status === 'SENT') continue;
    try {
      const placeholders = campaign.template.body.match(/\{\{\s*\d+\s*\}\}/g) ?? [];
      await sendWhatsAppTemplate(contact.phone, campaign.template.name, campaign.template.language,
        placeholders.length ? [contact.name] : []);
      await query(`UPDATE campaign_deliveries SET status='SENT',sent_at=now(),error=NULL,updated_at=now()
        WHERE id=$1`, [delivery?.id]);
      sent++;
    } catch (error) {
      await query(`UPDATE campaign_deliveries SET status='FAILED',error=$2,updated_at=now() WHERE id=$1`,
        [delivery?.id, error instanceof Error ? error.message.slice(0, 300) : 'Falha no envio']);
      failed++;
    }
  }
  const status = failed ? 'FAILED' : 'COMPLETED';
  await query(`UPDATE whatsapp_campaigns SET status=$2,updated_at=now() WHERE id=$1`, [id, status]);
  await audit('WHATSAPP_CAMPAIGN_DISPATCHED', 'CAMPAIGN', actor, id,
    { recipients: audience.length, sent, failed, status });
  return { recipients: audience.length, sent, failed, status };
}

export async function dispatchScheduledCampaigns() {
  const due = await rows<{ id: string }>(`SELECT id FROM whatsapp_campaigns
    WHERE status='SCHEDULED' AND scheduled_at<=now() ORDER BY scheduled_at,id LIMIT 10`);
  let completed = 0;
  let failed = 0;
  for (const { id } of due) {
    try {
      await dispatchCampaign(id);
      completed++;
    } catch (error) {
      await query(`UPDATE whatsapp_campaigns SET status='FAILED',updated_at=now() WHERE id=$1 AND status<>'RUNNING'`, [id]);
      console.error('Falha ao disparar campanha agendada', id, error instanceof Error ? error.message : 'Falha');
      failed++;
    }
  }
  return { completed, failed };
}
