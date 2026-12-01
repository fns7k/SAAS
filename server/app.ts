import { timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { ZodError } from 'zod';
import { apiRouter } from './routes.js';
import { digest, HttpError } from './auth.js';
import { tenantResolver } from './tenancy.js';
import { runMaintenance } from './maintenance.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));
  app.use(express.json({
    limit: '5mb',
    verify(req, _res, body) {
      if (/\/integrations\/whatsapp\/webhook\/?$/.test(req.url?.split('?')[0] ?? '')) {
        (req as Request & { rawBody?: Buffer }).rawBody = body;
      }
    },
  }));
  app.get('/api/v1/cron/maintenance', (req,res,next) => {
    res.set('Cache-Control','no-store');
    const secret = process.env.CRON_SECRET;
    const authorization = req.get('Authorization');
    if (!secret || secret.length < 32 || !authorization || !timingSafeEqual(
      Buffer.from(digest(authorization),'hex'),Buffer.from(digest('Bearer '+secret),'hex'))) {
      res.sendStatus(404);
      return;
    }
    runMaintenance().then(result => res.status(result.failed ? 503 : 200).json(result),next);
  });
  app.use(['/api/v1','/api'], tenantResolver, apiRouter);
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
        if (['42P01','42703','42883'].includes(String(error.code))) {
          console.error('Esquema do PostgreSQL incompleto. Execute npm run db:prepare antes de servir a API.');
          return res.status(503).json({error:'O banco precisa ser preparado antes de usar o atendimento.'});
        }
        if (['ECONNREFUSED','ETIMEDOUT','ENOTFOUND','ECONNRESET','57P01','57P03','08006'].includes(String(error.code)))
          return res.status(503).json({ error: 'Banco de dados indisponível.' });
      }
    }
    console.error('Falha na API', error instanceof Error ? error.name : typeof error,
      error && typeof error === 'object' && 'code' in error ? error.code : '');
    return res.status(500).json({ error: 'Erro interno no servidor.' });
  });
  return app;
}
