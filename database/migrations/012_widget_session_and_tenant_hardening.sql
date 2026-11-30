ALTER TABLE conversations ADD COLUMN IF NOT EXISTS widget_token_expires_at timestamptz;
UPDATE conversations SET widget_token_expires_at=now()+interval '7 days'
WHERE widget_token_hash IS NOT NULL AND widget_token_expires_at IS NULL;
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_widget_token_pair;
ALTER TABLE conversations ADD CONSTRAINT conversations_widget_token_pair
  CHECK ((widget_token_hash IS NULL) = (widget_token_expires_at IS NULL));
CREATE INDEX IF NOT EXISTS conversations_tenant_widget_token_idx
  ON conversations(tenant_id,widget_token_hash) WHERE widget_token_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS channel_connections_meta_number_idx
  ON channel_connections ((config->>'phoneId'))
  WHERE channel='whatsapp' AND nullif(config->>'phoneId','') IS NOT NULL;

CREATE TABLE IF NOT EXISTS tenant_maintenance (
  tenant_id uuid NOT NULL DEFAULT active_tenant_id() REFERENCES tenants(id),
  job text NOT NULL CHECK (job IN ('automation','retention')),
  last_run_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,job)
);
ALTER TABLE tenant_maintenance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_scope ON tenant_maintenance;
CREATE POLICY tenant_scope ON tenant_maintenance
  USING (tenant_id=active_tenant_id()) WITH CHECK (tenant_id=active_tenant_id());
GRANT SELECT,INSERT,UPDATE ON tenant_maintenance TO vitazza_runtime;
