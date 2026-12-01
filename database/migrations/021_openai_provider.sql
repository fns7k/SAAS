DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='plans' AND column_name='openai_ai'
  ) THEN
    ALTER TABLE plans ADD COLUMN openai_ai boolean NOT NULL DEFAULT false;
    -- Keep the previous production deployment readable during the rollout.
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='plans' AND column_name='gemini_ai'
    ) THEN
      UPDATE plans SET openai_ai=gemini_ai;
    END IF;
  END IF;
END $$;

UPDATE ai_config a
SET settings = (a.settings - 'temperature') || jsonb_build_object(
  'modelMode', CASE WHEN a.settings->>'modelMode'='CUSTOM' AND a.settings->>'model' IN ('gpt-5-nano','gpt-5-mini')
    THEN 'CUSTOM' ELSE 'PLAN' END,
  'model', CASE
    WHEN a.settings->>'modelMode'='CUSTOM' AND a.settings->>'model' IN ('gpt-5-nano','gpt-5-mini') THEN a.settings->>'model'
    WHEN p.slug IN ('profissional','professional','pro','enterprise') THEN 'gpt-5-mini'
    ELSE 'gpt-5-nano'
  END
)
FROM tenants t
LEFT JOIN tenant_subscriptions s ON s.tenant_id=t.id
LEFT JOIN plans p ON p.id=s.plan_id
WHERE a.tenant_id=t.id;
