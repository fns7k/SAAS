# Contexto e Regras do Projeto
- Stack: Vite + TypeScript (frontend em `src/`, backend em `server/` e `api/`, banco em `database/`).
- Validação: rode `npx tsc --noEmit` em vez de `npm run build` para checar tipos.
- Escopo: altere apenas os arquivos da camada solicitada (não mexa em `server/` se a tarefa for só UI em `src/`).
- Ignorar: nunca leia `package-lock.json`, `data/`, `docs/`, `.vercel/` ou arquivos `*.log`.
- Não instale novos pacotes nem altere arquivos `.env*` ou `docker-compose.yml` sem pedido explícito.
- Seja direto e breve nas respostas.
