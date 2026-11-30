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

O primeiro comando de banco aplica somente as migrações pendentes e verifica se o papel operacional está sujeito ao isolamento por linha. O segundo autoriza uma **conta ativa da Vitazza** para o Painel Dev. Ambos podem ser repetidos. Retire as credenciais de migração e as variáveis de primeiro acesso da configuração de uso cotidiano depois do provisionamento.

## 3. Configurar a Vercel

Abra [o painel da Vercel](https://vercel.com/dashboard), importe o repositório GitHub ou vincule o projeto existente. Use **Vite** e **Node.js 24**. Em **Settings → Environment Variables → Production**, configure os valores abaixo. Use Preview com banco, domínio e segredos próprios. Mudanças nas variáveis exigem um novo deploy. [Variáveis na Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables)

| Variável | Onde obter ou como escolher |
|---|---|
| `DATABASE_URL` | URL TLS de aplicação da tela **Connect** do provedor de banco |
| `APP_URL` | Origem HTTPS da Vitazza, por exemplo `https://painel.exemplo.com.br` |
| `SAAS_BASE_DOMAIN` | Sufixo dos endereços das novas empresas, por exemplo `clientes.exemplo.com.br`. A Vitazza pode operar inicialmente no endereço HTTPS da Vercel. |
| `COOKIE_SECURE` | `true` |
| `SESSION_SECRET` | Segredo aleatório de pelo menos 32 caracteres |
| `GEMINI_API_KEY` e `GEMINI_MODEL` | Chave do Google AI Studio e modelo ativo na conta |
| `CRON_SECRET` | Segredo independente de pelo menos 32 caracteres quando houver agendamento de manutenção |

Em **Settings → Domains**, adicione o host de `APP_URL` e os subdomínios das empresas, individualmente ou como `*.clientes.exemplo.com.br`. Siga os registros DNS mostrados pela Vercel e aguarde a emissão do certificado. Um domínio próprio de cliente também precisa ser adicionado na Vercel e verificado por TXT no Vitazza em **Painel Dev** ou **Empresa**. [Domínios na Vercel](https://vercel.com/docs/domains/working-with-domains/add-a-domain)

Para publicar por CLI, com as variáveis e o banco já configurados:

```powershell
npx.cmd vercel login
npx.cmd vercel link
npx.cmd vercel --prod
```

Configure no agendador uma chamada a `GET /api/v1/cron/maintenance` a cada 15 minutos com o cabeçalho `Authorization: Bearer <CRON_SECRET>`. O banco controla o intervalo de cada rotina. O secret mantém a rota protegida.

## 4. Ativar Gemini e WhatsApp

- **Gemini**. Abra [Google AI Studio → API keys](https://aistudio.google.com/apikey), selecione o projeto Google e crie uma chave de autorização. Salve-a em `GEMINI_API_KEY` na Vercel. Escolha um modelo disponível na sua conta em `GEMINI_MODEL`. Faça o redeploy e teste na tela **Configuração da IA** da Vitazza. [Chaves do Gemini](https://ai.google.dev/gemini-api/docs/api-key)
- **WhatsApp**. Abra [Meta for Developers → Meus aplicativos](https://developers.facebook.com/apps/), selecione o aplicativo empresarial e abra a área **WhatsApp → API Setup**. Obtenha o ID do número, o ID da conta empresarial e o token de produção. Em **App Settings → Basic**, obtenha o **App Secret**. No Vitazza, abra **Canais & Integrações → Configurar Meta**, informe as credenciais e crie um token de verificação próprio. Na configuração do webhook da Meta, informe a URL HTTPS exibida pelo Vitazza e o mesmo token. Inscreva o campo `messages`, habilite o canal no Vitazza e faça um teste com o número autorizado. Para o funcionamento regular, conclua a habilitação do número e as permissões de produção no painel da Meta. [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) · [Configuração de webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

## 5. Conferir em produção

1. Abra `https://SEU_DOMINIO/api/v1/health` e confira o retorno `healthy`. Entre em `https://SEU_DOMINIO/master` com a conta autorizada.
2. Cadastre um plano e uma empresa de teste própria no Painel Dev. No host da empresa, ajuste marca e boas-vindas em **Empresa**. Abra `/widget` e confirme que a mensagem chega somente à fila da empresa.
3. No Painel Dev, troque o plano de teste por um sem Chat no site. Recarregue o widget e confira a desativação. Reative o plano anterior ao terminar o teste.
4. Simule uma resposta na tela de IA e confirme a baixa de créditos. Com o WhatsApp conectado, envie e responda uma mensagem de teste e confira o histórico na empresa certa.
