import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './auth.js';
import { one, rows } from './db.js';
import { getBranding, getPlan, legacyEnv } from './tenancy.js';

export const channels = ['widget', 'whatsapp', 'webhook', 'crm', 'erp'] as const;
export type IntegrationChannel = typeof channels[number];

const names: Record<IntegrationChannel, string> = {
  widget: 'Widget Web', whatsapp: 'WhatsApp Business', webhook: 'Webhook', crm: 'CRM', erp: 'ERP',
};

export interface MetaSettings {
  version?: string; phoneId?: string; businessId?: string; accessToken?: string; appSecret?: string; verifyToken?: string;
}

export async function metaSettings(): Promise<MetaSettings> {
  const row = await one<{config: MetaSettings}>("SELECT config FROM channel_connections WHERE channel='whatsapp'");
  if (row?.config?.phoneId) return row.config;
  return {
    version: legacyEnv('WHATSAPP_API_VERSION'), phoneId: legacyEnv('WHATSAPP_PHONE_NUMBER_ID'),
    businessId: legacyEnv('WHATSAPP_BUSINESS_ACCOUNT_ID'), accessToken: legacyEnv('WHATSAPP_ACCESS_TOKEN'),
    appSecret: legacyEnv('WHATSAPP_APP_SECRET'), verifyToken: legacyEnv('WHATSAPP_WEBHOOK_VERIFY_TOKEN'),
  };
}

function whatsappUrl({ version, phoneId: id }: MetaSettings, path = '') {
  return version && /^v\d+\.\d+$/.test(version) && id && /^\d+$/.test(id)
    ? `https://graph.facebook.com/${version}/${id}${path}` : undefined;
}

async function connection(channel: IntegrationChannel, origin?: string) {
  if (channel === 'widget') return { url: origin || process.env.APP_URL, token: undefined };
  if (channel === 'whatsapp') {
    const meta = await metaSettings();
    return { url: whatsappUrl(meta), token: meta.accessToken };
  }
  return { url: legacyEnv(channel.toUpperCase() + '_HEALTH_URL'), token: legacyEnv(channel.toUpperCase() + '_TOKEN') };
}

export async function channelEnabled(channel: IntegrationChannel) {
  if (channel === 'whatsapp' && !(await getPlan())?.whatsappMeta) return false;
  if (channel === 'widget' && !(await getPlan())?.siteChat) return false;
  const entry = await one<{ enabled: boolean }>('SELECT enabled FROM channel_settings WHERE channel=$1', [channel]);
  return entry?.enabled ?? ['widget','whatsapp'].includes(channel);
}

type Settings = { channel: IntegrationChannel; enabled: boolean; testedAt: string | null; testOk: boolean | null };

export async function listIntegrations(origin?: string) {
  const settings = await rows<Settings>('SELECT channel, enabled, tested_at AS "testedAt", test_ok AS "testOk" FROM channel_settings');
  const [plan, brand, meta] = await Promise.all([getPlan(), getBranding(), metaSettings()]);
  const appUrl = origin || process.env.APP_URL;
  return Promise.all(channels.map(async channel => {
    const state = settings.find(item => item.channel === channel);
    const available = channel === 'widget' ? Boolean(plan?.siteChat) : channel === 'whatsapp' ? Boolean(plan?.whatsappMeta) : true;
    const configured = channel === 'widget' ? Boolean(appUrl) : channel === 'whatsapp' ?
      Boolean(whatsappUrl(meta) && meta.accessToken && meta.appSecret && meta.verifyToken) :
      Boolean((await connection(channel)).url);
    return { channel, name: names[channel], available, enabled: available && (state?.enabled ?? ['widget','whatsapp'].includes(channel)),
      configured, testedAt: state?.testedAt, testOk: state?.testOk,
      embedSnippet: channel === 'widget' && available && appUrl ? '<script src="' + new URL('/widget.js', appUrl).href +
        '" data-tenant="' + brand.slug + '" defer></script>' : undefined };
  }));
}

export async function testConnection(channel: IntegrationChannel, origin?: string) {
  const { url, token } = await connection(channel,origin);
  if (!url || (channel === 'whatsapp' && !token)) throw new HttpError(409, 'Configure o canal nas variáveis de ambiente.');
  const endpoint = new URL(channel === 'widget' ? '/api/v1/health' : url, url);
  if (endpoint.protocol !== 'https:' && !(channel === 'widget' && (
    ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname) || endpoint.hostname.endsWith('.localhost'))))
    throw new HttpError(409, 'Configure uma URL HTTPS.');
  try {
    const response = await fetch(endpoint, { headers: token ? { Authorization: 'Bearer ' + token } : {},
      redirect: 'error', signal: AbortSignal.timeout(6000) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export function sameSecret(expected: string | undefined, received: unknown) {
  if (!expected || typeof received !== 'string') return false;
  const hash = (value: string) => createHmac('sha256', 'circle-compare').update(value).digest();
  return timingSafeEqual(hash(expected), hash(received));
}

export function verifyMetaSignature(secret: string | undefined, body: Buffer | undefined, header?: string) {
  if (!secret || !body || !header || !/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(header.slice(7), 'hex'));
}

export async function sendWhatsApp(phone: string | undefined, content: string) {
  const meta = await metaSettings();
  const url = whatsappUrl(meta,'/messages');
  const token = meta.accessToken;
  if (!phone || !url || !token || !await channelEnabled('whatsapp')) throw new HttpError(503, 'Envio WhatsApp indisponível.');
  try {
    const response = await fetch(url, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: content } }),
      signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error();
  } catch {
    throw new HttpError(502, 'A Meta não confirmou o envio da mensagem.');
  }
}

export async function requestPhoneCall(phone: string, direction: 'INBOUND' | 'OUTBOUND') {
  const endpoint = legacyEnv('PHONE_PROVIDER_URL');
  const token = legacyEnv('PHONE_PROVIDER_TOKEN');
  if (!endpoint) throw new HttpError(503, 'Provedor telefônico não configurado.');
  const url = URL.parse(endpoint);
  if (!url || url.protocol !== 'https:') throw new HttpError(409, 'O endpoint telefônico precisa usar HTTPS.');
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ to: phone, direction }), redirect: 'error', signal: AbortSignal.timeout(10000) });
    const result = await response.json() as { id?: string; status?: string };
    if (!response.ok || !result.id) throw new Error();
    return result;
  } catch {
    throw new HttpError(502, 'O provedor telefônico não confirmou a chamada.');
  }
}

export async function listMetaTemplates() {
  const {version,businessId:waba,accessToken:token}=await metaSettings();
  if(!version||!/^v\d+\.\d+$/.test(version)||!waba||!/^\d+$/.test(waba)||!token)throw new HttpError(503,'Configure WABA ID e credenciais Meta.');
  const url=new URL(`https://graph.facebook.com/${version}/${waba}/message_templates`); url.searchParams.set('fields','name,language,category,status,components'); url.searchParams.set('limit','100');
  try {
    const response=await fetch(url,{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok){await response.body?.cancel();throw new Error();}
    const result=(await response.json()) as {data?:Array<{name:string;language:string;category:string;status:string;components?:Array<{type:string;text?:string}>}>};
    if(!Array.isArray(result?.data))throw new Error();
    return {data:result.data.map(item=>({...item,components:Array.isArray(item.components)?item.components:[]}))};
  } catch {
    throw new HttpError(502,'Meta não retornou templates.');
  }
}

export async function whatsappConfigured() {
  const meta=await metaSettings();
  return Boolean(whatsappUrl(meta,'/messages')&&meta.accessToken);
}

export async function sendWhatsAppTemplate(phone:string, name:string, language:string, parameters:string[]) {
  const meta=await metaSettings(), url=whatsappUrl(meta,'/messages'), token=meta.accessToken;
  if(!phone||!url||!token||!await channelEnabled('whatsapp'))throw new HttpError(503,'Envio WhatsApp indisponível.');
  const components = parameters.length ? [{type:'body',parameters:parameters.map(text=>({type:'text',text}))}] : [];
  let ok=false;
  try {
    const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:phone,type:'template',template:{name,language:{code:language},...(components.length ? {components} : {})}}),redirect:'error',signal:AbortSignal.timeout(10000)});
    await response.body?.cancel();
    ok=response.ok;
  } catch { ok=false; }
  if(!ok)throw new HttpError(502,'A Meta não confirmou o template WhatsApp.');
}
