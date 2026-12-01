ALTER TABLE commercial_leads
  ADD COLUMN IF NOT EXISTS extra_package text
    CHECK (extra_package IS NULL OR extra_package IN ('credits-3000','credits-10000'));

CREATE TABLE IF NOT EXISTS ai_credit_package_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  requested_by uuid NOT NULL,
  package_code text NOT NULL CHECK (package_code IN ('credits-3000','credits-10000')),
  credits integer NOT NULL,
  price_cents integer NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED','ACTIVATED','REJECTED')),
  reviewed_by uuid REFERENCES platform_administrators(user_id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  FOREIGN KEY (tenant_id,requested_by) REFERENCES users(tenant_id,id),
  CHECK ((package_code='credits-3000' AND credits=3000 AND price_cents=4900)
    OR (package_code='credits-10000' AND credits=10000 AND price_cents=12900))
);

CREATE INDEX IF NOT EXISTS ai_credit_package_requests_tenant_date
  ON ai_credit_package_requests(tenant_id,requested_at DESC);

ALTER TABLE ai_credit_package_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_scope ON ai_credit_package_requests;
CREATE POLICY tenant_scope ON ai_credit_package_requests
  USING (tenant_id=active_tenant_id())
  WITH CHECK (tenant_id=active_tenant_id());
GRANT SELECT,INSERT ON ai_credit_package_requests TO vitazza_runtime;
