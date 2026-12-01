import { z } from 'zod';
import { HttpError } from './auth.js';
import { audit, one, rows, transaction } from './db.js';
import type { User } from './types.js';

const optionalText = (max: number) => z.preprocess(
  value => typeof value === 'string' ? value.trim() || undefined : value,
  z.string().max(max).optional(),
);
const emailInput = z.preprocess(
  value => typeof value === 'string' ? value.trim().toLowerCase() || undefined : value,
  z.email().max(255).optional(),
);
const businessInput = z.preprocess(value => {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const normalized = value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  if (['true', '1', 'sim', 'yes', 'pj', 'pessoa juridica'].includes(normalized)) return true;
  if (['false', '0', 'nao', 'no', 'pf', 'pessoa fisica'].includes(normalized)) return false;
  return value;
}, z.boolean().optional());

const contactRow = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(255, 'O nome excede 255 caracteres.'),
  email: emailInput,
  phone: optionalText(50),
  companyName: optionalText(255),
  documentCpfCnpj: optionalText(30),
  isBusiness: businessInput,
}).refine(value => value.email || value.phone, 'Informe um e-mail ou telefone para identificar o contato.');

type ExistingContact = { id: string; name: string; email: string | null; phone: string | null };
export type ContactImportReview = { status: 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR'; message?: string };

function phoneKey(value?: string | null) {
  const digits = value?.replace(/\D/g, '') ?? '';
  return digits || undefined;
}

function parseRows(records: Record<string, string>[]) {
  return records.map(record => contactRow.safeParse(record));
}

async function reviewContacts(records: Record<string, string>[]) {
  const parsed = parseRows(records);
  const valid = parsed.flatMap(result => result.success ? [result.data] : []);
  const emails = [...new Set(valid.flatMap(value => value.email ? [value.email] : []))];
  const phones = [...new Set(valid.flatMap(value => {
    const key = phoneKey(value.phone);
    return key ? [key] : [];
  }))];
  const existing = emails.length || phones.length ? await rows<ExistingContact>(`
    SELECT id,name,email,phone FROM contacts
    WHERE lower(trim(coalesce(email,'')))=ANY($1::text[])
       OR regexp_replace(coalesce(phone,''),'[^0-9]','','g')=ANY($2::text[])`, [emails, phones]) : [];
  const byEmail = new Map<string, ExistingContact[]>();
  const byPhone = new Map<string, ExistingContact[]>();
  for (const contact of existing) {
    if (contact.email) {
      const key = contact.email.trim().toLowerCase();
      byEmail.set(key, [...(byEmail.get(key) ?? []), contact]);
    }
    const key = phoneKey(contact.phone);
    if (key) byPhone.set(key, [...(byPhone.get(key) ?? []), contact]);
  }
  const seen = new Map<string, number>();
  const matches: Array<ExistingContact | undefined> = [];
  const result: ContactImportReview[] = records.map((_, index) => {
    const row = parsed[index];
    if (!row.success) {
      matches[index] = undefined;
      return { status: 'ERROR', message: row.error.issues.map(issue => issue.message).join(' ') };
    }
    const value = row.data;
    const emailKey = value.email?.toLowerCase();
    const contactPhone = phoneKey(value.phone);
    const emailMatches = emailKey ? byEmail.get(emailKey) ?? [] : [];
    const phoneMatches = contactPhone ? byPhone.get(contactPhone) ?? [] : [];
    if (emailMatches.length > 1 || phoneMatches.length > 1) {
      matches[index] = undefined;
      return { status: 'ERROR', message: 'E-mail ou telefone já pertence a mais de um contato; resolva as duplicidades antes de importar.' };
    }
    const emailMatch = emailMatches[0];
    const phoneMatch = phoneMatches[0];
    if (emailMatch && phoneMatch && emailMatch.id !== phoneMatch.id) {
      matches[index] = undefined;
      return { status: 'ERROR', message: 'E-mail e telefone correspondem a contatos diferentes; revise os dados antes de importar.' };
    }
    const existingMatch = emailMatch ?? phoneMatch;
    const previousIndices = [...new Set([emailKey && seen.get(`email:${emailKey}`), contactPhone && seen.get(`phone:${contactPhone}`)]
      .filter((value): value is number => value !== undefined))];
    if (previousIndices.length > 1) {
      matches[index] = undefined;
      return { status: 'ERROR', message: 'E-mail e telefone repetem linhas diferentes do arquivo; revise os registros.' };
    }
    const previousIndex = previousIndices[0];
    if (previousIndex !== undefined) {
      if (existingMatch && matches[previousIndex]?.id !== existingMatch.id) {
        matches[index] = undefined;
        return { status: 'ERROR', message: 'O registro se repete no arquivo e também corresponde a outro contato existente.' };
      }
      matches[index] = undefined;
      return { status: 'SKIP', message: `Repetido na linha ${previousIndex + 2}; a primeira ocorrência será mantida.` };
    }
    if (existingMatch) {
      matches[index] = existingMatch;
      if (emailKey) seen.set(`email:${emailKey}`, index);
      if (contactPhone) seen.set(`phone:${contactPhone}`, index);
      return { status: 'UPDATE', message: `Atualizará o contato existente “${existingMatch.name}”.` };
    }
    matches[index] = undefined;
    if (emailKey) seen.set(`email:${emailKey}`, index);
    if (contactPhone) seen.set(`phone:${contactPhone}`, index);
    return { status: 'CREATE', message: 'Novo contato.' };
  });
  return { result, parsed, matches };
}

export async function previewContactImport(records: Record<string, string>[]) {
  return (await reviewContacts(records)).result;
}

export async function importContacts(actor: User, records: Record<string, string>[]) {
  return transaction(async () => {
    const { result, parsed, matches } = await reviewContacts(records);
    if (result.some(row => row.status === 'ERROR'))
      throw new HttpError(400, 'Corrija os registros inválidos na prévia antes de importar.');
    let created = 0;
    let updated = 0;
    let skipped = 0;
    for (let index = 0; index < result.length; index++) {
      const state = result[index];
      if (state.status === 'SKIP') { skipped++; continue; }
      const parsedRow = parsed[index];
      if (!parsedRow.success) throw new HttpError(400, 'O arquivo mudou após a validação.');
      const contact = parsedRow.data;
      const existing = matches[index];
      const saved = existing ? await one<{ id: string }>(`UPDATE contacts SET
        name=$1,email=coalesce($2,email),phone=coalesce($3,phone),company_name=coalesce($4,company_name),
        document_cpf_cnpj=coalesce($5,document_cpf_cnpj),is_business=coalesce($6,is_business),updated_at=now()
        WHERE id=$7 RETURNING id`, [contact.name,contact.email ?? null,contact.phone ?? null,contact.companyName ?? null,
        contact.documentCpfCnpj ?? null,contact.isBusiness ?? null,existing.id]) :
        await one<{ id: string }>(`INSERT INTO contacts(name,email,phone,company_name,document_cpf_cnpj,is_business)
          VALUES($1,$2,$3,$4,$5,$6) RETURNING id`, [contact.name,contact.email ?? null,contact.phone ?? null,
          contact.companyName ?? null,contact.documentCpfCnpj ?? null,contact.isBusiness ?? false]);
      if (!saved) throw new Error('Não foi possível salvar um contato importado.');
      await audit(existing ? 'CONTACT_UPDATED' : 'CONTACT_CREATED', 'CONTACT', actor, saved.id, { source: 'CSV_IMPORT' });
      if (existing) updated++; else created++;
    }
    return { created, updated, skipped };
  });
}
