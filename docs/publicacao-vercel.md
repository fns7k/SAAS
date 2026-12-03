# Publicação do Vitazza Smart Atendimento

O frontend Vite e a API Express usam o mesmo domínio. A Vercel serve os arquivos de `dist` e encaminha a API para `api/dispatch.ts`. As conversas, sessões, configurações e créditos ficam no PostgreSQL. O `vercel.json` configura as rotas, os cabeçalhos e o limite de 60 segundos para a função. O `.vercelignore` mantém configurações locais e credenciais fora do envio pela CLI. [Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)

## 1. Criar o banco

- **Neon**. Abra [o console do Neon](https://console.neon.tech), selecione ou crie o projeto e clique em **Connect**. Copie a URL com pool para `DATABASE_URL` na Vercel e a URL direta para `DATABASE_MIGRATION_URL` no terminal de publicação. [Conectar ao Neon](https://neon.com/docs/connect/connect-from-any-app)
- **Supabase**. Abra [o painel do Supabase](https://supabase.com/dashboard), selecione o projeto e clique em **Connect**. Use **Transaction pooler** ou **Session pooler** para a aplicação. Prefira **Direct connection** para migrações. Se a rede do Windows só tiver IPv4 e o endpoint direto for IPv6, use **Session pooler** para migrar. [Conectar ao PostgreSQL no Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

Use um banco dedicado. Para migrar dados existentes, restaure primeiro um backup em um banco separado e confira a restauração. Use `sslmode=verify-full` com a CA confiável do provedor, ou a URL TLS entregue por ele com `sslmode=require` quando aplicável. Mantenha parâmetros existentes da URL. O usuário de migração precisa ser dono das tabelas e poder criar ou conceder o papel `vitazza_runtime`. A conexão da aplicação precisa assumir esse papel e executar as operações globais do Painel Dev. [TLS no Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

## 2. Preparar o banco pelo Windows

Abra o PowerShell na pasta do projeto. Preencha temporariamente no `.env` a URL direta em `DATABASE_MIGRATION_URL` e, no primeiro acesso, `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` com uma senha de pelo menos 12 caracteres. O arquivo fica fora do Git. Para gerar um segredo novo, execute `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"` em um terminal privado.

```powershell
npm.cmd ci
notepad.exe .env
npm.cmd run db:prepare
npm.cmd run db:authorize -- seu-email@empresa.com.br
```

O primeiro comando de banco aplica as migrações pendentes em ordem, incluindo `018_marketing_plan_pricing.sql`, `019_ai_credit_packages.sql` e `021_openai_provider.sql`, e verifica o isolamento por linha do papel operacional. Execute-o antes do deploy e mantenha a tabela `schema_migrations` ao restaurar backups. O segundo autoriza uma **conta ativa da Vitazza** para o Painel Dev. Ambos podem ser repetidos. Retire as credenciais de migração e as variáveis de primeiro acesso da configuração de uso cotidiano depois do provisionamento.

Para adicionar outro administrador do Painel Dev, entre como administrador da Vitazza e crie a conta em **Administração → Transferência & Entrega → Equipe e setores → Cadastrar colaborador**, com o perfil **Administrador**. Execute `npm.cmd run db:authorize -- novo-admin@empresa.com.br` com a conexão de produção. A pessoa entra com a nova conta em `/master`. O cadastro e a autorização ficam no PostgreSQL e têm efeito sem redeploy.

## 3. Configurar a Vercel

No painel da Vercel, abra o projeto de produção do **Circle Atendimento**, conectado a `fns7k/SAAS`, com branch de produção **main**. Use **Vite**, **Node.js 24**, Build Command `npm run build` e Output Directory `dist`. Em **Settings → Environment Variables → Production**, configure os valores abaixo. Use Preview com banco, domínio e segredos próprios. Mudanças nas variáveis exigem um novo deploy. [Painel da Vercel](https://vercel.com/dashboard) · [Variáveis na Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables)

| Variável | Onde obter ou como escolher |
|---|---|
| `DATABASE_URL` | URL TLS de aplicação da tela **Connect** do provedor de banco |
| `APP_URL` | `https://app.circleatendimento.com.br` |
| `SAAS_BASE_DOMAIN` | `circleatendimento.com.br` |
| `COOKIE_SECURE` | `true` |
| `SESSION_SECRET` | Segredo aleatório de pelo menos 32 caracteres |
| `OPENAI_API_KEY` | Chave da API OpenAI (somente no servidor) |
| `OPENAI_MODEL_DEFAULT` | `gpt-5-nano` |
| `CRON_SECRET` | Opcional. Segredo independente de pelo menos 32 caracteres quando houver agendamento de manutenção |

Enquanto os domínios estiverem pendentes de compra, mantenha `APP_URL=https://circledeskatendimento.vercel.app` e deixe `SAAS_BASE_DOMAIN` sem configuração. Nesse período, a Vitazza usa o endereço da Vercel para `/tenant-login`, `/master` e `/widget`. Após configurar o DNS, aplique os dois valores de domínio da tabela e faça um novo deploy.

### Domínios e DNS

1. Em **Settings → Domains**, adicione à produção `circleatendimento.com.br`, `app.circleatendimento.com.br`, `vitazza.circleatendimento.com.br` e `oficina.circleatendimento.com.br`. O código redireciona somente a raiz de `circleatendimento.com.br` para `/site`. Mantenha os domínios apontados para o projeto, sem redirecionamento de domínio no painel.
2. No provedor DNS de `circleatendimento.com.br`, crie o registro **A** de nome `@` e os **CNAME** de nomes `app`, `vitazza` e `oficina`, copiando o destino indicado pela Vercel para cada domínio. Se solicitado, publique também o **TXT** de verificação da Vercel. Aguarde a confirmação de DNS e HTTPS em **Settings → Domains**. [Configuração de domínio](https://vercel.com/docs/domains/set-up-custom-domain)
3. Para usar wildcard, adicione `*.circleatendimento.com.br` e siga o método de nameservers da Vercel. Copie os registros existentes da zona, incluindo registros de e-mail, antes de alterar a delegação no registrador. Mantenha `circleatendimento.com.br` e `app.circleatendimento.com.br` explícitos no projeto. [Wildcard na Vercel](https://vercel.com/docs/domains/troubleshooting)
4. Para `atendimento.vitazza.com.br`, adicione o host ao mesmo projeto e configure o **CNAME** de nome `atendimento` na zona `vitazza.com.br`, com o destino exibido pela Vercel. Publique o **TXT** da Vercel se solicitado e aguarde HTTPS. O TXT de vinculação ao tenant é cadastrado depois pelo Painel Dev.

### Publicar pelo Git

Com o banco preparado e as variáveis salvas, revise o diff e adicione ao commit os arquivos do release, incluindo os arquivos novos do provedor OpenAI e a migração `021_openai_provider.sql`. No PowerShell, na branch `main`, execute:

```powershell
git status --short
git add -u
git add database/migrations/021_openai_provider.sql server/openai.ts server/contact-import.ts src/components/imports/ src/utils/
git diff --cached --stat
git commit -m "Prepara publicação do Circle Atendimento na Vercel"
git push origin main
```

Em **Deployments**, acompanhe o deploy do commit até **Ready**. Para conferir os valores de DNS pelo terminal vinculado, use `npx.cmd vercel domains inspect <host>`. Para manutenção agendada, configure `GET /api/v1/cron/maintenance` a cada 15 minutos com `Authorization: Bearer <CRON_SECRET>`.

### Vincular a empresa no Painel Dev

1. Abra `https://app.circleatendimento.com.br/master` com a conta autorizada em `db:authorize`. Em **Empresas**, selecione a Vitazza ou crie a Oficina com identificador `oficina`, plano ativo e primeiro administrador.
2. Em **Subdomínio**, salve `vitazza.circleatendimento.com.br` ou `oficina.circleatendimento.com.br` para a empresa correspondente. O painel vincula o endereço de plataforma ao tenant ao salvar. Confira o DNS e o certificado na Vercel.
3. Para domínio próprio, escolha um plano ativo com o recurso **Domínio próprio**, mantenha a assinatura ativa e salve `atendimento.vitazza.com.br` no campo **Domínio próprio**. Na zona `vitazza.com.br`, publique o TXT com nome `_vitazza.atendimento` e valor `vitazza-tenant=<tenant_id>`, copiando o valor completo mostrado no painel. Após a propagação, clique em **Verificar DNS** e confirme **Domínio verificado**.
4. Entre no host da empresa em `/tenant-login` e configure nome, logo e cores em **Empresa**. Em `https://app.circleatendimento.com.br/login`, informe o identificador para conferir se o formulário abre no host correto.

Compartilhe o link fixo `https://circledeskatendimento.vercel.app/login/<identificador>` com a equipe de cada empresa. Por exemplo, `/login/vitazza` abre o login da Vitazza. Se a empresa conectar um domínio próprio e verificá-lo, o mesmo link passa a levar ao novo host.

## 4. Ativar OpenAI e WhatsApp

- **OpenAI**. Crie uma chave na [plataforma da OpenAI](https://platform.openai.com/api-keys) e salve-a como `OPENAI_API_KEY` nas variáveis de ambiente da Vercel. Opcionalmente, configure `OPENAI_MODEL_DEFAULT` (padrão `gpt-5-nano`). O roteamento automático usa `gpt-5-nano` no Essencial e `gpt-5-mini` no Profissional/Enterprise; cada empresa também pode selecionar um modelo na tela **Configuração da IA**. Faça o redeploy e teste a configuração.
- **WhatsApp**. Abra [Meta for Developers → Meus aplicativos](https://developers.facebook.com/apps/), selecione o aplicativo empresarial e abra a área **WhatsApp → API Setup**. Obtenha o ID do número, o ID da conta empresarial e o token de produção. Em **App Settings → Basic**, obtenha o **App Secret**. No Vitazza, abra **Canais & Integrações → Configurar Meta**, informe as credenciais e crie um token de verificação próprio. Na configuração do webhook da Meta, informe a URL HTTPS exibida pelo Vitazza e o mesmo token. Inscreva o campo `messages`, habilite o canal no Vitazza e faça um teste com o número autorizado. Para o funcionamento regular, conclua a habilitação do número e as permissões de produção no painel da Meta. [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) · [Configuração de webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

## 5. Conferir em produção

1. Confira `https://circleatendimento.com.br/site`, `https://app.circleatendimento.com.br/login` e `/master` no host do painel. Consulte `/api/v1/health` e `/api/health` para confirmar `healthy`. Uma rota desconhecida sob `/api` deve retornar JSON com HTTP 404. Confira o JavaScript em `/widget.js` e a interface em `/widget`.
2. Cadastre um plano e uma empresa de teste própria no Painel Dev. No host da empresa, ajuste marca e boas-vindas em **Empresa**. Abra `/widget` e confirme que a mensagem chega somente à fila da empresa.
3. No Painel Dev, troque o plano de teste por um sem Chat no site. Recarregue o widget e confira a desativação. Reative o plano anterior ao terminar o teste.
4. Simule uma resposta na tela de IA e confirme a baixa de créditos. Com o WhatsApp conectado, envie e responda uma mensagem de teste e confira o histórico na empresa certa.
