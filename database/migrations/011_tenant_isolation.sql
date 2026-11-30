DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='vitazza_runtime') THEN
    CREATE ROLE vitazza_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='vitazza_runtime' AND (rolsuper OR rolbypassrls OR rolcanlogin)) THEN
    RAISE EXCEPTION 'vitazza_runtime precisa ser um papel restrito e sem login';
  END IF;
  EXECUTE format('GRANT vitazza_runtime TO %I', current_user);
END $$;
GRANT USAGE ON SCHEMA public TO vitazza_runtime;

CREATE OR REPLACE FUNCTION active_tenant_id() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('vitazza.tenant_id', true), '')::uuid $$;

ALTER TABLE plans ADD COLUMN IF NOT EXISTS internal_departments boolean NOT NULL DEFAULT false;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS widget_privacy_url text;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS internal_case boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS department_scoped boolean NOT NULL DEFAULT false;
UPDATE users u SET department_scoped=true WHERE EXISTS (SELECT 1 FROM tenant_user_departments d WHERE d.user_id=u.id);
UPDATE plans SET internal_departments=true WHERE slug='vitazza-inicial';
UPDATE company_roles SET permissions=permissions||'{"integrations.read":true}'::jsonb WHERE role IN ('ADMIN','SUPERVISOR');

-- Singleton rows and business identifiers have a separate namespace per tenant.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('ai_config','ai_config_pkey','id','PRIMARY KEY'),
    ('company_settings','company_settings_pkey','id','PRIMARY KEY'),
    ('retention_policy','retention_policy_pkey','id','PRIMARY KEY'),
    ('billing_account','billing_account_pkey','id','PRIMARY KEY'),
    ('business_hours','business_hours_pkey','day','PRIMARY KEY'),
    ('company_roles','company_roles_pkey','role','PRIMARY KEY'),
    ('company_messages','company_messages_pkey','message_key','PRIMARY KEY'),
    ('channel_settings','channel_settings_pkey','channel','PRIMARY KEY'),
    ('channel_connections','channel_connections_pkey','channel','PRIMARY KEY'),
    ('users','users_email_key','email','UNIQUE'),
    ('products','products_sku_key','sku','UNIQUE'),
    ('product_categories','product_categories_name_key','name','UNIQUE'),
    ('messages','messages_external_id_key','external_id','UNIQUE'),
    ('dispositions','dispositions_name_key','name','UNIQUE'),
    ('holidays','holidays_holiday_date_key','holiday_date','UNIQUE'),
    ('invoices','invoices_reference_key','reference','UNIQUE'),
    ('agent_gallery','agent_gallery_name_key','name','UNIQUE'),
    ('contact_wallets','contact_wallets_name_key','name','UNIQUE'),
    ('contact_tags','contact_tags_name_key','name','UNIQUE'),
    ('quick_replies','quick_replies_title_key','title','UNIQUE'),
    ('dynamic_variables','dynamic_variables_name_key','name','UNIQUE'),
    ('whatsapp_templates','whatsapp_templates_name_key','name','UNIQUE')
  ) AS keys(table_name,key_name,column_name,key_type)
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I, ADD CONSTRAINT %I %s (tenant_id, %I)',
      item.table_name,item.key_name,item.key_name,item.key_type,item.column_name);
  END LOOP;
END $$;
DROP INDEX IF EXISTS departments_name_parent;
CREATE UNIQUE INDEX departments_name_parent ON departments
  (tenant_id, lower(name), coalesce(parent_id,'00000000-0000-0000-0000-000000000000'));
CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_lower_email_idx ON users(tenant_id,lower(email));

-- Preserve existing delete behavior and reject foreign IDs from another tenant.
DO $$
DECLARE fk record;
BEGIN
  FOR fk IN
    SELECT c.conname, child.relname AS child_table, parent.relname AS parent_table,
      a.attname AS child_column, b.attname AS parent_column
    FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid
      JOIN pg_class parent ON parent.oid=c.confrelid
      JOIN pg_attribute a ON a.attrelid=child.oid AND a.attnum=c.conkey[1]
      JOIN pg_attribute b ON b.attrelid=parent.oid AND b.attnum=c.confkey[1]
    WHERE c.contype='f' AND cardinality(c.conkey)=1
      AND child.relnamespace='public'::regnamespace AND parent.relnamespace='public'::regnamespace
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=child.oid AND attname='tenant_id' AND NOT attisdropped)
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=parent.oid AND attname='tenant_id' AND NOT attisdropped)
  LOOP
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON %I(tenant_id,%I)',
      fk.parent_table || '_tenant_' || fk.parent_column || '_idx', fk.parent_table, fk.parent_column);
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I, ADD CONSTRAINT %I FOREIGN KEY(tenant_id,%I)
      REFERENCES %I(tenant_id,%I) DEFERRABLE INITIALLY DEFERRED',
      fk.child_table, 'scope_' || fk.conname, 'scope_' || fk.conname,
      fk.child_column, fk.parent_table, fk.parent_column);
  END LOOP;
END $$;

DO $$
DECLARE tbl record;
BEGIN
  FOR tbl IN SELECT table_name FROM information_schema.columns
    WHERE table_schema='public' AND column_name='tenant_id'
      AND table_name NOT IN ('tenant_domains','tenant_subscriptions')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_scope ON %I',tbl.table_name);
    EXECUTE format('CREATE POLICY tenant_scope ON %I USING (tenant_id=active_tenant_id()) WITH CHECK (tenant_id=active_tenant_id())',tbl.table_name);
    IF tbl.table_name NOT IN ('ai_credit_grants','ai_usage_logs') THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN tenant_id SET DEFAULT active_tenant_id()',tbl.table_name);
    END IF;
    IF tbl.table_name IN ('ai_credit_grants') THEN
      EXECUTE format('GRANT SELECT ON %I TO vitazza_runtime',tbl.table_name);
    ELSIF tbl.table_name IN ('ai_usage_logs') THEN
      EXECUTE format('GRANT SELECT,INSERT ON %I TO vitazza_runtime',tbl.table_name);
    ELSE
      EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO vitazza_runtime',tbl.table_name);
    END IF;
  END LOOP;
END $$;
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_scope ON tenants;
CREATE POLICY tenant_scope ON tenants USING (id=active_tenant_id()) WITH CHECK (id=active_tenant_id());
GRANT SELECT,UPDATE(display_name,logo_url,favicon_url,primary_color,secondary_color,theme,ai_fallback_message,widget_privacy_url) ON tenants TO vitazza_runtime;
-- PostgreSQL requires UPDATE privilege on at least one column to take a row lock.
GRANT SELECT ON plans,saas_roles,saas_permissions,saas_role_permissions TO vitazza_runtime;
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['tenant_domains','tenant_subscriptions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_scope ON %I',tbl);
    EXECUTE format('CREATE POLICY tenant_scope ON %I USING (tenant_id=active_tenant_id())',tbl);
    EXECUTE format('GRANT SELECT ON %I TO vitazza_runtime',tbl);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION sync_tenant_user_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO tenant_user_roles(tenant_id,user_id,role_code) VALUES
    (NEW.tenant_id, NEW.id, CASE NEW.role WHEN 'ADMIN' THEN 'TENANT_ADMIN' WHEN 'SUPERVISOR' THEN 'MANAGER' ELSE NEW.role::text END)
    ON CONFLICT (tenant_id,user_id) DO UPDATE SET role_code=excluded.role_code;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_tenant_user_role ON users;
CREATE TRIGGER sync_tenant_user_role AFTER INSERT OR UPDATE OF role ON users FOR EACH ROW EXECUTE FUNCTION sync_tenant_user_role();
