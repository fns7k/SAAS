CREATE TABLE IF NOT EXISTS company_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  legal_name text NOT NULL,
  display_name text NOT NULL,
  tax_id text,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  messages jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS business_hours (
  day smallint PRIMARY KEY CHECK (day BETWEEN 0 AND 6),
  enabled boolean NOT NULL DEFAULT true,
  opens_at time,
  closes_at time
);
CREATE TABLE IF NOT EXISTS company_roles (
  role text PRIMARY KEY CHECK (role IN ('ADMIN','SUPERVISOR','AGENT','AUDITOR')),
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, parent_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  color text NOT NULL DEFAULT '#0f766e', schedule jsonb NOT NULL DEFAULT '{}'::jsonb, settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS departments_name_parent ON departments (lower(name), coalesce(parent_id,'00000000-0000-0000-0000-000000000000'));
CREATE TABLE IF NOT EXISTS dispositions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS disposition_id uuid REFERENCES dispositions(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, holiday_date date NOT NULL UNIQUE, recurring boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS company_messages (
  message_key text PRIMARY KEY, content text NOT NULL, enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chatbot_name text NOT NULL, internal_name text NOT NULL, address jsonb NOT NULL DEFAULT '{}'::jsonb,
  latitude numeric(10,7), longitude numeric(10,7), department_id uuid REFERENCES departments(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS billing_account (
  id boolean PRIMARY KEY DEFAULT true CHECK (id), plan_name text NOT NULL DEFAULT 'Essencial', status text NOT NULL DEFAULT 'ACTIVE',
  legal_name text, tax_id text, billing_email text, credit_balance numeric(12,2) NOT NULL DEFAULT 0,
  credit_limit numeric(12,2) NOT NULL DEFAULT 0, currency char(3) NOT NULL DEFAULT 'BRL', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS billing_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject text NOT NULL, content text NOT NULL, channel text NOT NULL DEFAULT 'EMAIL',
  sent_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text NOT NULL UNIQUE, amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  due_date date NOT NULL, status text NOT NULL CHECK (status IN ('OPEN','PAID','OVERDUE','CANCELLED')), invoice_url text,
  paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO company_settings(id,legal_name,display_name) VALUES (true,'VTZZ Indústria e Comércio Ltda','Vitazza') ON CONFLICT DO NOTHING;
INSERT INTO billing_account(id) VALUES (true) ON CONFLICT DO NOTHING;
INSERT INTO business_hours(day,enabled,opens_at,closes_at) SELECT d,true,'08:00','18:00' FROM generate_series(1,5) d ON CONFLICT DO NOTHING;
INSERT INTO business_hours(day,enabled,opens_at,closes_at) VALUES (0,false,NULL,NULL),(6,false,NULL,NULL) ON CONFLICT DO NOTHING;
INSERT INTO company_roles(role,permissions) VALUES
 ('ADMIN','{"company.read":true,"company.write":true,"billing.read":true,"billing.write":true,"contacts.export":true,"contacts.delete":true,"integrations.write":true}'),
 ('SUPERVISOR','{"company.read":true,"company.write":true,"billing.read":true,"billing.write":false,"contacts.export":true,"contacts.delete":false,"integrations.write":false}'),
 ('AGENT','{"company.read":true,"company.write":false,"billing.read":false,"billing.write":false,"contacts.export":false,"contacts.delete":false,"integrations.write":false}'),
 ('AUDITOR','{"company.read":true,"company.write":false,"billing.read":true,"billing.write":false,"contacts.export":false,"contacts.delete":false,"integrations.write":false}')
 ON CONFLICT (role) DO NOTHING;
INSERT INTO company_messages(message_key,content) VALUES
 ('presentation','Olá! Você está falando com a Vitazza.'),('start','Como podemos ajudar?'),('waiting','Seu atendimento está na fila.'),('end','Atendimento encerrado.'),
 ('out_of_hours','Estamos fora do expediente. Sua mensagem será respondida no próximo horário.'),('interval','Aguarde um momento para continuar.'),('paused','O atendimento está pausado.'),('holiday','Hoje não temos expediente por causa de um feriado.')
 ON CONFLICT DO NOTHING;
