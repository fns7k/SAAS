# Vitazza Smart Atendimento

Central de atendimento da Vitazza com widget público, fila humana, Gemini com recuperação textual PostgreSQL, catálogo, métricas, integrações, privacidade e auditoria.

## Executar com Docker Compose

1. Copie `.env.example` para `.env`.
2. Preencha `POSTGRES_PASSWORD`, `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` com uma senha inicial de pelo menos 12 caracteres. Configure `GEMINI_API_KEY` para usar o Gemini.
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
- **IA e RAG**. O modelo, prompt, temperatura, confiança mínima, recursos e horários são persistidos. A confiança do caso é uma estimativa declarada pelo modelo. Regras determinísticas e indisponibilidade do provedor podem encaminhar diretamente à equipe. O horário define a orientação exibida no encaminhamento. Documentos ativos e verificados passam por indexação textual em português. Produtos ativos e aprovados entram na recuperação junto com o conteúdo dos documentos.
- **WhatsApp**. Configure os cinco campos Meta, ative o canal e registre a URL pública HTTPS `/api/v1/integrations/whatsapp/webhook` no painel da Meta. A rota verifica o desafio e a assinatura dos eventos, armazena mensagens de texto recebidas e envia respostas pela Cloud API. A resposta humana é registrada no histórico após aceite da Meta. Conversas fora da janela de envio de texto exigem os fluxos de modelo de mensagem da Meta.
- **Webhook, CRM e ERP**. A tela persiste o estado e o resultado do teste. O teste consulta a URL HTTPS de verificação do provedor com o token definido no ambiente do servidor. A gestão de pedidos e entregas é feita pelo módulo de entregas, com referências externas e rastreio informados pela equipe.
- **Privacidade e auditoria**. A equipe autorizada pode registrar pedidos, verificar a identidade do titular e confirmar exportação, retificação, anonimização ou exclusão. A busca pelo titular usa o e-mail ou telefone cadastrado. A retenção abrange atendimentos resolvidos ou fechados e pode ser executada manualmente ou diariamente com `RETENTION_AUTO_APPLY=true`. Antes de habilitá-la, defina o prazo na plataforma. O consentimento do widget registra versão e data no contato.
- **Empresa e financeiro**. O módulo Empresa persiste dados cadastrais, endereço, fuso, expediente, feriados, mensagens, setores, unidades, tabulações e regras operacionais. As permissões são lidas do banco por perfil e aplicadas nas rotas. O Painel Financeiro persiste plano, créditos, faturas e comunicações. `autoCloseHours`, `maxActivePerOperator` e `sequentialDistribution` ficam em `company_settings.settings` e são respeitados pelo motor de fila. A rotina de automação verifica inatividade a cada 15 minutos.
- **Publicação**. Sirva a aplicação atrás de HTTPS e use `COOKIE_SECURE=true`. Restrinja o acesso ao banco. Mantenha credenciais no ambiente ou injete-as pelo gerenciador de segredos da infraestrutura. Depois de provisionar o administrador, remova as variáveis `ADMIN_*` da execução regular.

## Testes

```text
npm run lint
npm test
npm run build
```

Por padrão, os testes iniciam PostgreSQL PGlite isolado e chamam a API por HTTP. Para testar o PostgreSQL 16 externo, defina `TEST_DATABASE_URL` apontando para um **banco vazio e descartável**, pois os testes fazem operações de escrita e exclusão. Para verificar a resposta real do Gemini com uma fonte RAG, defina `TEST_GEMINI=true` e `GEMINI_API_KEY`. A chave também pode ser carregada de `.env`. O teste real consome cota do provedor. A suíte verifica assinatura e deduplicação de eventos WhatsApp localmente. Configure a conta Meta para homologar a entrega externa.

## Estrutura

- `server.ts` inicia Express, aplica migrações e serve o frontend e o widget.
- `server/` implementa autenticação, acesso PostgreSQL, conversas, Gemini, RAG, catálogo, integrações e operações.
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
