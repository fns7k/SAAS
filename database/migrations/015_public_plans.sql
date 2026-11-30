INSERT INTO plans (slug,name,monthly_price_cents,max_agents,max_departments,max_rag_documents,monthly_ai_credits,site_chat,gemini_ai,whatsapp_meta,order_management,advanced_reports,custom_domain)
VALUES
 ('essencial','Essencial',9900,3,3,50,3000,true,true,false,false,false,false),
 ('profissional','Profissional',24900,10,10,250,10000,true,true,true,true,true,true),
 ('enterprise','Enterprise',0,NULL,NULL,NULL,50000,true,true,true,true,true,true)
ON CONFLICT (slug) DO UPDATE SET name=excluded.name,monthly_price_cents=excluded.monthly_price_cents,monthly_ai_credits=excluded.monthly_ai_credits;
