import { createHmac } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { HttpError } from './auth.js';
import { one, query, rows, transaction } from './db.js';

export const webhookEventTypes = [
  'CONVERSATION_CREATED',
  'CONVERSATION_HANDOFF_TRIGGERED',
  'CONVERSATION_STATUS_CHANGED',
  'CONVERSATION_TAKEN_BY_AGENT',
  'CONVERSATION_TRANSFERRED',
  'CUSTOMER_MESSAGE_RECEIVED',
  'AGENT_MESSAGE_SENT',
  'CONTACT_CREATED',
  'CONTACT_UPDATED',
  'TICKET_CREATED',
  'TICKET_UPDATED',
  'DELIVERY_CREATED',
  'DELIVERY_UPDATED',
] as const;

const blockedIPv4Addresses = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
  ['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],
  ['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4],
] as const) blockedIPv4Addresses.addSubnet(address,prefix,'ipv4');
const blockedIPv6Addresses = new BlockList();
for (const [address, prefix] of [
  ['::',128],['::1',128],['::ffff:0:0',96],['64:ff9b::',96],['100::',64],
  ['2001:db8::',32],['fc00::',7],['fe80::',10],['ff00::',8],
] as const) blockedIPv6Addresses.addSubnet(address,prefix,'ipv6');

async function publicAddress(hostname: string) {
  const value = hostname.replace(/^\[|\]$/g,'');
  const literalFamily = isIP(value);
  try {
    const addresses = literalFamily
      ? [{address:value,family:literalFamily}]
      : await dnsLookup(value,{all:true,verbatim:true});
    if (!addresses.length || addresses.some(address =>
      address.family === 4
        ? blockedIPv4Addresses.check(address.address,'ipv4')
        : address.family !== 6 || blockedIPv6Addresses.check(address.address,'ipv6')))
      throw new HttpError(400,'O webhook deve apontar somente para endereços HTTPS públicos.');
    return addresses[0];
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400,'Não foi possível resolver o domínio do webhook.');
  }
}

export async function validateWebhookUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443')
    throw new HttpError(400,'Use uma URL HTTPS pública sem credenciais e sem porta personalizada.');
  await publicAddress(url.hostname);
  return url;
}

async function postJson(url: URL, secret: string, payload: Record<string, unknown>) {
  const address = await publicAddress(url.hostname);
  const body = JSON.stringify(payload);
  const signature = createHmac('sha256',secret).update(body).digest('hex');
  return new Promise<{status:number}>((resolve,reject) => {
    const request = httpsRequest(url,{
      method:'POST',
      headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'X-Vitazza-Signature':'sha256='+signature},
      servername:url.hostname,
      lookup:(_hostname,_options,callback) => callback(null,address.address,address.family),
    },response => {
      let size = 0;
      response.on('data',chunk => {
        size += Buffer.byteLength(chunk);
        if (size > 8192) request.destroy(new Error('Resposta do webhook excedeu 8 KB.'));
      });
      response.on('error',reject);
      response.on('end',() => resolve({status:response.statusCode ?? 0}));
    });
    request.setTimeout(8000,() => request.destroy(new Error('Tempo limite do webhook excedido.')));
    request.on('error',reject);
    request.end(body);
  });
}

export async function deliverWebhook(eventId: string) {
  const event = await transaction(async () => {
    const found = await one<{id:string;eventType:string;payload:Record<string,unknown>;attempts:number;url:string;secret:string}>(
      `SELECT e.id,e.event_type AS "eventType",e.payload,e.attempts,h.url,h.secret
        FROM webhook_events e JOIN outbound_webhooks h ON h.id=e.webhook_id
        WHERE e.id=$1 AND h.enabled AND e.status IN ('PENDING','FAILED')
          AND e.attempts<8 AND e.next_attempt_at<=now()
        FOR UPDATE OF e`,[eventId]);
    if (!found) return undefined;
    const updated = await one<{attempts:number}>(`UPDATE webhook_events SET status='DELIVERING',
      attempts=attempts+1,updated_at=now() WHERE id=$1 RETURNING attempts`,[eventId]);
    return {...found,attempts:updated?.attempts ?? found.attempts+1};
  });
  if (!event) return {status:'SKIPPED',responseCode:null,error:null};

  let responseCode: number | null = null;
  let error: string | null = null;
  let delivered = false;
  try {
    const url = await validateWebhookUrl(event.url);
    const result = await postJson(url,event.secret,event.payload);
    responseCode = result.status;
    delivered = responseCode >= 200 && responseCode < 300;
    if (!delivered) error = `O destino respondeu HTTP ${responseCode}.`;
  } catch (failure) {
    error = failure instanceof Error ? failure.message.slice(0,300) : 'Falha ao entregar o webhook.';
  }
  const retrySeconds = Math.min(3600,30 * 2 ** Math.min(event.attempts-1,7));
  const status = delivered ? 'DELIVERED' : 'FAILED';
  await query(`UPDATE webhook_events SET status=$2,response_code=$3,error=$4,
    next_attempt_at=CASE WHEN $2='FAILED' THEN now()+make_interval(secs=>$5) ELSE now() END,
    delivered_at=CASE WHEN $2='DELIVERED' THEN now() ELSE delivered_at END,updated_at=now()
    WHERE id=$1`,[event.id,status,responseCode,error,retrySeconds]);
  return {status,responseCode,error};
}

export async function deliverPendingWebhooks() {
  const pending = await rows<{id:string}>(`SELECT id FROM webhook_events
    WHERE status IN ('PENDING','FAILED') AND attempts<8 AND next_attempt_at<=now()
    ORDER BY next_attempt_at,created_at LIMIT 20`);
  let delivered = 0;
  let failed = 0;
  for (const event of pending) {
    const result = await deliverWebhook(event.id);
    if (result.status === 'DELIVERED') delivered++;
    else if (result.status === 'FAILED') failed++;
  }
  return {delivered,failed};
}
