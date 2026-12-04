import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { audit, one, query, transaction, vitazzaTenantId, withTenant } from './db.js';
import type { User } from './types.js';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const userColumns = 'u.id, u.name, u.email, u.role, u.department, u.department_scoped AS "departmentScoped", u.is_active AS "isActive", u.created_at AS "createdAt"';
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
function staffDigest(token: string) {
  const secret = process.env.SESSION_SECRET;
  return secret ? createHmac('sha256',secret).update(token).digest('hex') : digest(token);
}

const derive = promisify(scrypt);

async function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + ((await derive(password, salt, 64)) as Buffer).toString('hex');
}

export async function provisionAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (!ADMIN_EMAIL && !ADMIN_PASSWORD && !ADMIN_NAME) return;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME || ADMIN_PASSWORD.length < 12)
    throw new Error('Configure ADMIN_EMAIL, ADMIN_NAME e ADMIN_PASSWORD com pelo menos 12 caracteres.');
  await withTenant(vitazzaTenantId, () => transaction(async () => {
    await query('SELECT pg_advisory_xact_lock(20261128)');
    const user = await one<User>(`INSERT INTO users AS u(name, email, password_hash, role)
      SELECT $1,$2,$3,'ADMIN' WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='ADMIN' AND is_active
        AND password_hash ~ '^[a-f0-9]{32}:[a-f0-9]{128}$')
      ON CONFLICT DO NOTHING RETURNING ${userColumns}`, [ADMIN_NAME, ADMIN_EMAIL.toLowerCase(), await passwordHash(ADMIN_PASSWORD)]);
    if (user) await audit('ADMIN_PROVISIONED', 'AUTH', user, user.id);
  }));
}

const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax' as const, secure: process.env.COOKIE_SECURE === 'true', path: '/' });
const sessionAge = 12 * 60 * 60 * 1000;

export function cookieToken(req: Request, name: string) {
  const prefix = name + '=';
  const item = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix));
  const value = item?.slice(prefix.length);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}
const sessionToken = (req: Request) => cookieToken(req,'vitazza_session');

const requestUsers = new WeakMap<Request, Promise<User | undefined>>();

export function currentUser(req: Request) {
  const existing = requestUsers.get(req);
  if (existing) return existing;
  const user = loadCurrentUser(req);
  requestUsers.set(req, user);
  return user;
}

async function loadCurrentUser(req: Request) {
  const token = sessionToken(req);
  if (!token) return undefined;
  const hash = staffDigest(token);
  const result = await one<User & { refreshPresence:boolean }>(`SELECT ${userColumns}, true AS "isOnline",
    (s.last_seen_at IS NULL OR s.last_seen_at < now()-interval '1 minute') AS "refreshPresence"
    FROM staff_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active`, [hash]);
  if (!result) return undefined;
  const { refreshPresence, ...user } = result;
  if (refreshPresence) await query(`UPDATE staff_sessions SET last_seen_at=now() WHERE token_hash=$1
    AND (last_seen_at IS NULL OR last_seen_at < now()-interval '1 minute')`, [hash]);
  return user;
}

export async function requireStaff(req: Request, roles?: User['role'][]) {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, 'Entre com sua conta da equipe.');
  if (roles && !roles.includes(user.role)) throw new HttpError(403, 'Ação restrita ao perfil autorizado.');
  return user;
}

export async function login(email: string, password: string, res: Response) {
  const user = await one<User & { password_hash: string }>(`SELECT ${userColumns}, password_hash FROM users u
    WHERE lower(email)=$1 AND is_active`, [email.toLowerCase()]);
  const stored = user?.password_hash;
  const [salt] = stored?.split(':') ?? ['0'.repeat(32)];
  const actual = Buffer.from(await passwordHash(password, salt));
  const expected = Buffer.from(stored ?? ''.padEnd(actual.length));
  if (!user || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new HttpError(401, 'E-mail ou senha inválidos.');
  const {password_hash: _hash,...profile} = user;
  const token = randomBytes(32).toString('hex');
  await transaction(async () => {
    await query('DELETE FROM staff_sessions WHERE expires_at <= now()');
    await query('INSERT INTO staff_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,$3)',
      [staffDigest(token), user.id, new Date(Date.now() + sessionAge)]);
    await audit('USER_LOGIN_SUCCESS', 'AUTH', user, user.id);
  });
  res.cookie('vitazza_session', token, { ...cookieOptions(), maxAge: sessionAge });
  return { ...profile, isOnline: true };
}

export async function logout(req: Request, res: Response) {
  const token = sessionToken(req);
  if (token) await query('DELETE FROM staff_sessions WHERE token_hash=$1', [staffDigest(token)]);
  res.clearCookie('vitazza_session', cookieOptions());
}

export { passwordHash };
