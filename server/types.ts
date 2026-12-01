/**
 * Vitazza Smart Atendimento - Data Types & Contracts
 */

export type UserRole = 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'AUDITOR';

export type ConversationStatus =
  | 'BOT_ACTIVE'
  | 'WAITING_FOR_HUMAN'
  | 'HUMAN_ACTIVE'
  | 'WAITING_FOR_CUSTOMER'
  | 'RESOLVED'
  | 'CLOSED';

export type ConversationPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type MessageSenderType = 'CUSTOMER' | 'BOT' | 'AGENT' | 'SYSTEM';

export type ChannelType = 'WIDGET' | 'WHATSAPP' | 'EMAIL' | 'API';

export type HandoffReasonType =
  | 'EXPLICIT_REQUEST'
  | 'LOW_CONFIDENCE'
  | 'COMPLAINT_OR_DAMAGE'
  | 'WHOLESALE_NEGOTIATION'
  | 'SENSITIVE_DATA'
  | 'UNRESOLVED_DISPUTE'
  | 'OUT_OF_SCOPE'
  | 'AUTOMATION_RULE'
  | 'AI_UNAVAILABLE'
  | 'AI_CREDITS_EXHAUSTED';

export interface User {
  platformAdmin?: boolean;
  departmentScoped?: boolean;
  permissions?: Record<string, boolean>;
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  isActive: boolean;
  isOnline: boolean;
  createdAt: string;
}

export interface Contact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  documentCpfCnpj?: string;
  isBusiness?: boolean;
  companyName?: string;
  channel: ChannelType;
  createdAt: string;
}

export interface SourceCitation {
  documentId: string;
  title: string;
  category: string;
  sourceUrl?: string;
  confidenceScore: number;
}

export interface Message {
  id: string;
  conversationId: string;
  senderType: MessageSenderType;
  senderId?: string;
  senderName: string;
  content: string;
  sourcesCited?: SourceCitation[];
  isInternal?: boolean;
  tokensUsed?: number;
  createdAt: string;
}

export interface InternalNote {
  id: string;
  conversationId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface Conversation {
  isInternal?: boolean;
  id: string;
  contactId?: string;
  contactName: string;
  contactEmail?: string;
  contactPhone?: string;
  consentAt?: string;
  consentVersion?: string;
  channel: ChannelType;
  status: ConversationStatus;
  priority: ConversationPriority;
  assignedUserId?: string;
  assignedUserName?: string;
  department: string;
  dispositionId?: string;
  subject?: string;
  summary?: string;
  detectedIntent?: string;
  confidenceScore: number | null;
  handoffReason?: HandoffReasonType;
  handoffAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  category: string;
  sourceUrl?: string;
  content: string;
  isActive: boolean;
  isVerified: boolean;
  verificationNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  capacity?: string;
  dimensions?: string;
  material: string;
  packagingUnit?: string;
  availability?: string;
  sustainability?: string;
  officialSourceUrl?: string;
  imageUrl?: string | null;
  validationStatus: 'VERIFIED_OFFICIAL' | 'PENDING_VALIDATION' | 'CUSTOM';
  isActive: boolean;
  createdAt: string;
}

export interface CustomerFeedback {
  id: string;
  conversationId: string;
  rating: number; // NPS 0-10
  comment?: string;
  channel: ChannelType;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId?: string;
  userEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface PrivacyRequest {
  id: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  contactDocument?: string;
  requestType: 'ACCESS' | 'RECTIFICATION' | 'ANONYMIZATION' | 'DELETION';
  status: 'PENDING' | 'IN_REVIEW' | 'COMPLETED' | 'REJECTED';
  justification?: string;
  resolutionNotes?: string;
  resolvedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AIConfiguration {
  id: string;
  model: string;
  modelMode: 'PLAN' | 'CUSTOM';
  systemInstruction: string;
  toneOfVoice: string;
  confidenceThreshold: number;
  autoHandoffOnLowConfidence: boolean;
  enabled: boolean;
  businessHours: { timezone: string; days: number[]; start: string; end: string };
  toolsEnabled: {
    catalogSearch: boolean;
    knowledgeRAG: boolean;
    commercialLead: boolean;
    humanHandoff: boolean;
  };
  updatedAt: string;
}

export type WidgetCase = Pick<Conversation, 'id'|'contactName'|'status'|'channel'|'createdAt'|'lastMessageAt'>;

export interface Integration {
  channel: 'widget'|'whatsapp'|'webhook'|'crm'|'erp';
  name: string;
  enabled: boolean;
  available: boolean;
  configured: boolean;
  testedAt?: string;
  testOk?: boolean;
  embedSnippet?: string;
}

export interface Delivery {
  id: string;
  conversationId?: string;
  orderReference: string;
  trackingCode?: string;
  status: 'PENDING'|'DISPATCHED'|'DELIVERED'|'ISSUE';
  updatedAt: string;
}

export interface ReportMetrics {
  totalConversations: number;
  openConversations: number;
  botActive: number;
  waitingForHuman: number;
  humanActive: number;
  resolvedByAI: number;
  resolvedByHuman: number;
  transferredToHuman: number;
  resolutionRate: number;
  transferRate: number;
  averageCsat: number | null;
  totalFeedbackCount: number;
  avgFirstResponseTimeSeconds: number | null;
  avgResolutionTimeMinutes: number | null;
  averageConfidence: number | null;
  channels: Record<ChannelType, number>;
  intents: Record<string, number>;
  handoffReasons: Record<string, number>;
}

export interface CompanySettings {
  id: boolean;
  legalName: string;
  displayName: string;
  taxId?: string;
  timezone: string;
  address: Record<string, unknown>;
  settings: Record<string, unknown>;
  messages: Record<string, string>;
  hours: Array<{ day: number; enabled: boolean; opensAt?: string; closesAt?: string }>;
}

export interface Department {
  id: string; name: string; parentId?: string; color: string; schedule: Record<string, unknown>;
  settings: Record<string, unknown>; customerVisible?: boolean; routingRules?: string[]; memberCount?: number;
}
export interface Disposition { id: string; name: string; active: boolean; }
export interface Holiday { id: string; name: string; date: string; recurring: boolean; active: boolean; }
export interface Unit { id: string; chatbotName: string; internalName: string; address: Record<string, unknown>; latitude?: number; longitude?: number; departmentId?: string; active: boolean; }
export interface BillingAccount { id: boolean; planName: string; status: string; legalName?: string; taxId?: string; billingEmail?: string; creditBalance: number; creditLimit: number; currency: string; updatedAt: string; }
export interface Invoice { id: string; reference: string; amount: number; dueDate: string; status: 'OPEN'|'PAID'|'OVERDUE'|'CANCELLED'; invoiceUrl?: string; paidAt?: string; createdAt: string; }
export interface BillingSnapshot { account: BillingAccount; invoices: Invoice[]; communications: Array<Record<string, unknown>>; }
