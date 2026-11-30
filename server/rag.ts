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

export const ragService = {
  async searchContext(search: string, options = { knowledgeRAG: true, catalogSearch: true }) {
    const matches = await rows<Match>(`
      WITH search AS (
        SELECT coalesce(string_agg(quote_literal(term), ' | '), '')::tsquery AS terms
        FROM unnest(tsvector_to_array(to_tsvector('portuguese', $1))) AS term
      ), candidates AS (
        SELECT d.id AS "documentId", d.title, d.category, d.source_url AS "sourceUrl", c.content,
          ts_rank(to_tsvector('portuguese', c.content), search.terms) +
          ts_rank(to_tsvector('portuguese', d.title || ' ' || d.category), search.terms) AS score
        FROM knowledge_documents d JOIN knowledge_chunks c ON c.document_id=d.id CROSS JOIN search
        WHERE $2 AND d.is_active AND d.is_verified AND
          (to_tsvector('portuguese', c.content) @@ search.terms OR
           to_tsvector('portuguese', d.title || ' ' || d.category) @@ search.terms)
        UNION ALL
        SELECT p.id, p.name || ' (SKU ' || p.sku || ')', 'Catálogo: ' || coalesce(pc.name,''), p.official_source_url,
          product.content, ts_rank(to_tsvector('portuguese', product.content), search.terms) +
          CASE WHEN strpos(lower($1), lower(p.sku)) > 0 THEN 1 ELSE 0 END
        FROM products p LEFT JOIN product_categories pc ON pc.id=p.category_id CROSS JOIN search
        CROSS JOIN LATERAL (SELECT concat_ws(E'\\n',p.name,p.sku,pc.name,p.description,p.material,p.capacity,p.dimensions,p.packaging_unit,p.availability,p.sustainability) AS content) product
        WHERE $3 AND p.is_active AND p.validation_status IN ('VERIFIED_OFFICIAL','CUSTOM') AND
          (to_tsvector('portuguese', product.content) @@ search.terms OR strpos(lower($1), lower(p.sku)) > 0)
      )
      SELECT * FROM candidates ORDER BY score DESC, "documentId" LIMIT 5`, [search, options.knowledgeRAG, options.catalogSearch]);

    return {
      contextText: matches.map((match, index) => `[${index + 1}] ${match.title}\n${match.content}`).join('\n\n'),
      citations: matches.map(({ content: _content, score, ...citation }) => ({ ...citation, confidenceScore: Math.min(score, 1) })),
      confidenceScore: Math.min(matches[0]?.score ?? 0, 1),
    };
  },
};
