import type {
  AIConfiguration, AuditLog, Conversation, ConversationStatus, Delivery, Integration, InternalNote, KnowledgeDocument,
  Message, PrivacyRequest, Product, ReportMetrics, SourceCitation, User, WidgetCase,
} from '../types';
import type { AICreditPackageCode } from '../../shared/aiCreditPackages';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(endpoint: string, options?: {
  method?: string; body?: unknown; token?: string; asyncWidgetReply?: boolean;
}): Promise<T> {
  const widgetTenant = location.pathname === '/widget' && endpoint.startsWith('/widget/')
    ? new URLSearchParams(location.search).get('tenant') : null;
  const url = '/api/v1' + endpoint;
  const tenantQuery = widgetTenant ? (url.includes('?') ? '&' : '?') + 'tenant=' + encodeURIComponent(widgetTenant) : '';
  const response = await fetch(url + tenantQuery, {
    cache: endpoint === '/auth/me' ? 'no-store' : undefined,
    method: options?.method,
    headers: { ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.token ? { 'X-Widget-Token': options.token } : {}),
      ...(options?.asyncWidgetReply ? { 'X-Widget-Async-Reply': 'true' } : {}) },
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
  const search = query.toString();
  return search ? path + '?' + search : path;
};

const conversation = (id: string) => '/conversations/' + encodeURIComponent(id);
const widget = (id: string) => '/widget' + conversation(id);
const write = (body: unknown, method = 'POST') => ({ method, body });
export type SearchResult = { contextText: string; citations: SourceCitation[]; confidenceScore: number };
export type AIReply = { replyText: string; detectedIntent: string; confidenceScore: number; sourcesCited: SourceCitation[];
  creditsUsed?: number; shouldHandoff: boolean; handoffReason?: string; requiresSources?: boolean };
export type AICreditBalance = {
  monthlyAllowance: number; monthlyUsed: number; extraRemaining: number; available: number;
  periodStart:string; fallbackMessage: string; enabled: boolean; exhausted: boolean; estimatedConversations: number | null;
};
export type AICreditPackageRequest = {
  id:string; packageCode:AICreditPackageCode; credits:number; priceCents:number;
  status:'REQUESTED'|'ACTIVATED'|'REJECTED'; requestedAt:string; processedAt:string|null;
  tenantId?:string; tenantSlug?:string; requestedByName?:string;
};
export type AICreditHistory = {
  grants:Array<{id:string;reference:string;credits:number;grantedAt:string}>;
  requests:AICreditPackageRequest[];
};
export type Branding = {
  id: string; slug: string; name: string; logoUrl: string | null; faviconUrl: string | null;
  primaryColor: string; secondaryColor: string; privacyUrl: string | null; theme: 'light'|'dark';
  widgetPosition: 'left'|'right'; widgetLauncherLabel: string | null;
};
export type PlanFeatures = {
  siteChat: boolean; openaiAI: boolean; whatsappMeta: boolean; orderManagement: boolean;
  advancedReports: boolean; customDomain: boolean; internalDepartments: boolean;
};
export type CompanyDomain = {host:string;kind:'SUBDOMAIN'|'CUSTOM';verified:boolean};
export type PlanAccess = PlanFeatures & { name: string; slug: string; maxAgents: number|null; maxDepartments: number|null; maxRagDocuments: number|null };
export type PlanRecord = PlanAccess & { id: string; monthlyPriceCents: number; setupFeeCents:number|null; monthlyAICredits: number; active: boolean };
export type PublicPlan = Omit<PlanRecord,'active'>;
export type TenantRecord = {
  id: string; name: string; slug: string; active: boolean; planId: string|null; subscriptionStatus: 'ACTIVE'|'SUSPENDED'|'CANCELED';
  aiCreditOverride: number|null; subdomain: string|null; customDomain: string|null; customDomainVerified: boolean;
};
export type TenantUpdate = Omit<TenantRecord,'id'|'customDomainVerified'|'planId'|'subdomain'> & {
  planId: string; subdomain?: string | null; admin?: { name:string; email:string; password:string };
};
export type CommercialLead = {
  id:string; name:string; company:string; whatsapp:string; email:string; planSlug:string|null;
  extraPackage:string|null; message:string; status:'NEW'|'CONTACTED'|'CONVERTED'|'ARCHIVED'; createdAt:string;
};

export const api = {
  getTenantAccess: (slug: string) => request<{ host: string | null; localLogin: boolean; platformLoginUrl: string | null }>(
    '/public/tenants/' + encodeURIComponent(slug) + '/access'),
  login: (email: string, password: string) => request<{ user: User }>('/auth/login', write({ email, password })),
  logout: () => request<{ success: boolean }>('/auth/logout', write({})),
  me: () => request<User>('/auth/me'),
  getUsers: () => request<User[]>('/auth/users'),
  createUser: (body: { name: string; email: string; password: string; role: User['role']; department?: string; departmentIds?:string[] }) =>
    request<User>('/auth/users', write(body)),
  listStaff: () => request<Array<User & {departmentIds:string[]}>>('/auth/staff'),
  updateStaff: (id:string, body:{ name:string; email:string; password?:string; role:User['role']; department?:string; departmentIds:string[]; active:boolean }) =>
    request<User>('/auth/users/'+id,write(body,'PUT')),
  getCompanyPermissions: () => request<Array<{role:string; permissions:Record<string,boolean>}>>('/company/permissions'),
  saveCompanyPermissions: (role:string, permissions:Record<string,boolean>) =>
    request<{role:string;permissions:Record<string,boolean>}>('/company/permissions/'+role,write(permissions,'PUT')),
  getQueueCount: () => request<{count:number}>('/conversations/queue-count'),
  deleteConversation: (id: string) => request<{success:boolean}>(conversation(id), { method: 'DELETE' }),
  getConversations: (params: { status?: string; channel?: string; search?: string; department?:string } = {}) =>
    request<Conversation[]>(pathWithQuery('/conversations', params)),
  getConversation: (id: string, afterId?: string) =>
    request<{ conversation: Conversation; messages: Message[]; internalNotes: InternalNote[] }>(
      pathWithQuery(conversation(id), { after: afterId })),
  openInternalCase: (body:{departmentId:string;subject:string;content:string}) =>
    request<Conversation>('/conversations/internal',write(body)),
  sendMessage: (id: string, content: string) => request<{ message: Message }>(conversation(id) + '/messages', write({ content })),
  addInternalNote: (id: string, content: string) => request<InternalNote>(conversation(id) + '/notes', write({ content })),
  takeControl: (id: string) => request<Conversation>(conversation(id) + '/take', write({})),
  returnToBot: (id: string) => request<Conversation>(conversation(id) + '/return-to-bot', write({})),
  updateStatus: (id: string, status: ConversationStatus, dispositionId?:string) =>
    request<Conversation>(conversation(id) + '/status', write({ status, dispositionId }, 'PATCH')),
  getTransferQueues: () => request<Array<{name:string; assigneeIds:string[]}>>('/conversations/transfer-queues'),
  transfer: (id: string, department: string, assignedUserId?: string | null) =>
    request<Conversation>(conversation(id) + '/transfer', write({ department, assignedUserId })),
  getWidgetConfig: () => request<{ branding:Branding; enabled: boolean; consentVersion: string; privacyUrl?: string;
    welcome:{presentation?:string;start?:string}; departments:Array<{id:string;name:string}>; pollMs: number }>('/widget/config'),
  restoreWidget: () => request<{ conversation: WidgetCase; messages: Message[] }|null>('/widget/session'),
  resetWidget: (token?:string) => request<{success:boolean}>('/widget/session',{ method:'DELETE',token }),
  getBranding: () => request<Branding>('/branding'),
  saveBranding: (body: Omit<Branding,'id'|'slug'>) => request<Branding>('/branding',write(body,'PUT')),
  getCompanyDomains: () => request<CompanyDomain[]>('/company/domains'),
  saveCompanyDomain: (host:string|null) => request<CompanyDomain[]>('/company/domains/custom',write({host},'PUT')),
  verifyCompanyDomain: () => request<{verified:boolean}>('/company/domains/custom/verify',write({})),
  getPlan: () => request<PlanAccess|null>('/plan'),
  listPublicPlans: () => request<PublicPlan[]>('/public/plans'),
  listTenants: () => request<TenantRecord[]>('/master/tenants'),
  listCommercialLeads: () => request<CommercialLead[]>('/master/commercial-leads'),
  updateCommercialLead: (id:string,status:CommercialLead['status']) =>
    request<CommercialLead>('/master/commercial-leads/'+id,write({status},'PATCH')),
  saveTenant: (body:TenantUpdate,id?:string) => request<TenantRecord>(id ? '/master/tenants/'+id : '/master/tenants',write(body,id?'PUT':'POST')),
  verifyDomain: (id:string) => request<{verified:boolean}>('/master/tenants/'+id+'/verify-domain',write({})),
  listPlans: () => request<PlanRecord[]>('/master/plans'),
  savePlan: (body:Omit<PlanRecord,'id'>,id?:string) => request<PlanRecord>(id ? '/master/plans/'+id : '/master/plans',write(body,id?'PUT':'POST')),
  grantCredits: (id:string, credits:number, reference:string) => request<AICreditBalance>('/master/tenants/'+id+'/ai-credit-grants',write({credits,reference})),
  saveMeta: (body:{version:string;phoneId:string;businessId?:string;accessToken:string;appSecret:string;verifyToken:string}) =>
    request<Integration[]>('/integrations/whatsapp/credentials',write(body,'PUT')),
  createWidget: (body: { contactName: string; contactEmail?: string; departmentId?:string; consent: boolean; remember?:boolean }) =>
    request<{ conversation: WidgetCase; token: string }>('/widget/conversations', write(body)),
  getWidgetCase: (id: string, token?: string, afterId?: string) =>
    request<{ conversation: WidgetCase; messages: Message[] }>(pathWithQuery(widget(id), { after: afterId }), { token }),
  sendWidgetMessage: (id: string, token: string|undefined, content: string) =>
    request<{ message: Message; aiReply: Message | null; handoffTriggered: boolean; pendingResponse?: boolean }>(
      widget(id) + '/messages', { ...write({ content }), token, asyncWidgetReply: true }),
  processWidgetReply: (id: string, token: string|undefined, messageId: string) =>
    request<{ message: Message; aiReply: Message | null; handoffTriggered: boolean }>(
      widget(id) + '/respond', { ...write({ messageId }), token }),
  sendWidgetFeedback: (id: string, token: string|undefined, rating: number, comment?: string) =>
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
  previewProductImport: (records: Record<string, string>[]) =>
    request<Array<{ status: 'CREATE'|'UPDATE'|'SKIP'|'ERROR'; message?: string }>>('/products/import/preview', write(records)),
  importProducts: (records: Record<string, string>[]) =>
    request<{ created: number; updated: number; skipped: number }>('/products/import', write(records)),
  previewContactImport: (records: Record<string, string>[]) =>
    request<Array<{ status: 'CREATE'|'UPDATE'|'SKIP'|'ERROR'; message?: string }>>('/workspace/contacts/import/preview', write(records)),
  importContacts: (records: Record<string, string>[]) =>
    request<{ created: number; updated: number; skipped: number }>('/workspace/contacts/import', write(records)),
  getAIConfig: () => request<AIConfiguration>('/ai/config'),
  updateAIConfig: (data: AIConfiguration) => request<AIConfiguration>('/ai/config', write(data, 'PUT')),
  simulateAI: (message: string) => request<AIReply>('/ai/simulate', write({ message })),
  getAICredits: () => request<AICreditBalance>('/ai/credits'),
  getAICreditHistory: () => request<AICreditHistory>('/ai/credits/history'),
  requestAICreditPackage: (packageCode:AICreditPackageRequest['packageCode']) =>
    request<AICreditPackageRequest>('/ai/credits/package-requests',write({packageCode})),
  listAICreditPackageRequests: () => request<AICreditPackageRequest[]>('/master/ai-credit-package-requests'),
  processAICreditPackageRequest: (id:string,action:'ACTIVATE'|'REJECT') =>
    request<AICreditPackageRequest>('/master/ai-credit-package-requests/'+id,write({action},'PATCH')),
  saveAICreditFallback: (message: string) => request<AICreditBalance>('/ai/credits/fallback', write({ message }, 'PUT')),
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
