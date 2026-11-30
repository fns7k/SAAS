export function checkEnvironment() {
  const config = process.env;
  if (!config.DATABASE_URL?.trim() && !config.PGHOST?.trim()) {
    throw new Error('Configure DATABASE_URL no .env ou preencha PGHOST, PGPORT, PGUSER, PGPASSWORD e PGDATABASE.');
  }
  const db = config.DATABASE_URL ? URL.parse(config.DATABASE_URL) : null;
  if (config.DATABASE_URL) {
    if (!db || !['postgres:','postgresql:'].includes(db.protocol) || !db.hostname)
      throw new Error('DATABASE_URL inválida. Use a URL PostgreSQL fornecida pelo banco.');
  }
  const databaseHost = db?.hostname || config.PGHOST;
  const sslMode = db?.searchParams.get('sslmode') ?? config.PGSSLMODE;
  if ((config.VERCEL === '1' || !['localhost','127.0.0.1','[::1]','::1','postgres'].includes(databaseHost ?? '')) &&
    !['require','verify-ca','verify-full'].includes(sslMode ?? '')) {
    throw new Error('Configure TLS para o PostgreSQL remoto. Use sslmode=verify-full ou sslmode=require conforme seu provedor.');
  }
  const port = Number(config.PORT || '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT precisa estar entre 1 e 65535.');
  const url = URL.parse(config.APP_URL || `http://localhost:${port}`);
  if (!url || !['http:','https:'].includes(url.protocol) || url.pathname !== '/' || url.username || url.password || url.search || url.hash)
    throw new Error('APP_URL inválida. Informe a origem do painel, sem caminho.');
  if (config.TRUST_PROXY_HOPS && (!/^\d+$/.test(config.TRUST_PROXY_HOPS) ||
    Number(config.TRUST_PROXY_HOPS) < 1 || Number(config.TRUST_PROXY_HOPS) > 10))
    throw new Error('TRUST_PROXY_HOPS precisa ser um número entre 1 e 10.');
  const base = config.SAAS_BASE_DOMAIN?.trim();
  if (base && !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(base))
    throw new Error('SAAS_BASE_DOMAIN inválido. Informe apenas o domínio, sem protocolo ou porta.');
  const remote = !['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if (remote || config.VERCEL === '1') {
    if (url.protocol !== 'https:' || config.COOKIE_SECURE !== 'true')
      throw new Error('Para hospedagem pública, configure APP_URL com HTTPS e COOKIE_SECURE=true.');
    if (!config.SESSION_SECRET || config.SESSION_SECRET.length < 32)
      throw new Error('Configure SESSION_SECRET com pelo menos 32 caracteres aleatórios.');
    if (!base) throw new Error('Configure SAAS_BASE_DOMAIN com o domínio-base dos ambientes de atendimento.');
  }
  if (config.SESSION_SECRET && config.SESSION_SECRET.length < 32)
    throw new Error('SESSION_SECRET precisa ter pelo menos 32 caracteres.');
  return {port};
}

export function useMigrationConnection() {
  if (process.env.DATABASE_MIGRATION_URL?.trim()) process.env.DATABASE_URL = process.env.DATABASE_MIGRATION_URL;
}

export function startupMessage(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'ECONNREFUSED': case 'ETIMEDOUT': case '57P03': case 'ECONNRESET':
      return 'PostgreSQL indisponível. Inicie o serviço local ou execute docker compose up -d postgres e confira o endereço e a porta.';
    case 'ENOTFOUND': case 'EAI_AGAIN':
      return 'Endereço do PostgreSQL não encontrado. Confira DATABASE_URL ou PGHOST.';
    case '28P01': case '28000':
      return 'O PostgreSQL recusou a conexão. Confira usuário e senha no .env.';
    case '3D000':
      return 'Banco de dados inexistente. Confira DATABASE_URL ou PGDATABASE.';
    case '42501':
      return 'O usuário do PostgreSQL não tem permissão para preparar o esquema ou assumir o papel vitazza_runtime.';
    case '55P03':
      return 'O banco está ocupado por outra operação. Aguarde a migração ou transação ativa antes de repetir.';
    case 'CERT_HAS_EXPIRED': case 'SELF_SIGNED_CERT_IN_CHAIN': case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE': case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return 'Certificado TLS do PostgreSQL inválido para esta conexão. Confira a URL do provedor e a CA confiável.';
    case 'EADDRINUSE':
      return 'A porta do servidor já está em uso. Ajuste PORT no .env.';
    default:
      return typeof code === 'string' ? `Não foi possível iniciar o serviço (código ${code}).`
        : error instanceof Error ? error.message : 'Não foi possível iniciar o serviço.';
  }
}
