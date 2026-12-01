import { query, rows } from './db.js';
import type { SourceCitation } from './types.js';

export async function indexDocument(id: string, content: string) {
  const words = content.trim().split(/\s+/);
  const chunks: string[] = [];
  for (let start = 0; start < words.length; start += 200) {
    chunks.push(words.slice(start, start + 240).join(' '));
    if (start + 240 >= words.length) break;
  }
  await query('DELETE FROM knowledge_chunks WHERE document_id=$1', [id]);
  await query(`INSERT INTO knowledge_chunks(document_id,chunk_index,content)
    SELECT $1, ordinality - 1, content FROM unnest($2::text[]) WITH ORDINALITY AS source(content,ordinality)`, [id, chunks]);
}

type Match = SourceCitation & { content: string; score: number };

const locationQuestion = /\b(?:onde (?:fica|ficam|esta localizada|se localiza|voces ficam|a empresa fica|a loja fica)|em (?:qual|que) cidade|endereco fisico|localizacao fisica)\b|^(?:qual (?:e )?o )?(?:endereco|localizacao)(?: (?:da|do|de) .+)?[?.!]*$/;
const physicalAddress = String.raw`\m(?:rua|avenida|rodovia|travessa|alameda|pra[cç]a)\s+[[:alpha:]]+[^.!?]{0,90}[0-9]|\mcep\s*:?\s*[0-9]{5}-?[0-9]{3}\M`;
const locationStatement = String.raw`\m(?:atende a partir de|(?:fica|est[aá]) localizad[ao] em|(?:tem|possui) sede em|sede (?:fica )?em|localizad[ao] em)\s+[[:alpha:]]`;

export const ragService = {
  async searchContext(search: string, options = { knowledgeRAG: true, catalogSearch: true }) {
    const normalized = search.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
    const seekingLocation = locationQuestion.test(normalized) &&
      !/\b(?:pedido|entrega|site|catalogo|menu|produto|estoque|e-mail|email|link)\b/.test(normalized);
    const skuTokens = search.toLowerCase().match(/[\p{L}\p{N}]+(?:[-._/][\p{L}\p{N}]+)*/gu) ?? [];
    const matches = seekingLocation ? await rows<Match>(`
      SELECT d.id AS "documentId", d.title, d.category, d.source_url AS "sourceUrl", c.content,
        CASE WHEN c.content ~* $2 THEN 0.95::float ELSE 0.85::float END AS score
      FROM knowledge_documents d JOIN knowledge_chunks c ON c.document_id=d.id
      WHERE $1 AND d.is_active AND d.is_verified AND (c.content ~* $2 OR c.content ~* $3)
      ORDER BY score DESC, d.id, c.chunk_index LIMIT 5`, [options.knowledgeRAG, physicalAddress, locationStatement])
    : await rows<Match>(`
      WITH search AS (
        SELECT coalesce(string_agg(quote_literal(term), ' | '), '')::tsquery AS terms,
          plainto_tsquery('portuguese', $1) AS all_terms
        FROM unnest(tsvector_to_array(to_tsvector('portuguese', $1))) AS term
      ), candidates AS (
        SELECT d.id AS "documentId", d.title, d.category, d.source_url AS "sourceUrl", c.content,
          ts_rank(document.body, search.terms) + 2 * ts_rank(document.heading, search.terms) +
          ts_rank(document.heading || document.body, search.all_terms) AS score
        FROM knowledge_documents d JOIN knowledge_chunks c ON c.document_id=d.id CROSS JOIN search
        CROSS JOIN LATERAL (SELECT to_tsvector('portuguese', c.content) AS body,
          to_tsvector('portuguese', d.title || ' ' || d.category) AS heading) document
        WHERE $2 AND d.is_active AND d.is_verified AND
          (document.body @@ search.terms OR document.heading @@ search.terms)
        UNION ALL
        SELECT p.id, p.name || ' (SKU ' || p.sku || ')', 'Catálogo: ' || coalesce(pc.name,''), p.official_source_url,
          product.content, ts_rank(to_tsvector('portuguese', product.content), search.terms) +
          ts_rank(to_tsvector('portuguese', product.content), search.all_terms) +
          CASE WHEN lower(p.sku) = ANY($4::text[]) THEN 2 ELSE 0 END
        FROM products p LEFT JOIN product_categories pc ON pc.id=p.category_id CROSS JOIN search
        CROSS JOIN LATERAL (SELECT concat_ws(E'\\n',p.name,p.sku,pc.name,p.description,p.material,p.capacity,p.dimensions,p.packaging_unit,p.availability,p.sustainability) AS content) product
        WHERE $3 AND p.is_active AND p.validation_status IN ('VERIFIED_OFFICIAL','CUSTOM') AND
          (to_tsvector('portuguese', product.content) @@ search.terms OR lower(p.sku) = ANY($4::text[]))
      )
      SELECT * FROM candidates ORDER BY score DESC, "documentId" LIMIT 5`, [search, options.knowledgeRAG, options.catalogSearch, skuTokens]);

    return {
      contextText: matches.map((match, index) => `[${index + 1}] ${match.title}\n${match.content}`).join('\n\n'),
      citations: matches.map(({ content: _content, score, ...citation }) => ({ ...citation, confidenceScore: Math.min(score, 1) })),
      confidenceScore: Math.min(matches[0]?.score ?? 0, 1),
    };
  },
};
