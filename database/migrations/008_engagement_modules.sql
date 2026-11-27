CREATE TABLE IF NOT EXISTS contact_wallets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS contact_wallet_members (
 contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, wallet_id uuid NOT NULL REFERENCES contact_wallets(id) ON DELETE CASCADE,
 PRIMARY KEY(contact_id,wallet_id)
);
CREATE TABLE IF NOT EXISTS contact_tags (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, color text NOT NULL DEFAULT '#176548' CHECK(color ~ '^#[0-9a-fA-F]{6}$')
);
CREATE TABLE IF NOT EXISTS contact_tag_links (
 contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, tag_id uuid NOT NULL REFERENCES contact_tags(id) ON DELETE CASCADE,
 PRIMARY KEY(contact_id,tag_id)
);
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS blocked_at timestamptz;
CREATE TABLE IF NOT EXISTS quick_replies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL UNIQUE, content text NOT NULL, active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS dynamic_variables(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, value_template text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS whatsapp_templates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, language text NOT NULL DEFAULT 'pt_BR', category text NOT NULL DEFAULT 'UTILITY', provider_status text NOT NULL DEFAULT 'DRAFT', body text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS conversation_tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, title text NOT NULL, description text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')), priority text NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('LOW','NORMAL','HIGH','URGENT')), department text NOT NULL, assigned_user_id uuid REFERENCES users(id) ON DELETE SET NULL, disposition_id uuid REFERENCES dispositions(id) ON DELETE SET NULL, created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS ticket_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES conversation_tickets(id) ON DELETE CASCADE, actor_id uuid REFERENCES users(id), event_type text NOT NULL, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS operator_skills(user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, skill text NOT NULL, PRIMARY KEY(user_id,skill));
CREATE TABLE IF NOT EXISTS whatsapp_campaigns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, template_id uuid REFERENCES whatsapp_templates(id), segment jsonb NOT NULL DEFAULT '{}', scheduled_at timestamptz, status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','SCHEDULED','RUNNING','PAUSED','COMPLETED','FAILED')), created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE whatsapp_campaigns ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS campaign_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid NOT NULL REFERENCES whatsapp_campaigns(id) ON DELETE CASCADE, contact_id uuid NOT NULL REFERENCES contacts(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'PENDING', provider_message_id text, error text, sent_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(campaign_id,contact_id));
CREATE TABLE IF NOT EXISTS automation_rules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, trigger_type text NOT NULL, conditions jsonb NOT NULL DEFAULT '{}', actions jsonb NOT NULL DEFAULT '{}', enabled boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS phone_calls(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL, contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL, provider_call_id text, status text NOT NULL DEFAULT 'UNCONFIGURED', direction text NOT NULL DEFAULT 'OUTBOUND', started_at timestamptz, ended_at timestamptz, details jsonb NOT NULL DEFAULT '{}', created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS tickets_conversation_updated ON conversation_tickets(conversation_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS campaign_delivery_status ON campaign_deliveries(campaign_id,status);
