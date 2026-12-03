import 'dotenv/config';
import { z } from 'zod';
import { closeDatabase, one, query } from './db.js';
import { checkEnvironment, startupMessage, useMigrationConnection } from './environment.js';

try {
  useMigrationConnection();
  checkEnvironment();
  const email = z.email().safeParse(process.argv[2] ?? process.env.ADMIN_EMAIL);
  if (!email.success) throw new Error('Informe um e-mail válido com npm run db:authorize -- seu-email.');
  const staff = await one<{id:string}>(`SELECT u.id FROM users u JOIN tenants t ON t.id=u.tenant_id
    WHERE t.slug='vitazza' AND u.is_active AND lower(u.email)=lower($1)`,[email.data]);
  if (!staff) throw new Error('Conta ativa não encontrada para a empresa. Cadastre a conta antes de autorizar o Painel Dev.');
  await query('INSERT INTO platform_administrators(user_id) VALUES($1) ON CONFLICT DO NOTHING',[staff.id]);
  console.log('Conta autorizada. Entre novamente e abra /master.');
} catch (error) {
  console.error('Falha ao autorizar o Painel Dev:',startupMessage(error));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
