-- Approved Vitazza catalogue and operational RAG baseline.
-- Idempotent by SKU and stable document UUIDs. Extend through the admin
-- catalogue import when the commercial workbook is updated.
INSERT INTO product_categories(name, description)
VALUES ('Linha Vitazza', 'Utilidades domésticas em vidro 100% reciclado, produzidas em Mogi das Cruzes, SP')
ON CONFLICT (name) DO NOTHING;

INSERT INTO products(category_id, sku, name, description, capacity, dimensions, material, packaging_unit, official_source_url, validation_status)
SELECT c.id, v.sku, v.name, v.description, v.capacity, v.dimensions,
       'Vidro 100% reciclado', v.packaging, 'https://vitazza.com.br/site/', 'VERIFIED_OFFICIAL'
FROM product_categories c
CROSS JOIN (VALUES
 ('1000','Assadeira Round 2,4L com tampa plástica natural','Assadeira redonda Vitazza para preparo e serviço.','2400 ml','35,5 x 27 x 27 cm','6 unidades/caixa'),
 ('1250','Saladeira Oceani 900 ml com tampa plástica natural','Saladeira de vidro reciclado para servir e armazenar.','900 ml','29 x 17 x 34 cm','12 unidades/caixa'),
 ('1270','Saladeira Oceani 2,4L com tampa plástica natural','Saladeira de vidro reciclado para servir e armazenar.','2400 ml','21 x 21,5 x 42 cm','6 unidades/caixa'),
 ('1336','Centro de Mesa Florida Natural','Centro de mesa em vidro reciclado para composição de ambientes.','—','9,5 x 39 x 39 cm','6 unidades/caixa'),
 ('1456','Centro de Mesa Pluma Natural','Centro de mesa em vidro reciclado com acabamento pluma.','—','9,5 x 39 x 39 cm','6 unidades/caixa'),
 ('1496T-VD','Centro de Mesa Folhas Verde','Centro de mesa Folhas em vidro reciclado, acabamento verde.','—','—','1 unidade/caixa')
) AS v(sku,name,description,capacity,dimensions,packaging)
WHERE c.name='Linha Vitazza'
ON CONFLICT (sku) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description,
 capacity=EXCLUDED.capacity, dimensions=EXCLUDED.dimensions, material=EXCLUDED.material,
 packaging_unit=EXCLUDED.packaging_unit, validation_status='VERIFIED_OFFICIAL', updated_at=now();

INSERT INTO knowledge_documents(id,title,category,source_url,content,is_verified,verification_notes)
VALUES
('20000000-0000-4000-8000-000000000003','Política comercial e atendimento Vitazza','Operações','https://vitazza.com.br/site/',
 'A Vitazza atende a partir de Mogi das Cruzes, São Paulo, com produtos de vidro 100% reciclado e foco em economia circular. Consulte sempre o SKU e a disponibilidade no catálogo oficial antes de confirmar preço, prazo, estoque ou condições comerciais. Quando a informação não estiver nas fontes aprovadas, encaminhe a conversa para um operador humano.',true,'Procedimento operacional aprovado para o assistente.'),
('20000000-0000-4000-8000-000000000004','Sustentabilidade e materiais Vitazza','Sustentabilidade','https://vitazza.com.br/site/',
 'Os produtos Vitazza são fabricados com vidro 100% reciclado. A empresa transforma cacos de vidro em utilidades domésticas, reduzindo o descarte e apoiando a economia circular. Não atribua certificações ou propriedades que não estejam no catálogo oficial.',true,'Fonte institucional aprovada.')
ON CONFLICT (id) DO UPDATE SET content=EXCLUDED.content, is_verified=true, updated_at=now();

INSERT INTO knowledge_chunks(document_id, chunk_index, content)
SELECT d.id, 0, d.content FROM knowledge_documents d
WHERE d.id IN ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004')
  AND NOT EXISTS (SELECT 1 FROM knowledge_chunks c WHERE c.document_id=d.id);
