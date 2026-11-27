import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { ZodError } from 'zod';
import { apiRouter } from './server/routes';
import { HttpError, provisionAdmin } from './server/auth';
import { initializeDatabase } from './server/db';
import { applyRetention } from './server/operations';
import { applyAutomation } from './server/company';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
  app.use(express.json({
    limit: '256kb',
    verify(req, _res, body) {
      if (req.url?.split('?')[0].endsWith('/integrations/whatsapp/webhook')) {
        (req as Request & { rawBody?: Buffer }).rawBody = body;
      }
    },
  }));
  app.use('/api/v1', apiRouter);
  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
  app.get('/widget.js', (_req, res) => res.sendFile(path.resolve('public/widget.js')));
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error instanceof ZodError) {
      return res.status(400).json({ error: error.issues.map(issue => [issue.path.join('.'), issue.message].filter(Boolean).join(' — ')).join(' | ') });
    }
    if (error && typeof error === 'object') {
      if ('status' in error && error.status === 400) return res.status(400).json({ error: 'JSON inválido.' });
      if ('status' in error && error.status === 413) return res.status(413).json({ error: 'Corpo da requisição excede o limite.' });
      if ('code' in error) {
        if (error.code === '23505') return res.status(409).json({ error: 'Este registro já existe.' });
        if (error.code === '23503') return res.status(400).json({ error: 'Registro vinculado inválido.' });
        if (['ECONNREFUSED','57P01','57P03','08006'].includes(String(error.code)))
          return res.status(503).json({ error: 'Banco de dados indisponível.' });
      }
    }
    console.error('Falha na API', error instanceof Error ? error.name : typeof error,
      error && typeof error === 'object' && 'code' in error ? error.code : '');
    return res.status(500).json({ error: 'Erro interno no servidor.' });
  });
  return app;
}

async function startServer() {
  await initializeDatabase();
  await provisionAdmin();
  if (process.env.RETENTION_AUTO_APPLY === 'true') {
    const runRetention = () => applyRetention().catch(() => console.error('Falha ao aplicar a política de retenção.'));
    void runRetention();
    setInterval(runRetention, 24 * 60 * 60 * 1000).unref();
  }
  const runAutomation = () => applyAutomation().catch(() => console.error('Falha ao aplicar regras de inatividade da empresa.'));
  void runAutomation();
  setInterval(runAutomation, 15 * 60 * 1000).unref();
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
  app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Vitazza Smart Atendimento disponível na porta', process.env.PORT || 3000));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  startServer().catch(error => {
    console.error('Falha ao iniciar Vitazza Smart Atendimento:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
    void import('./server/db').then(({ closeDatabase }) => closeDatabase());
  });
}
