import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './auth';
import { one, rows } from './db';

export const channels = ['widget', 'whatsapp', 'webhook', 'crm', 'erp'] as const;
export type IntegrationChannel = typeof channels[number];

const names: Record<IntegrationChannel, string> = {
  widget: 'Widget Web', whatsapp: 'WhatsApp Business', webhook: 'Webhook', crm: 'CRM', erp: 'ERP',
};

function whatsappUrl(path = '') {
  const { WHATSAPP_API_VERSION: version, WHATSAPP_PHONE_NUMBER_ID: id } = process.env;
  return version && /^v\d+\.\d+$/.test(version) && id && /^\d+$/.test(id)
    ? `https://graph.facebook.com/${version}/${id}${path}` : undefined;
}

function connection(channel: IntegrationChannel) {
  if (channel === 'widget') return { url: process.env.APP_URL, token: undefined };
  if (channel === 'whatsapp') return { url: whatsappUrl(), token: process.env.WHATSAPP_ACCESS_TOKEN };
  return { url: process.env[channel.toUpperCase() + '_HEALTH_URL'], token: process.env[channel.toUpperCase() + '_TOKEN'] };
}

export async function channelEnabled(channel: IntegrationChannel) {
  const entry = await one<{ enabled: boolean }>('SELECT enabled FROM channel_settings WHERE channel=$1', [channel]);
  return entry?.enabled ?? ['widget','whatsapp'].includes(channel);
}

type Settings = { channel: IntegrationChannel; enabled: boolean; testedAt: string | null; testOk: boolean | null };

export async function listIntegrations() {
  const settings = await rows<Settings>('SELECT channel, enabled, tested_at AS "testedAt", test_ok AS "testOk" FROM channel_settings');
  return channels.map(channel => {
    const state = settings.find(item => item.channel === channel);
    const { APP_URL } = process.env;
    const configured = channel === 'widget' ? Boolean(APP_URL) : channel === 'whatsapp' ?
      Boolean(whatsappUrl() && process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) :
      Boolean(connection(channel).url);
    return { channel, name: names[channel], enabled: state?.enabled ?? ['widget','whatsapp'].includes(channel),
      configured, testedAt: state?.testedAt, testOk: state?.testOk,
      embedSnippet: channel === 'widget' && APP_URL ? '<script src="' + new URL('/widget.js', APP_URL).href.replace(/"/g, '&quot;') + '" defer></script>' : undefined };
  });
}

export async function testConnection(channel: IntegrationChannel) {
  const { url, token } = connection(channel);
  if (!url || (channel === 'whatsapp' && !token)) throw new HttpError(409, 'Configure o canal nas variáveis de ambiente.');
  const endpoint = new URL(channel === 'widget' ? '/api/v1/health' : url, url);
  if (endpoint.protocol !== 'https:' && !(channel === 'widget' && endpoint.hostname === 'localhost'))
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

export function verifyMetaSignature(body: Buffer | undefined, header?: string) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !body || !header || !/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(header.slice(7), 'hex'));
}

export async function sendWhatsApp(phone: string | undefined, content: string) {
  const url = whatsappUrl('/messages');
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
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
  const endpoint = process.env.PHONE_PROVIDER_URL;
  const token = process.env.PHONE_PROVIDER_TOKEN;
  if (!endpoint) throw new HttpError(503, 'Provedor telefônico não configurado.');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:') throw new HttpError(409, 'O endpoint telefônico precisa usar HTTPS.');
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
  const version=process.env.WHATSAPP_API_VERSION, waba=process.env.WHATSAPP_BUSINESS_ACCOUNT_ID, token=process.env.WHATSAPP_ACCESS_TOKEN;
  if(!version||!/^v\d+\.\d+$/.test(version)||!waba||!/^\d+$/.test(waba)||!token)throw new HttpError(503,'Configure WABA ID e credenciais Meta.');
  const url=new URL(`https://graph.facebook.com/${version}/${waba}/message_templates`); url.searchParams.set('fields','name,language,category,status,components'); url.searchParams.set('limit','100');
  const response=await fetch(url,{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new HttpError(502,'Meta não retornou templates.');
  return (await response.json()) as {data:Array<{name:string;language:string;category:string;status:string;components:Array<{type:string;text?:string}>}>};
}

export async function sendWhatsAppTemplate(phone:string, name:string, language:string, contactName:string) {
  const url=whatsappUrl('/messages'), token=process.env.WHATSAPP_ACCESS_TOKEN;
  if(!phone||!url||!token||!await channelEnabled('whatsapp'))throw new HttpError(503,'Envio WhatsApp indisponível.');
  const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:phone,type:'template',template:{name,language:{code:language},components:[{type:'body',parameters:[{type:'text',text:contactName}]}]}}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok){await response.body?.cancel();throw new HttpError(502,'A Meta não confirmou o template WhatsApp.');}
  await response.body?.cancel();
}
