import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.js';
import { checkEnvironment, startupMessage } from '../server/environment.js';

const app = createApp();

export default function dispatch(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control','private, no-store');
  const url = URL.parse(req.url || '/', 'http://internal.invalid');
  if (!url) {
    res.statusCode = 400;
    res.end();
    return;
  }
  if (url.pathname === '/api/dispatch') {
    const paths = url.searchParams.getAll('__route');
    if (paths.length !== 1 || !/^\/?[A-Za-z0-9_%.-]+(?:\/[A-Za-z0-9_%.-]+)*\/?$/.test(paths[0])) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Rota não encontrada.' }));
      return;
    }
    url.searchParams.delete('__route');
    const params = url.searchParams.toString();
    req.url = '/api/' + paths[0].replace(/^\//,'') + (params ? '?' + params : '');
  }
  try {
    checkEnvironment();
  } catch (error) {
    console.error(startupMessage(error));
    res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:'Atendimento indisponível. Confira a configuração do servidor.'}));
    return;
  }
  app(req,res);
}
