BEGIN;
UPDATE company_roles SET permissions = permissions || '{"conversations.read_all":true,"contacts.read_sensitive":true,"notes.read":true,"notes.write":true}'::jsonb WHERE role IN ('ADMIN','SUPERVISOR');
UPDATE company_roles SET permissions = permissions || '{"conversations.read_all":false,"contacts.read_sensitive":false,"notes.read":false,"notes.write":true}'::jsonb WHERE role='AGENT';
UPDATE company_roles SET permissions = permissions || '{"conversations.read_all":true,"contacts.read_sensitive":false,"notes.read":true,"notes.write":false}'::jsonb WHERE role='AUDITOR';
COMMIT;
