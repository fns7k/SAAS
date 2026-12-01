ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS setup_fee_cents integer CHECK (setup_fee_cents >= 0);

UPDATE plans SET name='Essencial',monthly_price_cents=9900,setup_fee_cents=14900,
  max_agents=3,max_departments=3,max_rag_documents=50,monthly_ai_credits=3000,
  site_chat=true,gemini_ai=true,whatsapp_meta=false,order_management=false,
  advanced_reports=false,custom_domain=false,internal_departments=false
WHERE slug='essencial';

UPDATE plans SET name='Profissional',monthly_price_cents=24900,setup_fee_cents=29900,
  max_agents=10,max_departments=10,max_rag_documents=250,monthly_ai_credits=10000,
  site_chat=true,gemini_ai=true,whatsapp_meta=true,order_management=true,
  advanced_reports=true,custom_domain=true,internal_departments=true
WHERE slug='profissional';

UPDATE plans SET name='Enterprise',monthly_price_cents=69900,setup_fee_cents=NULL,
  max_agents=NULL,max_departments=NULL,max_rag_documents=NULL,monthly_ai_credits=50000,
  site_chat=true,gemini_ai=true,whatsapp_meta=true,order_management=true,
  advanced_reports=true,custom_domain=true,internal_departments=true
WHERE slug='enterprise';
