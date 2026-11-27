-- Carga opcional. Fontes públicas da Vitazza. Não altera documentos existentes.
INSERT INTO knowledge_documents(id,title,category,source_url,content,is_verified,verification_notes)
VALUES
('20000000-0000-4000-8000-000000000001','Economia circular do vidro na Vitazza','Sustentabilidade','https://vitazza.com.br/site/',
 'Em seu site institucional, a Vitazza informa que utiliza matéria-prima 100% reciclada e transforma cacos de vidro em produtos para o lar. A empresa apresenta esse processo de reaproveitamento como parte de sua atuação em economia circular.',
 true,'Informação publicada no site institucional.'),
('20000000-0000-4000-8000-000000000002','Endereço da Vitazza em Mogi das Cruzes','Institucional','https://vitazza.com.br/site/',
 'O endereço divulgado pela Vitazza é Rua Guttermann, 531, Mogi das Cruzes, São Paulo, CEP 08740-320. O site oficial oferece seções de catálogo e contato.',
 true,'Endereço publicado no site institucional.')
ON CONFLICT (id) DO NOTHING;
