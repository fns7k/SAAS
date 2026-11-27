import { HttpError } from './auth';
import { audit, one, query, rows, transaction } from './db';
import type { User } from './types';

export type CompanyKey = 'presentation'|'start'|'waiting'|'end'|'out_of_hours'|'interval'|'paused'|'holiday';
export type CompanyConfig = {
  id: boolean; legalName: string; displayName: string; taxId?: string; timezone: string;
  address: Record<string, unknown>; settings: Record<string, unknown>; messages: Record<string, string>;
  hours: Array<{ day: number; enabled: boolean; opensAt?: string; closesAt?: string }>;
};

const companySql = `SELECT id,legal_name AS "legalName",display_name AS "displayName",tax_id AS "taxId",timezone,address,settings,messages,updated_at AS "updatedAt" FROM company_settings WHERE id=true`;
export async function getCompany(): Promise<CompanyConfig> {
  const company = await one<any>(companySql);
  if (!company) throw new HttpError(503, 'Configuração da empresa indisponível.');
  const hours = await rows<any>('SELECT day,enabled,opens_at::text AS "opensAt",closes_at::text AS "closesAt" FROM business_hours ORDER BY day');
  const messages = await rows<{message_key:string;content:string}>('SELECT message_key,content FROM company_messages WHERE enabled ORDER BY message_key');
  return { ...company, hours, messages: Object.fromEntries(messages.map(item => [item.message_key,item.content])) };
}
export async function isCompanyOpen(now = new Date()) {
  const company = await getCompany();
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: company.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const holiday = await one<{ id: string }>(`SELECT id FROM holidays WHERE active AND (holiday_date=$1::date OR (recurring AND extract(month from holiday_date)=extract(month from $1::date) AND extract(day from holiday_date)=extract(day from $1::date)))`, [localDate]);
  if (holiday) return { open: false, holiday: true, message: company.messages.holiday };
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:company.timezone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const day = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.find(p=>p.type==='weekday')?.value||'');
  const hour = parts.find(p=>p.type==='hour')?.value||'00'; const minute = parts.find(p=>p.type==='minute')?.value||'00'; const at = `${hour}:${minute}`;
  const schedule = company.hours.find(item=>item.day===day);
  const normalized = (value?: string) => value?.slice(0, 5);
  return { open: Boolean(schedule?.enabled && schedule.opensAt && schedule.closesAt && at >= normalized(schedule.opensAt)! && at < normalized(schedule.closesAt)!), holiday: false, message: company.messages.out_of_hours };
}
export async function activeLimit(userId: string) { const setting=await one<{settings:Record<string,unknown>}>('SELECT settings FROM company_settings WHERE id=true'); const limit=Number(setting?.settings?.maxActivePerOperator||0); if(!limit)return true; const count=await one<{count:number}>(`SELECT count(*)::int AS count FROM conversations WHERE assigned_user_id=$1 AND status IN ('HUMAN_ACTIVE','WAITING_FOR_CUSTOMER')`,[userId]); return (count?.count||0)<limit; }
export async function applyAutomation() {
  const setting=await one<{settings:Record<string,unknown>}>('SELECT settings FROM company_settings WHERE id=true');
  const hours=Number(setting?.settings?.autoCloseHours||0); if(!hours)return {closed:0,cleared:0};
  const closed=await query<{id:string}>(`UPDATE conversations SET status='RESOLVED',resolved_at=now(),resolved_by='HUMAN',assigned_user_id=NULL
    WHERE status IN ('HUMAN_ACTIVE','WAITING_FOR_CUSTOMER') AND last_message_at < now() - make_interval(hours => $1)`,[hours]);
  for (const item of closed.rows) await audit('CONVERSATION_AUTO_CLOSED','CONVERSATION',undefined,item.id,{reason:'INACTIVITY',hours});
  const cleared=await query<{id:string}>(`UPDATE conversations SET assigned_user_id=NULL
    WHERE status='WAITING_FOR_HUMAN' AND assigned_user_id IS NOT NULL AND last_message_at < now() - make_interval(hours => $1)`,[hours]);
  for (const item of cleared.rows) await audit('QUEUE_ASSIGNMENT_AUTO_CLEARED','CONVERSATION',undefined,item.id,{reason:'INACTIVITY',hours});
  return {closed:closed.rowCount||0,cleared:cleared.rowCount||0};
}

export async function saveCompany(actor: User, data: Partial<CompanyConfig>) {
  return transaction(async () => {
    const current = await one<any>(companySql);
    const saved = await one<any>(`UPDATE company_settings SET legal_name=coalesce($1,legal_name),display_name=coalesce($2,display_name),tax_id=$3,
      timezone=coalesce($4,timezone),address=coalesce($5,address),settings=coalesce($6,settings),messages=coalesce($7,messages),updated_at=now() WHERE id=true RETURNING ${companySql.replace(/^SELECT .* FROM company_settings WHERE id=true$/,'*')}`,
      [data.legalName,data.displayName,data.taxId ?? current?.taxId,data.timezone,data.address ? JSON.stringify(data.address):null,data.settings ? JSON.stringify(data.settings):null,data.messages ? JSON.stringify(data.messages):null]);
    if (data.hours) for (const hour of data.hours) await query(`INSERT INTO business_hours(day,enabled,opens_at,closes_at) VALUES($1,$2,$3,$4)
      ON CONFLICT(day) DO UPDATE SET enabled=excluded.enabled,opens_at=excluded.opens_at,closes_at=excluded.closes_at`,[hour.day,hour.enabled,hour.opensAt || null,hour.closesAt || null]);
    if (data.messages) for (const [key,content] of Object.entries(data.messages)) await query(`INSERT INTO company_messages(message_key,content) VALUES($1,$2)
      ON CONFLICT(message_key) DO UPDATE SET content=excluded.content,updated_at=now()`,[key,content]);
    await audit('COMPANY_SETTINGS_UPDATED','COMPANY',actor,undefined,{keys:Object.keys(data)});
    return getCompany();
  });
}

export async function listDepartments() { return rows(`SELECT id,name,parent_id AS "parentId",color,schedule,settings,created_at AS "createdAt",updated_at AS "updatedAt" FROM departments ORDER BY name`); }
export async function saveDepartment(actor: User, data: any, id?: string) {
  const row = id ? await one(`UPDATE departments SET name=$1,parent_id=$2,color=$3,schedule=$4,settings=$5,updated_at=now() WHERE id=$6 RETURNING *`,[data.name,data.parentId||null,data.color,JSON.stringify(data.schedule||{}),JSON.stringify(data.settings||{}),id]) : await one(`INSERT INTO departments(name,parent_id,color,schedule,settings) VALUES($1,$2,$3,$4,$5) RETURNING *`,[data.name,data.parentId||null,data.color,JSON.stringify(data.schedule||{}),JSON.stringify(data.settings||{})]);
  if (!row) throw new HttpError(404,'Setor não encontrado.'); await audit(id?'DEPARTMENT_UPDATED':'DEPARTMENT_CREATED','DEPARTMENT',actor,id,{name:data.name}); return row;
}
export async function deleteDepartment(actor: User,id:string) { if (!(await query('DELETE FROM departments WHERE id=$1',[id])).rowCount) throw new HttpError(404,'Setor não encontrado.'); await audit('DEPARTMENT_DELETED','DEPARTMENT',actor,id); }
export async function listSimple(table: 'dispositions'|'holidays'|'units') { const sql = table==='dispositions' ? `SELECT id,name,active,created_at AS "createdAt" FROM dispositions ORDER BY name` : table==='holidays' ? `SELECT id,name,holiday_date AS "date",recurring,active FROM holidays ORDER BY holiday_date` : `SELECT id,chatbot_name AS "chatbotName",internal_name AS "internalName",address,latitude,longitude,department_id AS "departmentId",active FROM units ORDER BY internal_name`; return rows(sql); }
export async function saveSimple(actor: User, table: 'dispositions'|'holidays'|'units', data: any, id?: string) {
  let row;
  if (table==='dispositions') row = id ? await one(`UPDATE dispositions SET name=$1,active=$2,updated_at=now() WHERE id=$3 RETURNING *`,[data.name,data.active??true,id]) : await one(`INSERT INTO dispositions(name,active) VALUES($1,$2) RETURNING *`,[data.name,data.active??true]);
  else if (table==='holidays') row = id ? await one(`UPDATE holidays SET name=$1,holiday_date=$2,recurring=$3,active=$4 WHERE id=$5 RETURNING *`,[data.name,data.date,data.recurring??false,data.active??true,id]) : await one(`INSERT INTO holidays(name,holiday_date,recurring,active) VALUES($1,$2,$3,$4) RETURNING *`,[data.name,data.date,data.recurring??false,data.active??true]);
  else row = id ? await one(`UPDATE units SET chatbot_name=$1,internal_name=$2,address=$3,latitude=$4,longitude=$5,department_id=$6,active=$7,updated_at=now() WHERE id=$8 RETURNING *`,[data.chatbotName,data.internalName,JSON.stringify(data.address||{}),data.latitude||null,data.longitude||null,data.departmentId||null,data.active??true,id]) : await one(`INSERT INTO units(chatbot_name,internal_name,address,latitude,longitude,department_id,active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[data.chatbotName,data.internalName,JSON.stringify(data.address||{}),data.latitude||null,data.longitude||null,data.departmentId||null,data.active??true]);
  if (!row) throw new HttpError(404,'Registro não encontrado.'); await audit((id?'UPDATED':'CREATED')+'_'+table.toUpperCase(),'COMPANY',actor,id); return row;
}
export async function deleteSimple(actor: User, table: string,id:string) { if (!['dispositions','holidays','units'].includes(table)) throw new HttpError(400,'Tabela inválida.'); if (!(await query(`DELETE FROM ${table} WHERE id=$1`,[id])).rowCount) throw new HttpError(404,'Registro não encontrado.'); await audit('DELETED_'+table.toUpperCase(),'COMPANY',actor,id); }

export async function getBilling() { return { account: await one(`SELECT id,plan_name AS "planName",status,legal_name AS "legalName",tax_id AS "taxId",billing_email AS "billingEmail",credit_balance AS "creditBalance",credit_limit AS "creditLimit",currency,updated_at AS "updatedAt" FROM billing_account WHERE id=true`), invoices: await rows(`SELECT id,reference,amount,due_date AS "dueDate",status,invoice_url AS "invoiceUrl",paid_at AS "paidAt",created_at AS "createdAt" FROM invoices ORDER BY due_date DESC`), communications: await rows(`SELECT id,subject,content,channel,sent_at AS "sentAt",created_at AS "createdAt" FROM billing_communications ORDER BY created_at DESC`) }; }
export async function updateBilling(actor: User,data:any) { const account=await one(`UPDATE billing_account SET plan_name=coalesce($1,plan_name),status=coalesce($2,status),legal_name=$3,tax_id=$4,billing_email=$5,credit_balance=coalesce($6,credit_balance),credit_limit=coalesce($7,credit_limit),updated_at=now() WHERE id=true RETURNING *`,[data.planName,data.status,data.legalName,data.taxId,data.billingEmail,data.creditBalance,data.creditLimit]); await audit('BILLING_ACCOUNT_UPDATED','BILLING',actor,undefined,{planName:data.planName}); return account; }
export async function saveInvoice(actor: User,data:any,id?:string) { const invoice=id ? await one(`UPDATE invoices SET reference=$1,amount=$2,due_date=$3,status=$4,invoice_url=$5,paid_at=CASE WHEN $4='PAID' THEN coalesce(paid_at,now()) ELSE paid_at END WHERE id=$6 RETURNING *`,[data.reference,data.amount,data.dueDate,data.status,data.invoiceUrl||null,id]) : await one(`INSERT INTO invoices(reference,amount,due_date,status,invoice_url) VALUES($1,$2,$3,$4,$5) RETURNING *`,[data.reference,data.amount,data.dueDate,data.status,data.invoiceUrl||null]); await audit(id?'INVOICE_UPDATED':'INVOICE_CREATED','BILLING',actor,id,{reference:data.reference}); return invoice; }
export async function saveCommunication(actor: User,data: {subject:string;content:string;channel:string;sentAt?:string}) { const communication=await one(`INSERT INTO billing_communications(subject,content,channel,sent_at) VALUES($1,$2,$3,$4) RETURNING id,subject,content,channel,sent_at AS "sentAt",created_at AS "createdAt"`,[data.subject,data.content,data.channel,data.sentAt||null]); await audit('BILLING_COMMUNICATION_CREATED','BILLING',actor,communication?.id,{channel:data.channel}); return communication; }
