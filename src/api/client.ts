import type {
  AIConfiguration, AuditLog, Conversation, ConversationStatus, Delivery, Integration, InternalNote, KnowledgeDocument,
  Message, PrivacyRequest, Product, ReportMetrics, SourceCitation, User, WidgetCase,
} from '../types';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(endpoint: string, options?: { method?: string; body?: unknown; token?: string }): Promise<T> {
  const response = await fetch('/api/v1' + endpoint, {
    method: options?.method,
    headers: { ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.token ? { 'X-Widget-Token': options.token } : {}) },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(response.status, error.error || 'Erro ' + response.status);
  }
  return response.json();
}

const pathWithQuery = (path: string, params: Record<string, string | number | undefined>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, String(value));
  return path + '?' + query.toString();
};

const conversation = (id: string) => '/conversations/' + encodeURIComponent(id);
const widget = (id: string) => '/widget' + conversation(id);
const write = (body: unknown, method = 'POST') => ({ method, body });
export type SearchResult = { contextText: string; citations: SourceCitation[]; confidenceScore: number };
export type AIReply = { replyText: string; detectedIntent: string; confidenceScore: number; sourcesCited: SourceCitation[];
  tokensUsed?: number; shouldHandoff: boolean; handoffReason?: string };

export const api = {
  login: (email: string, password: string) => request<{ user: User }>('/auth/login', write({ email, password })),
  logout: () => request<{ success: boolean }>('/auth/logout', write({})),
  me: () => request<User>('/auth/me'),
  getUsers: () => request<User[]>('/auth/users'),
  createUser: (body: { name: string; email: string; password: string; role: User['role']; department: string }) =>
    request<User>('/auth/users', write(body)),
  getConversations: (params: { status?: string; channel?: string; search?: string } = {}) =>
    request<Conversation[]>(pathWithQuery('/conversations', params)),
  getConversation: (id: string) =>
    request<{ conversation: Conversation; messages: Message[]; internalNotes: InternalNote[] }>(conversation(id)),
  sendMessage: (id: string, content: string) => request<{ message: Message }>(conversation(id) + '/messages', write({ content })),
  addInternalNote: (id: string, content: string) => request<InternalNote>(conversation(id) + '/notes', write({ content })),
  takeControl: (id: string) => request<Conversation>(conversation(id) + '/take', write({})),
  returnToBot: (id: string) => request<Conversation>(conversation(id) + '/return-to-bot', write({})),
  updateStatus: (id: string, status: ConversationStatus) => request<Conversation>(conversation(id) + '/status', write({ status }, 'PATCH')),
  transfer: (id: string, department: string, assignedUserId?: string | null) =>
    request<Conversation>(conversation(id) + '/transfer', write({ department, assignedUserId })),
  getWidgetConfig: () => request<{ enabled: boolean; consentVersion: string; privacyUrl?: string; pollMs: number }>('/widget/config'),
  createWidget: (body: { contactName: string; contactEmail?: string; consent: boolean }) =>
    request<{ conversation: WidgetCase; token: string }>('/widget/conversations', write(body)),
  getWidgetCase: (id: string, token: string) => request<{ conversation: WidgetCase; messages: Message[] }>(widget(id), { token }),
  sendWidgetMessage: (id: string, token: string, content: string) =>
    request<{ message: Message; aiReply: Message | null; handoffTriggered: boolean }>(widget(id) + '/messages', { ...write({ content }), token }),
  sendWidgetFeedback: (id: string, token: string, rating: number, comment?: string) =>
    request<{ success: boolean }>(widget(id) + '/feedback', { ...write({ rating, comment }), token }),
  getKnowledge: (category?: string, verifiedOnly?: boolean) =>
    request<KnowledgeDocument[]>(pathWithQuery('/knowledge', { category, verifiedOnly: verifiedOnly ? 'true' : undefined })),
  createKnowledge: (data: Partial<KnowledgeDocument>) => request<KnowledgeDocument>('/knowledge', write(data)),
  updateKnowledge: (id: string, data: Partial<KnowledgeDocument>) => request<KnowledgeDocument>('/knowledge/' + id, write(data, 'PUT')),
  deleteKnowledge: (id: string) => request<{ success: boolean }>('/knowledge/' + id, { method: 'DELETE' }),
  searchKnowledge: (query: string) => request<SearchResult>('/knowledge/search', write({ query })),
  getProducts: (category?: string, search?: string) => request<Product[]>(pathWithQuery('/products', { category, search })),
  saveProduct: (data: Partial<Product>) => request<Product>(data.id ? '/products/' + data.id : '/products', write(data, data.id ? 'PUT' : 'POST')),
  deleteProduct: (id: string) => request<{ success: boolean }>('/products/' + id, { method: 'DELETE' }),
  getAIConfig: () => request<AIConfiguration>('/ai/config'),
  updateAIConfig: (data: AIConfiguration) => request<AIConfiguration>('/ai/config', write(data, 'PUT')),
  simulateAI: (message: string) => request<AIReply>('/ai/simulate', write({ message })),
  getReportsOverview: (from?: string, to?: string) => request<ReportMetrics>(pathWithQuery('/reports/overview', { from, to })),
  getPrivacyRequests: () => request<PrivacyRequest[]>('/privacy/requests'),
  createPrivacyRequest: (data: Partial<PrivacyRequest>) => request<PrivacyRequest>('/privacy/requests', write(data)),
  updatePrivacyRequest: (id: string, data: { status: string; resolutionNotes?: string; confirm?: boolean; changes?: { contactName?: string; contactEmail?: string } }) =>
    request<PrivacyRequest>('/privacy/requests/' + id, write(data, 'PATCH')),
  exportPrivacy: (id: string) => request<Record<string, unknown>>('/privacy/requests/' + id + '/export', write({ confirm: true })),
  getRetention: () => request<{ days: number }>('/privacy/retention'),
  setRetention: (days: number) => request<{ days: number }>('/privacy/retention', write({ days }, 'PUT')),
  applyRetention: () => request<{ conversations: number; contacts: number }>('/privacy/retention/apply', write({ confirm: true })),
  getAuditLogs: (search = '', offset = 0) => request<AuditLog[]>(pathWithQuery('/audit-logs', { search, offset, limit: 50 })),
  getIntegrations: () => request<Integration[]>('/integrations'),
  updateIntegration: (channel: string, enabled: boolean) => request<Integration[]>('/integrations/' + channel, write({ enabled }, 'PUT')),
  testIntegration: (channel: string) => request<Integration[]>('/integrations/' + channel + '/test', write({})),
  getDeliveries: () => request<Delivery[]>('/deliveries'),
  saveDelivery: (data: Omit<Delivery,'updatedAt'|'id'>, id?: string) =>
    request<Delivery>(id ? '/deliveries/' + id : '/deliveries', write(data, id ? 'PUT' : 'POST')),
  getHealth: () => request<{ status: string; aiModel: string; aiStatus: 'CONFIGURED'|'DISABLED'|'MISSING_KEY' }>('/health'),
  getCompany: () => request<import('../types').CompanySettings>('/company'),
  updateCompany: (data: Partial<import('../types').CompanySettings>) => request<import('../types').CompanySettings>('/company', write(data, 'PUT')),
  getDepartments: () => request<import('../types').Department[]>('/company/departments'),
  saveDepartment: (data: Partial<import('../types').Department>) => request<import('../types').Department>(data.id ? '/company/departments/' + data.id : '/company/departments', write(data, data.id ? 'PUT' : 'POST')),
  deleteDepartment: (id: string) => request<{success:boolean}>('/company/departments/' + id, {method:'DELETE'}),
  getDispositions: () => request<import('../types').Disposition[]>('/company/dispositions'),
  saveDisposition: (data: Partial<import('../types').Disposition>) => request<import('../types').Disposition>(data.id ? '/company/dispositions/' + data.id : '/company/dispositions', write(data, data.id ? 'PUT' : 'POST')),
  deleteDisposition: (id: string) => request<{success:boolean}>('/company/dispositions/' + id, {method:'DELETE'}),
  getHolidays: () => request<import('../types').Holiday[]>('/company/holidays'),
  saveHoliday: (data: Partial<import('../types').Holiday>) => request<import('../types').Holiday>(data.id ? '/company/holidays/' + data.id : '/company/holidays', write(data, data.id ? 'PUT' : 'POST')),
  deleteHoliday: (id: string) => request<{success:boolean}>('/company/holidays/' + id, {method:'DELETE'}),
  getUnits: () => request<import('../types').Unit[]>('/company/units'),
  saveUnit: (data: Partial<import('../types').Unit>) => request<import('../types').Unit>(data.id ? '/company/units/' + data.id : '/company/units', write(data, data.id ? 'PUT' : 'POST')),
  deleteUnit: (id: string) => request<{success:boolean}>('/company/units/' + id, {method:'DELETE'}),
  getBilling: () => request<import('../types').BillingSnapshot>('/billing'),
  updateBilling: (data: Record<string, unknown>) => request<import('../types').BillingAccount>('/billing/account', write(data, 'PUT')),
  saveInvoice: (data: Record<string, unknown>, id?: string) => request<import('../types').Invoice>(id ? '/billing/invoices/' + id : '/billing/invoices', write(data, id ? 'PUT' : 'POST')),
  saveBillingCommunication: (data: {subject:string;content:string;channel:'EMAIL'|'WHATSAPP'|'SYSTEM';sentAt?:string}) => request<Record<string,unknown>>('/billing/communications', write(data)),
};
