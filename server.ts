import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { once } from 'node:events';
import { createApp } from './server/app';
import { provisionAdmin } from './server/auth';
import { closeDatabase, initializeDatabase } from './server/db';
import { checkEnvironment, startupMessage } from './server/environment';
import { runMaintenance } from './server/maintenance';

export { createApp };

async function startServer() {
  const { port } = checkEnvironment();
  await initializeDatabase();
  await provisionAdmin();
  const app = createApp();
  if (process.env.NODE_ENV === 'production') {
    const dist = path.resolve('dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }
  const server = app.listen(port, '0.0.0.0');
  await once(server,'listening');
  console.log('Vitazza Smart Atendimento disponível na porta',port);
  const maintenance = () => void runMaintenance().catch(() => console.error('PostgreSQL indisponível para execução das rotinas.'));
  maintenance();
  setInterval(maintenance,15*60*1000).unref();
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  startServer().catch(error => {
    console.error('Falha ao iniciar Vitazza Smart Atendimento:',startupMessage(error));
    process.exitCode = 1;
    void closeDatabase();
  });
}
