import { HttpError } from './auth.js';
import { audit, one, query, rows, transaction } from './db.js';
import { indexDocument } from './rag.js';
import type { KnowledgeDocument, Product, User } from './types.js';

const documents = `id,title,category,content,source_url AS "sourceUrl", is_active AS "isActive",
  is_verified AS "isVerified", verification_notes AS "verificationNotes", created_at AS "createdAt", updated_at AS "updatedAt"`;
type DocumentInput = Omit<KnowledgeDocument,'id'|'createdAt'|'updatedAt'>;

export function listKnowledge(category?: string, verified = false) {
  return rows<KnowledgeDocument>(`SELECT ${documents} FROM knowledge_documents
    WHERE ($1::text IS NULL OR lower(category)=lower($1)) AND (NOT $2 OR is_verified) ORDER BY updated_at DESC`, [category, verified]);
}

export async function saveKnowledge(actor: User, doc: DocumentInput, id?: string) {
  return transaction(async () => {
    const values = [doc.title, doc.category, doc.content, doc.sourceUrl, doc.isActive, doc.isVerified, doc.verificationNotes];
    const saved = id ? await one<KnowledgeDocument>(`UPDATE knowledge_documents SET title=$1, category=$2, content=$3,
      source_url=$4, is_active=$5, is_verified=$6, verification_notes=$7, updated_at=now() WHERE id=$8 RETURNING ${documents}`, [...values, id]) :
      await one<KnowledgeDocument>(`INSERT INTO knowledge_documents(title,category,content,source_url,is_active,is_verified,verification_notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${documents}`, values);
    if (!saved) throw new HttpError(404, 'Documento não encontrado.');
    await indexDocument(saved.id, saved.content);
    await audit(id ? 'KNOWLEDGE_UPDATED' : 'KNOWLEDGE_CREATED', 'KNOWLEDGE', actor, saved.id);
    return saved;
  });
}

export async function deleteKnowledge(actor: User, id: string) {
  return transaction(async () => {
    if (!(await query('DELETE FROM knowledge_documents WHERE id=$1', [id])).rowCount) throw new HttpError(404, 'Documento não encontrado.');
    await audit('KNOWLEDGE_DELETED', 'KNOWLEDGE', actor, id);
  });
}

const productColumns = `p.id,p.sku,p.name,coalesce(c.name,'') AS category,p.description,p.capacity,p.dimensions,p.material,
  p.packaging_unit AS "packagingUnit",p.official_source_url AS "officialSourceUrl",p.validation_status AS "validationStatus",
  p.is_active AS "isActive",p.created_at AS "createdAt",p.availability,p.sustainability,p.image_url AS "imageUrl"`;

export function listProducts(category?: string, search = '') {
  return rows<Product>(`SELECT ${productColumns} FROM products p LEFT JOIN product_categories c ON c.id=p.category_id
    WHERE ($1::text IS NULL OR lower(c.name)=lower($1)) AND
    ($2='' OR strpos(lower(concat_ws(' ',p.sku,p.name,p.description,p.dimensions,p.capacity,p.sustainability)),lower($2))>0)
    ORDER BY p.name`, [category, search]);
}

export function getProduct(sku: string) {
  return one<Product>(`SELECT ${productColumns} FROM products p LEFT JOIN product_categories c ON c.id=p.category_id WHERE lower(p.sku)=lower($1)`, [sku]);
}

export async function saveProduct(actor: User, product: Omit<Product,'id'|'createdAt'>, id?: string) {
  return transaction(async () => {
    const category = await one<{ id: string }>(`INSERT INTO product_categories(name) VALUES ($1)
      ON CONFLICT(tenant_id,name) DO UPDATE SET name=excluded.name RETURNING id`, [product.category]);
    const values = [category?.id, product.sku, product.name, product.description, product.capacity, product.dimensions,
      product.material, product.packagingUnit, product.officialSourceUrl, product.validationStatus, product.isActive,
      product.availability, product.sustainability, product.imageUrl ?? null];
    const record = id ? await one<{ id: string }>(`UPDATE products SET category_id=$1,sku=$2,name=$3,description=$4,capacity=$5,dimensions=$6,
      material=$7,packaging_unit=$8,official_source_url=$9,validation_status=$10,is_active=$11,availability=$12,sustainability=$13,
      image_url=CASE WHEN $15::boolean THEN $14::text ELSE image_url END,updated_at=now()
      WHERE id=$16 RETURNING id`, [...values, product.imageUrl !== undefined, id]) :
      await one<{ id: string }>(`INSERT INTO products(category_id,sku,name,description,capacity,dimensions,material,packaging_unit,
        official_source_url,validation_status,is_active,availability,sustainability,image_url)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`, values);
    if (!record) throw new HttpError(404, 'Produto não encontrado.');
    await audit(id ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED', 'PRODUCT', actor, record.id, { sku: product.sku });
    return getProduct(product.sku);
  });
}

export async function importProducts(actor: User, products: Array<Omit<Product,'id'|'createdAt'|'validationStatus'|'isActive'> & {
  validationStatus?: Product['validationStatus']; isActive?: boolean;
}>) {
  return transaction(async () => {
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const seen = new Set<string>();
    for (const product of products) {
      if (seen.has(product.sku.toUpperCase())) { skipped++; continue; }
      seen.add(product.sku.toUpperCase());
      const existing = await getProduct(product.sku);
      await saveProduct(actor, {
        ...product,
        capacity: product.capacity ?? existing?.capacity,
        dimensions: product.dimensions ?? existing?.dimensions,
        packagingUnit: product.packagingUnit ?? existing?.packagingUnit,
        officialSourceUrl: product.officialSourceUrl ?? existing?.officialSourceUrl,
        validationStatus: product.validationStatus ?? existing?.validationStatus ?? 'PENDING_VALIDATION',
        isActive: product.isActive ?? existing?.isActive ?? true,
        availability: product.availability ?? existing?.availability,
        sustainability: product.sustainability ?? existing?.sustainability,
        imageUrl: product.imageUrl ?? existing?.imageUrl ?? null,
      }, existing?.id);
      if (existing) updated++;
      else created++;
    }
    return { created, updated, skipped };
  });
}

export async function deleteProduct(actor: User, id: string) {
  return transaction(async () => {
    if (!(await query('DELETE FROM products WHERE id=$1', [id])).rowCount) throw new HttpError(404, 'Produto não encontrado.');
    await audit('PRODUCT_DELETED', 'PRODUCT', actor, id);
  });
}
