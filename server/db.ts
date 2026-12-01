import { AsyncLocalStorage } from 'node:async_hooks';
import { readFile, readdir } from 'node:fs/promises';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import type { AIConfiguration, User } from './types.js';

const clients = new AsyncLocalStorage<PoolClient>();
const tenantScopes = new AsyncLocalStorage<string | undefined>();
const migrationsDirectory = new URL('../database/migrations/', import.meta.url);
export const vitazzaTenantId = '00000000-0000-4000-8000-000000000001';
export const tenantId = () => tenantScopes.getStore();
export function withTenant<T>(id: string, work: () => T) {
  if (clients.getStore() && tenantId() !== id) throw new Error('Não é possível trocar o escopo durante uma transação.');
  return tenantScopes.run(id, work);
}
export function withoutTenant<T>(work: () => T) {
  if (clients.getStore()) throw new Error('Não é possível trocar o escopo durante uma transação.');
  return tenantScopes.run(undefined, work);
}
let pool: Pool | undefined;

function database() {
  if (!pool) {
    if (!process.env.DATABASE_URL && !process.env.PGHOST) throw new Error('Configure DATABASE_URL ou as variáveis PG*.');
    pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000,
      max: process.env.VERCEL === '1' ? 4 : 10 });
    pool.on('error', (error) => console.error('PostgreSQL: conexão ociosa interrompida', error.message));
  }
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []) {
  const connection = clients.getStore();
  if (connection) return connection.query<T>(sql, params);
  if (!tenantId()) {
    const statement = {text:sql,values:params,query_timeout:15000};
    return database().query<T>(statement);
  }
  return transaction(() => clients.getStore()!.query<T>(sql, params));
}

export async function rows<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await query<T>(sql, params)).rows;
}

export async function one<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(sql, params))[0];
}

export async function transaction<T>(work: () => Promise<T>): Promise<T> {
  if (clients.getStore()) return work();
  const connection = await database().connect();
  let discarded = false;
  try {
    await connection.query('BEGIN');
    const scope = tenantId();
    if (scope) {
      await connection.query('SET LOCAL statement_timeout = 15000');
      await connection.query('SET LOCAL idle_in_transaction_session_timeout = 35000');
      await connection.query('SET LOCAL ROLE vitazza_runtime');
      await connection.query("SELECT set_config('vitazza.tenant_id',$1,true)", [scope]);
    }
    const result = await clients.run(connection, work);
    await connection.query('COMMIT');
    return result;
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => { discarded = true; });
    throw error;
  } finally {
    connection.release(discarded);
  }
}

export async function initializeDatabase() {
  for (let attempt = 1; ; attempt++) {
    try {
      await query('SELECT 1');
      break;
    } catch (error) {
      if (attempt >= 8 || (!process.env.DATABASE_URL && !process.env.PGHOST)) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  await transaction(async () => {
    await query("SET LOCAL lock_timeout = '30s'");
    await query("SET LOCAL statement_timeout = '5min'");
    await query('SELECT pg_advisory_xact_lock(20261127)');
    await query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
    const migrations = (await readdir(migrationsDirectory)).filter(name => name.endsWith('.sql')).sort();
    for (const name of migrations) {
      if (await one('SELECT 1 FROM schema_migrations WHERE name=$1', [name])) continue;
      // The previous Compose file initialized the original schema directly.
      const existing = name === '001_initial_schema.sql' && await one("SELECT 1 WHERE to_regclass('conversations') IS NOT NULL AND to_regclass('knowledge_chunks') IS NOT NULL");
      if (!existing) {
        try {
          const sql = await readFile(new URL(name, migrationsDirectory), 'utf8');
          await query(sql.replace(/^\s*BEGIN;\s*([\s\S]*)\s*COMMIT;\s*$/i, '$1'));
        } catch (error) {
          console.error('Falha na migração:', name);
          throw error;
        }
      }
      await query('INSERT INTO schema_migrations(name) VALUES ($1)', [name]);
    }
    await query("SELECT set_config('vitazza.tenant_id',$1,true)", [vitazzaTenantId]);
    if (process.env.SEED_VITAZZA === 'true' && !await one("SELECT 1 FROM schema_migrations WHERE name='seed/001_seed_vitazza.sql'")) {
      await query(await readFile(new URL('../database/seeds/001_seed_vitazza.sql', import.meta.url), 'utf8'));
      await query("INSERT INTO schema_migrations(name) VALUES ('seed/001_seed_vitazza.sql')");
    }
    const missingChunks = await rows<{ id: string; content: string }>(`SELECT id, content FROM knowledge_documents d
      WHERE d.tenant_id=active_tenant_id() AND NOT EXISTS (SELECT 1 FROM knowledge_chunks c WHERE c.document_id=d.id)`);
    const { indexDocument } = await import('./rag.js');
    for (const document of missingChunks) await indexDocument(document.id, document.content);
    await provisionAIConfig();
  });
  const unprotected = await withTenant(vitazzaTenantId,() => rows<{tableName:string}>(`SELECT c.relname AS "tableName"
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND
      (c.relname='tenants' OR EXISTS (SELECT 1 FROM pg_attribute a
        WHERE a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped))
      AND has_table_privilege(c.oid,'SELECT') AND NOT row_security_active(c.oid)`));
  if (unprotected.length) throw new Error('Isolamento por empresa inativo nas tabelas: ' + unprotected.map(item=>item.tableName).join(', '));
}

export async function provisionAIConfig() {
  await query('INSERT INTO ai_config(settings) VALUES ($1) ON CONFLICT DO NOTHING', [{
      model: process.env.OPENAI_MODEL_DEFAULT || 'gpt-5-nano',
      modelMode: 'PLAN',
      systemInstruction: 'Você é o assistente virtual da empresa. Responda em português do Brasil com clareza e cordialidade. Não invente informações de produtos, preços, disponibilidade, entregas ou políticas. Use as fontes cadastradas para fatos da empresa; quando não houver informação confirmada, explique isso e solicite ajuda humana.',
      toneOfVoice: 'Cordial e profissional',
      confidenceThreshold: 0.75,
      autoHandoffOnLowConfidence: true,
      enabled: true,
      businessHours: { timezone: 'America/Sao_Paulo', days: [1, 2, 3, 4, 5], start: '08:00', end: '18:00' },
      toolsEnabled: { catalogSearch: true, knowledgeRAG: true, commercialLead: true, humanHandoff: true },
  }]);
}

export async function closeDatabase() {
  await pool?.end();
  pool = undefined;
}

export async function getAIConfig() {
  const record = await one<{ settings: Omit<AIConfiguration, 'id' | 'updatedAt'>; updated_at: Date }>('SELECT settings, updated_at FROM ai_config');
  if (!record) throw new Error('Configuração da IA indisponível.');
  return { ...record.settings, modelMode: record.settings.modelMode ?? 'PLAN', id: 'default', updatedAt: record.updated_at.toISOString() };
}

export async function audit(action: string, entity: string, actor?: User, resourceId?: string, details?: Record<string, unknown>) {
  await transaction(async () => {
    await query('INSERT INTO audit_logs(action, resource_type, user_id, user_email, resource_id, details) VALUES ($1,$2,$3,$4,$5,$6)',
      [action, entity, actor?.id, actor?.email, resourceId, details]);
    const publishable = new Set([
      'CONVERSATION_CREATED','CONVERSATION_HANDOFF_TRIGGERED','CONVERSATION_STATUS_CHANGED',
      'CONVERSATION_TAKEN_BY_AGENT','CONVERSATION_TRANSFERRED','CUSTOMER_MESSAGE_RECEIVED',
      'AGENT_MESSAGE_SENT','CONTACT_CREATED','CONTACT_UPDATED','TICKET_CREATED','TICKET_UPDATED',
      'DELIVERY_CREATED','DELIVERY_UPDATED',
    ]);
    if (!tenantId() || !publishable.has(action)) return;
    const payload = JSON.stringify({ event:action, resource:{type:entity,id:resourceId ?? null},
      actor:actor ? {id:actor.id,email:actor.email} : null, details:details ?? {}, createdAt:new Date().toISOString() });
    await query(`INSERT INTO webhook_events(webhook_id,event_type,payload)
      SELECT id,$1,$2::jsonb FROM outbound_webhooks
      WHERE enabled AND ($1=ANY(events) OR '*'=ANY(events))`,[action,payload]);
  });
}
