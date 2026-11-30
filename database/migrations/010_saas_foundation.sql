CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
  display_name text NOT NULL CHECK (length(btrim(display_name)) > 0),
  active boolean NOT NULL DEFAULT true,
  logo_url text,
  favicon_url text,
  primary_color text NOT NULL DEFAULT '#152e24' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text NOT NULL DEFAULT '#0f766e' CHECK (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark')),
  ai_fallback_message text NOT NULL DEFAULT 'Vou encaminhar seu atendimento para a nossa equipe.'
    CHECK (char_length(btrim(ai_fallback_message)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant_domains (
  host text PRIMARY KEY CHECK (length(host) <= 253 AND host ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  kind text NOT NULL CHECK (kind IN ('SUBDOMAIN','CUSTOM')),
  verified_at timestamptz,
  UNIQUE (tenant_id, kind)
);

CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  monthly_price_cents integer NOT NULL CHECK (monthly_price_cents >= 0),
  active boolean NOT NULL DEFAULT true,
  max_agents integer CHECK (max_agents >= 0),
  max_departments integer CHECK (max_departments >= 0),
  max_rag_documents integer CHECK (max_rag_documents >= 0),
  monthly_ai_credits integer NOT NULL CHECK (monthly_ai_credits >= 0),
  site_chat boolean NOT NULL DEFAULT false,
  gemini_ai boolean NOT NULL DEFAULT false,
  whatsapp_meta boolean NOT NULL DEFAULT false,
  order_management boolean NOT NULL DEFAULT false,
  advanced_reports boolean NOT NULL DEFAULT false,
  custom_domain boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  plan_id uuid NOT NULL REFERENCES plans(id),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','CANCELED')),
  ai_credit_override integer CHECK (ai_credit_override >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_subscriptions_plan_idx ON tenant_subscriptions(plan_id);

INSERT INTO tenants (id, slug, display_name, favicon_url)
VALUES ('00000000-0000-4000-8000-000000000001','vitazza','Vitazza','/favicon.ico?v=vtzz')
ON CONFLICT (id) DO NOTHING;

INSERT INTO plans (slug, name, monthly_price_cents, monthly_ai_credits, site_chat, gemini_ai,
  whatsapp_meta, order_management, advanced_reports, custom_domain)
VALUES ('vitazza-inicial','Vitazza inicial',0,5000,true,true,true,true,true,true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO tenant_subscriptions (tenant_id, plan_id)
SELECT '00000000-0000-4000-8000-000000000001', id FROM plans WHERE slug='vitazza-inicial'
ON CONFLICT (tenant_id) DO NOTHING;

-- Keep the existing single-tenant write paths compatible during the transition.
DO $$
DECLARE legacy_table text;
BEGIN
  FOREACH legacy_table IN ARRAY ARRAY[
    'users','contacts','conversations','messages','internal_notes','knowledge_documents','knowledge_chunks',
    'product_categories','products','customer_feedback','audit_logs','privacy_requests','ai_usage_records',
    'ai_config','staff_sessions','deliveries','channel_settings','retention_policy','company_settings',
    'business_hours','company_roles','departments','dispositions','holidays','company_messages','units',
    'billing_account','billing_communications','invoices','contact_wallets','contact_wallet_members',
    'contact_tags','contact_tag_links','quick_replies','dynamic_variables','whatsapp_templates',
    'conversation_tickets','ticket_events','operator_skills','whatsapp_campaigns','campaign_deliveries',
    'automation_rules','phone_calls','channel_connections','outbound_webhooks','webhook_events',
    'integration_api_keys','agent_gallery','organizations','user_organizations'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS tenant_id uuid NOT NULL DEFAULT %L REFERENCES tenants(id)',
      legacy_table, '00000000-0000-4000-8000-000000000001');
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id)', legacy_table || '_tenant_idx', legacy_table);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_id_id_idx ON users(tenant_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS departments_tenant_id_id_idx ON departments(tenant_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS conversations_tenant_id_id_idx ON conversations(tenant_id,id);

ALTER TABLE departments ADD COLUMN IF NOT EXISTS customer_visible boolean NOT NULL DEFAULT true;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS routing_rules jsonb NOT NULL DEFAULT '[]'
  CHECK (jsonb_typeof(routing_rules) = 'array');

CREATE TABLE IF NOT EXISTS saas_roles (
  code text PRIMARY KEY CHECK (code IN ('SUPER_ADMIN','TENANT_ADMIN','MANAGER','AGENT','AUDITOR'))
);
CREATE TABLE IF NOT EXISTS saas_permissions (
  code text PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS saas_role_permissions (
  role_code text NOT NULL REFERENCES saas_roles(code),
  permission_code text NOT NULL REFERENCES saas_permissions(code),
  PRIMARY KEY (role_code, permission_code)
);
CREATE TABLE IF NOT EXISTS platform_administrators (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  role_code text NOT NULL DEFAULT 'SUPER_ADMIN' REFERENCES saas_roles(code) CHECK (role_code='SUPER_ADMIN')
);
CREATE TABLE IF NOT EXISTS tenant_user_roles (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  user_id uuid NOT NULL,
  role_code text NOT NULL REFERENCES saas_roles(code) CHECK (role_code <> 'SUPER_ADMIN'),
  PRIMARY KEY (tenant_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS tenant_user_departments (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  user_id uuid NOT NULL,
  department_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,user_id,department_id),
  FOREIGN KEY (tenant_id,user_id) REFERENCES tenant_user_roles(tenant_id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id,department_id) REFERENCES departments(tenant_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tenant_user_departments_department_idx ON tenant_user_departments(tenant_id,department_id);

INSERT INTO saas_roles VALUES ('SUPER_ADMIN'),('TENANT_ADMIN'),('MANAGER'),('AGENT'),('AUDITOR')
ON CONFLICT DO NOTHING;
INSERT INTO saas_permissions VALUES ('platform.tenants.manage'),('platform.plans.manage'),('platform.ai_credits.grant'),
  ('tenant.branding.manage'),('tenant.staff.manage'),('tenant.departments.manage'),('tenant.integrations.manage'),
  ('tenant.catalog.manage'),('tenant.ai_credits.read'),('tenant.reports.read'),('tenant.audit.read'),
  ('department.conversations.work'),('department.orders.work')
ON CONFLICT DO NOTHING;
INSERT INTO saas_role_permissions(role_code,permission_code)
SELECT 'SUPER_ADMIN',code FROM saas_permissions WHERE code LIKE 'platform.%'
UNION ALL SELECT 'TENANT_ADMIN',code FROM saas_permissions WHERE code NOT LIKE 'platform.%'
UNION ALL SELECT 'MANAGER',code FROM saas_permissions WHERE code IN
  ('tenant.catalog.manage','tenant.reports.read','department.conversations.work','department.orders.work')
UNION ALL SELECT 'AGENT',code FROM saas_permissions WHERE code LIKE 'department.%'
UNION ALL SELECT 'AUDITOR',code FROM saas_permissions WHERE code IN ('tenant.reports.read','tenant.audit.read')
ON CONFLICT DO NOTHING;

INSERT INTO tenant_user_roles(tenant_id,user_id,role_code)
SELECT tenant_id,id,CASE role WHEN 'ADMIN' THEN 'TENANT_ADMIN' WHEN 'SUPERVISOR' THEN 'MANAGER' ELSE role::text END
FROM users ON CONFLICT DO NOTHING;
INSERT INTO tenant_user_departments(tenant_id,user_id,department_id)
SELECT u.tenant_id,u.id,d.id FROM users u JOIN departments d
  ON d.tenant_id=u.tenant_id AND lower(d.name)=lower(u.department)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS ai_credit_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  credits integer NOT NULL CHECK (credits > 0),
  reference text NOT NULL CHECK (length(btrim(reference)) > 0),
  granted_by uuid REFERENCES platform_administrators(user_id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,reference)
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  request_id uuid NOT NULL,
  conversation_id uuid,
  model_name text NOT NULL,
  period_start date NOT NULL CHECK (extract(day FROM period_start)=1),
  prompt_tokens integer NOT NULL CHECK (prompt_tokens >= 0),
  completion_tokens integer NOT NULL CHECK (completion_tokens >= 0),
  total_tokens integer NOT NULL CHECK (total_tokens >= prompt_tokens::bigint + completion_tokens),
  monthly_credits integer NOT NULL CHECK (monthly_credits >= 0),
  extra_credits integer NOT NULL CHECK (extra_credits >= 0),
  overage_credits integer NOT NULL CHECK (overage_credits >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,request_id),
  FOREIGN KEY (tenant_id,conversation_id) REFERENCES conversations(tenant_id,id) ON DELETE SET NULL (conversation_id),
  CHECK (monthly_credits::bigint + extra_credits + overage_credits = (total_tokens::bigint + 999) / 1000)
);
CREATE INDEX IF NOT EXISTS ai_usage_logs_period_idx ON ai_usage_logs(tenant_id,period_start);
CREATE INDEX IF NOT EXISTS ai_usage_logs_conversation_idx ON ai_usage_logs(tenant_id,conversation_id);

ALTER TYPE handoff_reason_type ADD VALUE IF NOT EXISTS 'AI_CREDITS_EXHAUSTED';
