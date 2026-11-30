import 'dotenv/config';
import { provisionAdmin } from './auth';
import { closeDatabase, initializeDatabase } from './db';
import { checkEnvironment, startupMessage, useMigrationConnection } from './environment';

try {
  useMigrationConnection();
  checkEnvironment();
  await initializeDatabase();
  await provisionAdmin();
  console.log('PostgreSQL preparado. As migrações registradas foram preservadas.');
} catch (error) {
  console.error('Falha ao preparar PostgreSQL:',startupMessage(error));
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
