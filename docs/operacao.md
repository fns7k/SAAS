# Guia técnico e operacional do Circle Atendimento

Central de atendimento da Vitazza com widget público, fila humana, OpenAI com recuperação textual PostgreSQL, catálogo, métricas, integrações, privacidade e auditoria.

## Executar com Docker Compose

1. Copie `.env.example` para `.env`.
2. Preencha `POSTGRES_PASSWORD`, `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` com uma senha inicial de pelo menos 12 caracteres. Configure `OPENAI_API_KEY` para usar a IA.
3. Execute `docker compose up --build -d` e abra `http://localhost:3000`. Entre com a conta administrativa configurada.

O servidor aplica as migrações durante a inicialização. O PostgreSQL usa um volume persistente. A configuração inicial da IA e a conta administrativa são criadas na primeira execução, preservando contas existentes. Ao reaproveitar um banco do protótipo com a conta administrativa demonstrativa, configure um e-mail de administrador diferente e revise os registros legados antes da publicação. O administrador pode cadastrar a equipe em **Transferência e entrega**.

O sistema inicia com catálogo e atendimentos vazios. `SEED_VITAZZA=true` inclui dois documentos baseados no site institucional e preserva registros existentes com os mesmos IDs. Cadastre produtos e documentos operacionais aprovados para disponibilizá-los à IA. O protótipo em `data/database.json` foi desativado. A inicialização não importa registros daquele arquivo.

## Desenvolvimento local

Requer Node.js 24, npm e acesso a um PostgreSQL 16.

```powershell
Copy-Item .env.example .env
```

Preencha as variáveis do primeiro acesso e a senha do banco. Para executar somente o PostgreSQL no Docker, use `docker compose up -d postgres`. Em `.env`, configure `DATABASE_URL` no formato `postgresql://usuario:senha@localhost:5432/banco`, com os dados da instância. Codifique caracteres reservados de senha ao usá-la em uma URL. Também é possível usar `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` e `PGDATABASE`.

```text
npm ci
npm run dev
```

Para servir a compilação, execute `npm run build` e inicie `npm start` com `NODE_ENV=production`. O endpoint `GET /api/v1/health` verifica a leitura da configuração no banco e informa se a chave da IA está presente. Para validar a resposta do modelo configurado, use o teste em **Configuração da IA**.

## Operação

- **Central humana e widget**. O simulador superior usa os mesmos endpoints do widget público. Inicie uma sessão, envie uma mensagem ou solicite atendimento humano. Na Central Humana, selecione **Assumir Agora**, responda, registre notas internas, transfira, devolva à IA ou resolva. O intervalo de consulta de atualizações é configurável por `POLL_INTERVAL_MS`. Em **Canais e integrações**, copie o código de incorporação do widget. Em produção, use uma `APP_URL` HTTPS acessível e informe a política de privacidade em `WIDGET_PRIVACY_URL`.
- **IA e RAG**. A geração usa a Responses API oficial da OpenAI. O roteamento automático seleciona `gpt-5-nano` no plano Essencial e `gpt-5-mini` nos planos Profissional e Enterprise; a tela permite substituir o modelo por empresa. `OPENAI_MODEL_DEFAULT` define o fallback, com padrão `gpt-5-nano`. O prompt, confiança mínima, recursos e horários são persistidos; a geração limita a saída e usa baixo esforço de raciocínio. Regras obrigatórias impedem afirmar fatos sem fonte; quando a IA pede fontes e nenhuma sustenta a resposta, o texto é substituído por uma orientação segura e encaminhado à equipe. A simulação mostra confiança e fontes citadas. Documentos ativos e verificados passam por indexação textual em português. Produtos ativos e aprovados entram na recuperação junto com o conteúdo dos documentos.
- **Importação CSV**. Contatos aceitam campos do RD Station (nome, e-mail, telefone, empresa e documento) e catálogo usa SKU, nome, categoria, material e descrição, além dos campos opcionais. O fluxo permite mapear cabeçalhos, validar e pré-visualizar até 500 linhas (arquivo de até 2 MB). Contatos existentes são reconhecidos por e-mail/telefone e atualizados sem apagar campos não informados; produtos são atualizados por SKU. Registros inválidos ou repetidos no arquivo são destacados e não são importados.
- **WhatsApp**. Configure os cinco campos Meta, ative o canal e registre a URL pública HTTPS `/api/v1/integrations/whatsapp/webhook` no painel da Meta. A rota verifica o desafio e a assinatura dos eventos, armazena mensagens de texto recebidas e envia respostas pela Cloud API. A resposta humana é registrada no histórico após aceite da Meta. Conversas fora da janela de envio de texto exigem os fluxos de modelo de mensagem da Meta.
- **Campanhas e automações**. Campanhas usam templates aprovados sincronizados da Meta e somente contatos com consentimento registrado; podem ser filtradas por carteira/etiqueta, agendadas ou disparadas manualmente. Regras de mensagem encaminham conversas ao setor configurado. A execução agendada depende da rotina de manutenção descrita abaixo.
- **Webhooks e chaves de API**. Webhooks exigem URL HTTPS pública, são assinados com HMAC e tentativas com falha recebem retry com backoff. O teste faz uma entrega real do evento de teste; CRM/ERP não têm sincronização nativa configurada. Chaves de integração são armazenadas com hash, exibidas uma única vez e podem ser revogadas.
- **Pedidos e entregas**. A gestão é feita pelo módulo de entregas, com referências externas e rastreio informados pela equipe; não há sincronização CRM/ERP nativa configurada.
- **Privacidade e auditoria**. A equipe autorizada pode registrar pedidos, verificar a identidade do titular e confirmar exportação, retificação, anonimização ou exclusão. A busca pelo titular usa o e-mail ou telefone cadastrado. A retenção abrange atendimentos resolvidos ou fechados e pode ser executada manualmente ou diariamente com `RETENTION_AUTO_APPLY=true`. Antes de habilitá-la, defina o prazo na plataforma. O consentimento do widget registra versão e data no contato.
- **Empresa e financeiro**. O módulo Empresa persiste dados cadastrais, endereço, fuso, expediente, feriados, mensagens, setores, unidades, tabulações e regras operacionais. Setores comuns podem ser escolhidos como sugestões ou cadastrados livremente; a tela mostra quantos colaboradores ativos estão vinculados. A seção Equipe e setores permite vincular colaboradores a um ou mais setores. As permissões dos perfis gerente, atendente e auditor são ajustáveis e aplicadas nas rotas. O Painel Financeiro persiste plano, créditos, faturas e comunicações inseridas pela equipe; gateway de pagamento e cobrança recorrente ainda precisam ser integrados. `autoCloseHours`, `maxActivePerOperator` e `sequentialDistribution` ficam em `company_settings.settings` e são respeitados pelo motor de fila. A rotina de automação verifica inatividade a cada 15 minutos.
- **Publicação**. Sirva a aplicação atrás de HTTPS e use `COOKIE_SECURE=true`. Restrinja o acesso ao banco. Mantenha credenciais no ambiente ou injete-as pelo gerenciador de segredos da infraestrutura. Depois de provisionar o administrador, remova as variáveis `ADMIN_*` da execução regular.

## Créditos de Atendimento IA

A migração `010_saas_foundation.sql` cadastra a Vitazza como primeiro tenant, associa os registros existentes e cria as tabelas de planos, assinaturas, permissões, concessões de créditos e uso de IA. A migração incremental `021_openai_provider.sql` ativa o recurso OpenAI e atualiza o modelo salvo sem reescrever migrações históricas. O plano inicial da Vitazza tem 5.000 créditos mensais. A aplicação das migrações ocorre na inicialização. Use `DATABASE_URL` (ou `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` e `PGDATABASE`) apontando para PostgreSQL persistente e configure `OPENAI_API_KEY` para habilitar as chamadas. As variáveis `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` criam a primeira conta administrativa quando necessário.

Cada resposta da OpenAI consome 1 crédito por bloco de 1.000 tokens processados, arredondado para cima por chamada; falhas da API não debitam créditos. O débito usa a contagem de tokens de entrada e saída retornada pelo provedor, inclusive nas simulações. A franquia renova no primeiro dia de cada mês em UTC. O saldo mensal é consumido primeiro e os pacotes extras acumulam sem expirar. Como o custo final só é conhecido após a chamada, o excedente da última resposta é registrado separadamente. Com o saldo zerado, o chat encaminha novos casos que precisem da IA à Central Humana e o painel de Configuração da IA exibe o aviso e a mensagem de encaminhamento editável.

Preços de referência por 1 milhão de tokens: `gpt-5-nano` custa US$ 0,05 de entrada e US$ 0,40 de saída; `gpt-5-mini` custa US$ 0,25 de entrada e US$ 2,00 de saída.

| Método e caminho | Uso |
| --- | --- |
| `GET /api/v1/ai/credits` | Consultar saldo, franquia e estimativa da empresa da conta administrativa |
| `PUT /api/v1/ai/credits/fallback` | Salvar a mensagem de encaminhamento com `{"message":"…"}` |
| `POST /api/v1/master/tenants/:tenantId/ai-credit-grants` | Registrar um pacote com `{"credits":500,"reference":"pedido-123"}` usando uma conta autorizada da plataforma |

Para autorizar a primeira conta global, crie uma conta dedicada na Vitazza e use um destes comandos com o e-mail da conta. A concessão pode ser repetida.

```powershell
docker compose exec vitazza-app npm run db:authorize -- seu-email@empresa.com.br
# Com PostgreSQL configurado diretamente no .env
npm.cmd run db:authorize -- seu-email@empresa.com.br
```

## Testar o SaaS no navegador

1. Abra `.env` e preencha `POSTGRES_PASSWORD`, `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`. Para um PostgreSQL Docker já inicializado, use as credenciais existentes. Mantenha `APP_URL=http://localhost:3000`, `SAAS_BASE_DOMAIN=localhost` e `COOKIE_SECURE=false`.

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   notepad.exe .env
   docker compose up -d --build
   docker compose logs --tail 40 vitazza-app
   ```

   Para usar PostgreSQL fora do Docker, preencha `DATABASE_URL` (ou as variáveis `PG*`) e execute `npm.cmd ci` e `npm.cmd run dev`. O usuário de migração precisa ser dono das tabelas e poder criar ou assumir o papel restrito `vitazza_runtime`. `DATABASE_URL` pode ficar vazia no Docker, pois o Compose preenche as variáveis `PG*` da aplicação.
2. Execute o comando `db:authorize` da seção anterior e abra [localhost:3000/master](http://localhost:3000/master). Entre com a conta autorizada. Crie um plano, habilite **Chat no site**, depois cadastre uma empresa com slug `oficina` e seu primeiro administrador. Deixe o subdomínio em branco para usar automaticamente `oficina.localhost`.
3. Abra `http://slug.localhost:3000` e entre com a conta da nova empresa. Em **Empresa**, salve a identidade visual e cadastre setores. Em **Transferência & Entrega**, vincule atendentes aos setores. Se o plano incluir setores internos, abra um chamado interno e verifique a fila em **Central Humana**.
4. Com o Chat no Site habilitado, teste em `http://slug.localhost:3000/widget` ou copie o script em **Canais & Integrações**. Envie uma mensagem e confira a fila da nova empresa. Abra a Vitazza em outra aba e compare as filas. Troque o plano pelo **Painel Dev** e confira os módulos habilitados na nova empresa.

Em produção, aponte o DNS dos domínios para o proxy da aplicação, configure TLS, preserve o cabeçalho `Host` e use `COOKIE_SECURE=true`. `APP_URL` indica o endereço principal da Vitazza e `SAAS_BASE_DOMAIN` é o sufixo permitido para subdomínios de clientes. O painel global exibe o registro TXT necessário para verificar um domínio próprio. O domínio só é aceito pelo aplicativo após a verificação e enquanto o plano incluir o recurso. Para o WhatsApp, configure as credenciais do tenant em **Canais & Integrações** e registre na Meta o webhook exibido nessa tela.

A migração `011_tenant_isolation.sql` instala políticas de segurança por linha no PostgreSQL, troca chaves globais de negócio por chaves por empresa e valida referências entre registros do mesmo tenant. O servidor aplica o contexto e o papel restrito em cada transação operacional. Os cookies da equipe são emitidos para o host atual. O parâmetro `data-tenant` seleciona apenas o widget público no endereço principal e é validado contra o host nos domínios de clientes.

A migração `012_widget_session_and_tenant_hardening.sql` adiciona validade e índice às sessões do chat, protege o vínculo de números Meta e registra a execução das rotinas por empresa. O chat embutido retoma a conversa por cookie HttpOnly quando o navegador aceita cookies daquele contexto. Conversas e históricos ficam no PostgreSQL. O nome e o texto de boas-vindas do widget podem ser ajustados em **Empresa**.

## Publicar na Vercel

O [guia de publicação](publicacao-vercel.md) indica os painéis de cada serviço e os comandos de provisionamento no Windows.

1. Use o projeto Vite com o `vercel.json` deste repositório. A saída `dist` serve o painel e o widget. A função `api/dispatch.ts` encaminha a API ao Express. Use Node.js 24 e um PostgreSQL persistente alcançável pela função. [Vite e funções na Vercel](https://vercel.com/docs/frameworks/frontend/vite)
2. Nas variáveis do projeto, configure `DATABASE_URL` do provedor com TLS, `APP_URL` como a URL HTTPS principal da Vitazza, `SAAS_BASE_DOMAIN` como o domínio-base do SaaS, `COOKIE_SECURE=true` e um `SESSION_SECRET` aleatório de pelo menos 32 caracteres. Configure `OPENAI_API_KEY` e, opcionalmente, `OPENAI_MODEL_DEFAULT` (padrão `gpt-5-nano`). Mantenha os segredos no servidor, sem prefixo `VITE_`. Alterar `SESSION_SECRET` exige que a equipe entre novamente.
3. Com a conexão de migração configurada no terminal de provisionamento, execute `npm.cmd run db:prepare` antes do primeiro deploy e de releases com migrações. Depois, autorize a conta global com `db:authorize`. Em previews, use domínio, banco e segredos separados dos de produção.
4. Adicione o domínio principal e `*.SEU_DOMINIO_BASE` ao projeto ou cadastre cada subdomínio individualmente. Para um domínio próprio, cadastre-o na Vercel, siga os registros DNS exibidos e conclua a verificação TXT também em **Empresa** ou **Painel Dev**. [Domínios personalizados na Vercel](https://vercel.com/docs/domains/working-with-domains/add-a-domain)
5. Configure `CRON_SECRET` com pelo menos 32 caracteres e programe um agendador para chamar `GET /api/v1/cron/maintenance` com `Authorization: Bearer <CRON_SECRET>` a cada 15 minutos. O banco registra as execuções e aplica a retenção no máximo uma vez por dia se `RETENTION_AUTO_APPLY=true`. No Docker, o processo já executa as rotinas periodicamente.

## Testes

```text
npm run lint
npm test
npm run build
```

Por padrão, os testes iniciam PostgreSQL PGlite isolado e chamam a API por HTTP. Para testar o PostgreSQL 16 externo, defina `TEST_DATABASE_URL` apontando para um **banco vazio e descartável**, pois os testes fazem operações de escrita e exclusão. Para verificar uma resposta real da OpenAI com fonte RAG, defina `TEST_OPENAI=true` e `OPENAI_API_KEY`. A chave também pode ser carregada de `.env`. O teste real consome cota do provedor. A suíte verifica assinatura e deduplicação de eventos WhatsApp localmente. Configure a conta Meta para homologar a entrega externa.

## Estrutura

- `server.ts` inicia Express, aplica migrações e serve o frontend e o widget.
- `server/` implementa autenticação, acesso PostgreSQL, conversas, OpenAI, RAG, catálogo, integrações e operações.
- `src/` contém o frontend React e o cliente REST.
- `database/migrations/` e `database/seeds/` versionam esquema e carga inicial.
- `tests/runner.ts` cobre os fluxos funcionais pela API.

## Backup e produção

Use PostgreSQL persistente com TLS e agende um backup lógico diário:

```bash
pg_dump --format=custom --no-owner --file=backup-$(date +%F).dump "$DATABASE_URL"
createdb vitazza_restore_test
pg_restore --clean --if-exists --dbname="$RESTORE_DATABASE_URL" backup-YYYY-MM-DD.dump
```

Valide a restauração em ambiente separado antes de remover qualquer cópia. Em produção, defina `COOKIE_SECURE=true`, `APP_URL` e `WIDGET_PRIVACY_URL` com HTTPS. WhatsApp exige webhook público HTTPS e credenciais Meta homologadas; CRM/ERP exigem endpoints e tokens reais.
