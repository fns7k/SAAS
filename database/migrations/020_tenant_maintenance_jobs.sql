ALTER TABLE tenant_maintenance
  DROP CONSTRAINT IF EXISTS tenant_maintenance_job_check,
  ADD CONSTRAINT tenant_maintenance_job_check
    CHECK (job IN ('automation','retention','campaigns','webhooks'));
