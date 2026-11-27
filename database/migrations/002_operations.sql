ALTER TABLE conversations ALTER COLUMN confidence_score DROP DEFAULT;
ALTER TABLE conversations ADD COLUMN widget_token_hash text;
ALTER TABLE conversations ADD COLUMN resolved_by text CHECK (resolved_by IN ('AI', 'HUMAN'));
ALTER TABLE messages ADD COLUMN external_id text UNIQUE;
ALTER TABLE products ADD COLUMN availability text;
ALTER TABLE products ADD COLUMN sustainability text;
ALTER TABLE contacts ADD COLUMN consent_at timestamptz;
ALTER TABLE contacts ADD COLUMN consent_version text;
ALTER TABLE knowledge_chunks ADD CONSTRAINT knowledge_chunk_position UNIQUE (document_id, chunk_index);
CREATE INDEX knowledge_chunk_search ON knowledge_chunks USING gin (to_tsvector('portuguese', content));
CREATE INDEX conversations_activity ON conversations(last_message_at DESC);
CREATE INDEX contacts_email ON contacts(lower(email));
CREATE INDEX messages_thread ON messages(conversation_id, created_at);

CREATE TABLE ai_config (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    settings jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_sessions (
    token_hash text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE TABLE deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
    order_reference text NOT NULL,
    tracking_code text,
    status text NOT NULL CHECK (status IN ('PENDING','DISPATCHED','DELIVERED','ISSUE')),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE channel_settings (
    channel text PRIMARY KEY,
    enabled boolean NOT NULL,
    tested_at timestamptz,
    test_ok boolean
);

CREATE TABLE retention_policy (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    days integer NOT NULL CHECK (days BETWEEN 1 AND 3650)
);

ALTER TYPE handoff_reason_type ADD VALUE IF NOT EXISTS 'AI_UNAVAILABLE';
ALTER TABLE privacy_requests ADD COLUMN contact_phone varchar(50);
ALTER TABLE knowledge_documents ALTER COLUMN is_verified SET DEFAULT false;
ALTER TABLE products ALTER COLUMN validation_status SET DEFAULT 'PENDING_VALIDATION';
ALTER TABLE products ALTER COLUMN material DROP DEFAULT;
