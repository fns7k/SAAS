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
    app.use(express.static(dist, {
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else if (/\.(webp|png|jpe?g|svg|ico|woff2?)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=604800');
        else if (/\.(js|css)$/i.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=3600');
      },
    }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }
  const server = app.listen(port, '0.0.0.0');
  await once(server,'listening');
  console.log('Circle Atendimento disponível na porta',port);
  const maintenance = () => void runMaintenance().catch(() => console.error('PostgreSQL indisponível para execução das rotinas.'));
  maintenance();
  setInterval(maintenance,15*60*1000).unref();
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  startServer().catch(error => {
    console.error('Falha ao iniciar Circle Atendimento:',startupMessage(error));
    process.exitCode = 1;
    void closeDatabase();
  });
}
