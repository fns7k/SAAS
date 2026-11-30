CREATE TABLE IF NOT EXISTS commercial_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  company text NOT NULL CHECK (char_length(btrim(company)) BETWEEN 2 AND 160),
  whatsapp text NOT NULL CHECK (char_length(btrim(whatsapp)) BETWEEN 8 AND 40),
  email text NOT NULL CHECK (position('@' in email) > 1),
  plan_slug text,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONTACTED','CONVERTED','ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commercial_leads_created_idx ON commercial_leads(created_at DESC);
