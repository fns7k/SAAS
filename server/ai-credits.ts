import { HttpError } from './auth.js';
import { one, query, transaction } from './db.js';

interface CreditBalance {
  periodStart: string;
  monthlyAllowance: number;
  monthlyUsed: number;
  extraRemaining: number;
  fallbackMessage: string;
  enabled: boolean;
  averageCreditsPerResolvedConversation: number | null;
}

export class AICreditsExhausted extends HttpError {
  constructor(public readonly fallbackMessage: string) {
    super(429, 'Os Créditos de Atendimento IA acabaram. O atendimento humano continua disponível.');
  }
}

async function readBalance(tenantId: string) {
  const result = await one<CreditBalance>(`
    WITH period AS (SELECT date_trunc('month', statement_timestamp() AT TIME ZONE 'UTC')::date AS start),
    spent AS (
      SELECT coalesce(sum(monthly_credits) FILTER (WHERE period_start=period.start),0) AS monthly,
        coalesce(sum(extra_credits),0) AS extra
      FROM ai_usage_logs CROSS JOIN period WHERE tenant_id=$1
    ),
    historical AS (
      SELECT sum(l.monthly_credits::bigint+l.extra_credits+l.overage_credits)::float8 /
        nullif(count(DISTINCT l.conversation_id),0) AS average
      FROM ai_usage_logs l JOIN conversations c ON c.tenant_id=l.tenant_id AND c.id=l.conversation_id
      WHERE l.tenant_id=$1 AND c.status IN ('RESOLVED','CLOSED')
    )
    SELECT period.start::text AS "periodStart",
      coalesce(s.ai_credit_override,p.monthly_ai_credits,0) AS "monthlyAllowance",
      spent.monthly::float8 AS "monthlyUsed",
      greatest(0,(SELECT coalesce(sum(credits),0) FROM ai_credit_grants WHERE tenant_id=t.id)-spent.extra)::float8 AS "extraRemaining",
      t.ai_fallback_message AS "fallbackMessage",
      coalesce(t.active AND s.status='ACTIVE' AND p.active AND p.gemini_ai,false) AS enabled,
      historical.average AS "averageCreditsPerResolvedConversation"
    FROM tenants t CROSS JOIN period CROSS JOIN spent CROSS JOIN historical
    LEFT JOIN tenant_subscriptions s ON s.tenant_id=t.id LEFT JOIN plans p ON p.id=s.plan_id
    WHERE t.id=$1`, [tenantId]);
  if (!result) throw new HttpError(404, 'Empresa não encontrada.');
  return result;
}

export async function getAICredits(tenantId: string) {
  const { enabled, averageCreditsPerResolvedConversation: average, ...balance } = await readBalance(tenantId);
  const available = Math.max(0, balance.monthlyAllowance - balance.monthlyUsed) + balance.extraRemaining;
  return { ...balance, enabled, exhausted: enabled && available === 0, available,
    estimatedConversations: average && average > 0 ? Math.floor(available / average) : null };
}

export async function setAIFallbackMessage(tenantId: string, message: string) {
  await query('UPDATE tenants SET ai_fallback_message=$2 WHERE id=$1', [tenantId, message]);
  return getAICredits(tenantId);
}

export async function grantAICredits(tenantId: string, actorId: string, credits: number, reference: string) {
  return transaction(async () => {
    const authorized = await one(`SELECT 1 FROM platform_administrators a
      JOIN saas_role_permissions p ON p.role_code=a.role_code
      WHERE a.user_id=$1 AND p.permission_code='platform.ai_credits.grant'`, [actorId]);
    if (!authorized) throw new HttpError(403, 'Ação restrita à administração da plataforma.');
    if (!await lockTenant(tenantId)) throw new HttpError(404, 'Empresa não encontrada.');
    const params = [tenantId, reference, credits, actorId];
    const inserted = await one(`INSERT INTO ai_credit_grants(tenant_id,reference,credits,granted_by)
      VALUES ($1,$2,$3,$4) ON CONFLICT (tenant_id,reference) DO NOTHING RETURNING id`, params);
    if (!inserted && !await one('SELECT 1 FROM ai_credit_grants WHERE tenant_id=$1 AND reference=$2 AND credits=$3',
      params.slice(0, 3))) throw new HttpError(409, 'Esta referência já foi usada com outro valor.');
    return getAICredits(tenantId);
  });
}

function lockTenant(tenantId: string) {
  return one('SELECT id FROM tenants WHERE id=$1 FOR NO KEY UPDATE', [tenantId]);
}

interface UsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  toolUsePromptTokenCount?: number;
  totalTokenCount?: number;
}

interface CreditRequest {
  tenantId: string;
  requestId: string;
  model: string;
  conversationId?: string;
}

export async function chargeAIRequest<T extends { usageMetadata?: UsageMetadata }>(
  request: CreditRequest, generate: () => Promise<T>,
) {
  const { tenantId, requestId, conversationId, model } = request;
  return transaction(async () => {
    // Serialize calls per company so concurrent requests share a single authoritative balance.
    await lockTenant(tenantId);
    const balance = await readBalance(tenantId);
    if (!balance.enabled) throw new HttpError(403, 'A IA está indisponível no plano desta empresa.');
    const monthlyRemaining = Math.max(0, balance.monthlyAllowance - balance.monthlyUsed);
    if (monthlyRemaining + balance.extraRemaining === 0) throw new AICreditsExhausted(balance.fallbackMessage);
    if (await one('SELECT 1 FROM ai_usage_logs WHERE tenant_id=$1 AND request_id=$2', [tenantId, requestId])) {
      throw new HttpError(409, 'Esta solicitação de IA já foi processada.');
    }

    const result = await generate();
    const usage = result.usageMetadata;
    if (!usage || [usage.promptTokenCount, usage.candidatesTokenCount, usage.totalTokenCount].every(value => value == null)) {
      throw new HttpError(502, 'O provedor de IA não informou o consumo da solicitação.');
    }
    const prompt = usage.promptTokenCount ?? 0;
    const completion = usage.candidatesTokenCount ?? 0;
    const total = usage.totalTokenCount ??
      (prompt + completion + (usage.thoughtsTokenCount ?? 0) + (usage.toolUsePromptTokenCount ?? 0));
    const credits = Math.ceil(total / 1000);
    const monthly = Math.min(credits, monthlyRemaining);
    const extra = Math.min(credits - monthly, balance.extraRemaining);
    // The final request may cost more than the remaining balance. Track the difference
    // separately so it cannot consume credits from a later grant or renewal.
    await query(`INSERT INTO ai_usage_logs(tenant_id,request_id,conversation_id,model_name,period_start,
      prompt_tokens,completion_tokens,total_tokens,monthly_credits,extra_credits,overage_credits)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [tenantId,requestId,conversationId,model,balance.periodStart,prompt,completion,total,monthly,extra,credits-monthly-extra]);
    return { result, tokensUsed:total, creditsUsed:monthly+extra };
  });
}
