-- ==============================================================================
-- VITAZZA SMART ATENDIMENTO - POSTGRESQL SCHEMA INITIAL MIGRATION
-- MIGRATION: 001_initial_schema.sql
-- ==============================================================================

-- Enum Types
CREATE TYPE user_role AS ENUM ('ADMIN', 'SUPERVISOR', 'AGENT', 'AUDITOR');
CREATE TYPE conversation_status AS ENUM (
    'BOT_ACTIVE',
    'WAITING_FOR_HUMAN',
    'HUMAN_ACTIVE',
    'WAITING_FOR_CUSTOMER',
    'RESOLVED',
    'CLOSED'
);
CREATE TYPE conversation_priority AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
CREATE TYPE message_sender_type AS ENUM ('CUSTOMER', 'BOT', 'AGENT', 'SYSTEM');
CREATE TYPE channel_type AS ENUM ('WIDGET', 'WHATSAPP', 'EMAIL', 'API');
CREATE TYPE handoff_reason_type AS ENUM (
    'EXPLICIT_REQUEST',
    'LOW_CONFIDENCE',
    'COMPLAINT_OR_DAMAGE',
    'WHOLESALE_NEGOTIATION',
    'SENSITIVE_DATA',
    'UNRESOLVED_DISPUTE',
    'OUT_OF_SCOPE'
);
CREATE TYPE privacy_request_type AS ENUM ('ACCESS', 'RECTIFICATION', 'ANONYMIZATION', 'DELETION');
CREATE TYPE privacy_request_status AS ENUM ('PENDING', 'IN_REVIEW', 'COMPLETED', 'REJECTED');

-- 1. Users & Agents
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role user_role NOT NULL DEFAULT 'AGENT',
    department VARCHAR(100) DEFAULT 'Atendimento',
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_online BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Contacts (Customers)
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    document_cpf_cnpj VARCHAR(30),
    is_business BOOLEAN DEFAULT false,
    company_name VARCHAR(255),
    channel channel_type NOT NULL DEFAULT 'WIDGET',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Conversations
CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    channel channel_type NOT NULL DEFAULT 'WIDGET',
    status conversation_status NOT NULL DEFAULT 'BOT_ACTIVE',
    priority conversation_priority NOT NULL DEFAULT 'NORMAL',
    assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    department VARCHAR(100) DEFAULT 'Geral',
    subject VARCHAR(255),
    summary TEXT,
    detected_intent VARCHAR(100),
    confidence_score NUMERIC(4, 3) DEFAULT 1.000,
    handoff_reason handoff_reason_type,
    handoff_at TIMESTAMP WITH TIME ZONE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    closed_at TIMESTAMP WITH TIME ZONE,
    last_message_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Messages
CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_type message_sender_type NOT NULL,
    sender_id UUID,
    sender_name VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    sources_cited JSONB DEFAULT '[]'::jsonb,
    is_internal BOOLEAN NOT NULL DEFAULT false,
    tokens_used INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Internal Notes
CREATE TABLE internal_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Knowledge Documents & Chunks (RAG)
CREATE TABLE knowledge_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    source_url VARCHAR(500),
    content TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_verified BOOLEAN NOT NULL DEFAULT true,
    verification_notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    keywords TEXT[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. Products & Categories (Vitazza Glassware)
CREATE TABLE product_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID REFERENCES product_categories(id) ON DELETE SET NULL,
    sku VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    capacity VARCHAR(50),
    dimensions VARCHAR(100),
    material VARCHAR(100) DEFAULT 'Vidro Reciclado Sustentável 100% Ecológico',
    packaging_unit VARCHAR(100),
    official_source_url VARCHAR(500),
    validation_status VARCHAR(50) DEFAULT 'VERIFIED_OFFICIAL',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. Customer Feedback (CSAT)
CREATE TABLE customer_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    rating INTEGER CHECK (rating >= 1 AND rating <= 5),
    comment TEXT,
    channel channel_type NOT NULL DEFAULT 'WIDGET',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 9. Audit Logs
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_email VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id VARCHAR(255),
    details JSONB,
    ip_address VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 10. Privacy & LGPD Requests
CREATE TABLE privacy_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_name VARCHAR(255) NOT NULL,
    contact_email VARCHAR(255) NOT NULL,
    contact_document VARCHAR(50),
    request_type privacy_request_type NOT NULL,
    status privacy_request_status NOT NULL DEFAULT 'PENDING',
    justification TEXT,
    resolution_notes TEXT,
    resolved_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 11. AI Usage & Token Tracking
CREATE TABLE ai_usage_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    model_name VARCHAR(100) NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd NUMERIC(8, 6) DEFAULT 0.000000,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for high performance
CREATE INDEX idx_conversations_status ON conversations(status);
CREATE INDEX idx_conversations_channel ON conversations(channel);
CREATE INDEX idx_conversations_assigned ON conversations(assigned_user_id);
CREATE INDEX idx_messages_conversation ON messages(conversation_id);
CREATE INDEX idx_knowledge_chunks_keywords ON knowledge_chunks USING GIN(keywords);
CREATE INDEX idx_products_sku ON products(sku);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
