<div align="center">

<img src="public/studios-circle.svg" width="72" height="72" alt="Símbolo do Circle Atendimento" />

# Circle Atendimento

**Atendimento omnichannel com IA, Central Humana e a marca da sua empresa.**

Plataforma B2B multiempresa desenvolvida pela **Studios Circle**.

[![Node.js 24](https://img.shields.io/badge/Node.js-24-176548?style=flat-square&logo=nodedotjs&logoColor=white)](package.json)
[![React e TypeScript](https://img.shields.io/badge/React-TypeScript-176548?style=flat-square&logo=react&logoColor=white)](src)
[![PostgreSQL](https://img.shields.io/badge/Banco-PostgreSQL-176548?style=flat-square&logo=postgresql&logoColor=white)](database/migrations)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-176548?style=flat-square&logo=vercel&logoColor=white)](vercel.json)

[**Conheça a plataforma**](https://circleatendimento.vercel.app/site) · [**Entrar**](https://circleatendimento.vercel.app/login) · [**Guia de publicação**](docs/publicacao-vercel.md)

[![Página pública do Circle Atendimento](docs/circle-atendimento.jpg)](https://circleatendimento.vercel.app/site)

</div>

## O que o Circle reúne

O cliente inicia a conversa pelo widget do site ou pelo WhatsApp Oficial. A IA consulta o catálogo e os documentos da empresa para montar uma resposta com contexto. Quando o caso precisa de alguém da equipe, a Central Humana recebe a conversa com o histórico.

| Área | O que está disponível |
| --- | --- |
| **Central Humana** | Filas por setor, transferência entre equipes, notas internas e histórico por atendimento. |
| **IA e conhecimento** | OpenAI Responses API, recuperação de conteúdo no PostgreSQL (RAG) e franquia de créditos por empresa. |
| **White-Label** | Marca, cores, widget e acesso dedicado. Domínio próprio e módulos disponíveis conforme o plano. |
| **Integrações** | WhatsApp Cloud API, webhooks assinados e API de integração com chaves por empresa. |
| **Operação e governança** | Automações, relatórios, permissões por perfil, trilha de auditoria e fluxos de privacidade. |

## Como funciona

```mermaid
flowchart LR
    A["Widget web · WhatsApp"] --> B["Fila e roteamento"]
    B --> C["IA + base da empresa"]
    B --> D["Central Humana"]
    C -->|Transbordo| D
    B --> E[("PostgreSQL · dados por empresa")]
    C --> E
    D --> E
```

O host identifica o ambiente da empresa. O servidor aplica o escopo de `tenant_id` em cada transação operacional e o PostgreSQL aplica políticas de segurança por linha (RLS). O widget público carrega o iframe sob demanda, e a sessão da equipe usa cookies HttpOnly.

## Rode localmente

**Requisitos** — Node.js 24 e PostgreSQL 16. Use Docker para subir o banco local ou configure sua própria instância.

1. Copie [`.env.example`](.env.example) para `.env`.
2. Configure `POSTGRES_PASSWORD`, `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`. A senha inicial do administrador precisa ter pelo menos 12 caracteres.
3. Configure `DATABASE_URL` para a instância PostgreSQL local. Quando usar o Compose, inicie o banco com `docker compose up -d postgres` e use a porta publicada.
4. Instale as dependências e inicie o servidor.

```bash
npm ci
npm run dev
```

Abra [a landing local](http://localhost:3000/site) ou [o acesso inicial da Vitazza](http://localhost:3000/login/vitazza). O servidor de desenvolvimento aplica as migrações e provisiona a primeira conta. Para usar a IA, configure `OPENAI_API_KEY` no ambiente do servidor.

<details>
<summary>Subir a aplicação inteira com Docker</summary>

Preencha as mesmas variáveis de administrador e de banco. O Compose fornece as variáveis `PG*` à aplicação, então `DATABASE_URL` pode ficar vazia.

```bash
docker compose up --build -d
```

Acesse [localhost:3000](http://localhost:3000). Para configuração de integrações, manutenção e backup, consulte o [guia operacional](docs/operacao.md).

</details>

## Rotas principais

| Rota | Uso |
| --- | --- |
| `/site` | Página pública da plataforma, planos e contato comercial. |
| `/login` e `/login/:slug` | Localização da empresa e acesso da equipe. |
| `/widget` e `/widget.js` | Chat público e script de incorporação. |
| `/master` | Administração da plataforma para contas autorizadas. |
| `/api/v1/health` | Diagnóstico da API. |

## Código e qualidade

| Diretório | Responsabilidade |
| --- | --- |
| [`src/`](src/) | React, TypeScript, Vite e Tailwind CSS. |
| [`server/`](server/) | API Express, sessões, atendimento, IA e integrações. |
| [`api/`](api/) | Entrada da API na Vercel. |
| [`database/`](database/) | Migrações PostgreSQL e dados iniciais opcionais. |
| [`tests/`](tests/) | Testes de integração HTTP em PostgreSQL isolado com PGlite. |

```bash
npm run lint
npm test
npm run build
```

A suíte usa PGlite por padrão. Use `TEST_DATABASE_URL` apenas com um banco vazio e descartável. Testes reais da OpenAI são opcionais e exigem `TEST_OPENAI=true` e uma chave configurada.

## Documentação

- [Operação, créditos, integrações, privacidade e backup](docs/operacao.md)
- [Publicação na Vercel com PostgreSQL, domínios e rotinas](docs/publicacao-vercel.md)
- [Modelo de configuração do ambiente](.env.example)

<div align="center">

**Circle Atendimento · Studios Circle**

</div>
