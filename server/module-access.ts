import type { RequestHandler } from 'express';
import { canAccessModule, type WorkspaceModule } from '../src/moduleAccess.js';
import { HttpError, requireStaff } from './auth.js';
import { one } from './db.js';

const routes: Array<[RegExp, WorkspaceModule]> = [
  [/^\/conversations(?:\/|$)/, 'inbox'],
  [/^\/workspace\/(?:contacts|wallets|tags)(?:\/|$)/, 'contacts'],
  [/^\/workspace\/tickets(?:\/|$)/, 'tickets'],
  [/^\/workspace\/calls(?:\/|$)/, 'calls'],
  [/^\/reports(?:\/|$)/, 'dashboard'],
  [/^\/(?:webhooks\/events|workspace\/webhook-events)(?:\/|$)/, 'webhook-events'],
  [/^\/(?:workspace\/)?webhooks(?:\/|$)/, 'webhooks'],
  [/^\/(?:api-keys|workspace\/api-keys|api\/docs)(?:\/|$)/, 'api-keys'],
  [/^\/(?:agents|workspace\/agents)(?:\/|$)/, 'agents'],
  [/^\/workspace\/replies(?:\/|$)/, 'replies'],
  [/^\/workspace\/automations(?:\/|$)/, 'automations'],
  [/^\/(?:campaign-dispatch|workspace\/campaigns|workspace\/campaign-dispatch)(?:\/|$)/, 'campaigns'],
  [/^\/knowledge(?:\/|$)/, 'knowledge'],
  [/^\/products(?:\/|$)/, 'catalog'],
  [/^\/ai\/(?:config|simulate|credits)(?:\/|$)/, 'ai-config'],
  [/^\/(?:integrations|channel-status)(?:\/|$)/, 'integrations'],
  [/^\/workspace\/funnels(?:\/|$)/, 'funnels'],
  [/^\/workspace\/monitor(?:\/|$)/, 'monitor'],
  [/^\/workspace\/analytics(?:\/|$)/, 'analytics'],
  [/^\/company(?:\/|$)/, 'company'],
  [/^\/billing(?:\/|$)/, 'finance'],
  [/^\/privacy(?:\/|$)/, 'privacy'],
  [/^\/audit-logs(?:\/|$)/, 'audit'],
  [/^\/(?:deliveries|auth\/staff|auth\/users|workspace\/skills)(?:\/|$)/, 'handover'],
];

export const enforceModuleAccess: RequestHandler = (req, _res, next) => {
  let path: string;
  try { path = decodeURIComponent(req.path).replace(/\/$/, ''); }
  catch { return next(new HttpError(400, 'Caminho inválido.')); }
  const read = req.method === 'GET' || req.method === 'HEAD';
  // These endpoints also serve the public webhook or shared selectors used by other modules.
  if (path === '/integrations/whatsapp/webhook' ||
    (read && (path === '/company/departments' || path === '/auth/users'))) return next();

  const module = path === '/branding' && !read ? 'company' : routes.find(([pattern]) => pattern.test(path))?.[1];
  const modules: WorkspaceModule[] = read && path === '/company/dispositions' ? ['company', 'inbox'] :
    /^\/workspace\/templates(?:\/|$)/.test(path) ? ['replies', 'campaigns'] :
    module ? [module] : [];
  if (!modules.length) return next();

  void (async () => {
    const actor = await requireStaff(req);
    const role = await one<{ permissions: Record<string, boolean> }>(
      'SELECT permissions FROM company_roles WHERE role=$1', [actor.role]);
    if (!modules.some(module => canAccessModule({ role: actor.role, permissions: role?.permissions }, module)))
      throw new HttpError(403, 'Seu perfil não possui acesso a este módulo.');
  })().then(() => next(), next);
};
