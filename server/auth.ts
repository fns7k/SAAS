import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { audit, one, query, transaction } from './db';
import type { User } from './types';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const userColumns = 'u.id, u.name, u.email, u.role, u.department, u.is_active AS "isActive", u.created_at AS "createdAt"';
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

const derive = promisify(scrypt);

async function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + ((await derive(password, salt, 64)) as Buffer).toString('hex');
}

export async function provisionAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (!ADMIN_EMAIL && !ADMIN_PASSWORD && !ADMIN_NAME) return;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME || ADMIN_PASSWORD.length < 12)
    throw new Error('Configure ADMIN_EMAIL, ADMIN_NAME e ADMIN_PASSWORD com pelo menos 12 caracteres.');
  await transaction(async () => {
    await query('SELECT pg_advisory_xact_lock(20261128)');
    const user = await one<User>(`INSERT INTO users AS u(name, email, password_hash, role)
      SELECT $1,$2,$3,'ADMIN' WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='ADMIN' AND is_active
        AND password_hash ~ '^[a-f0-9]{32}:[a-f0-9]{128}$')
      ON CONFLICT DO NOTHING RETURNING ${userColumns}`, [ADMIN_NAME, ADMIN_EMAIL.toLowerCase(), await passwordHash(ADMIN_PASSWORD)]);
    if (user) await audit('ADMIN_PROVISIONED', 'AUTH', user, user.id);
  });
}

const cookieOptions = () => ({ httpOnly: true, sameSite: 'strict' as const, secure: process.env.COOKIE_SECURE === 'true', path: '/' });
const sessionAge = 12 * 60 * 60 * 1000;

function sessionToken(req: Request) {
  return /(?:^|;\s*)vitazza_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}

export async function currentUser(req: Request) {
  const token = sessionToken(req);
  if (!token) return undefined;
  return one<User>(`SELECT ${userColumns}, true AS "isOnline" FROM staff_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active`, [digest(token)]);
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
  const { password_hash: stored, ...profile } = user ?? {};
  const [salt] = stored?.split(':') ?? ['0'.repeat(32)];
  const actual = Buffer.from(await passwordHash(password, salt));
  const expected = Buffer.from(stored ?? ''.padEnd(actual.length));
  if (!user || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new HttpError(401, 'E-mail ou senha inválidos.');
  const token = randomBytes(32).toString('hex');
  await transaction(async () => {
    await query('DELETE FROM staff_sessions WHERE expires_at <= now()');
    await query('INSERT INTO staff_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,$3)',
      [digest(token), user.id, new Date(Date.now() + sessionAge)]);
    await audit('USER_LOGIN_SUCCESS', 'AUTH', user, user.id);
  });
  res.cookie('vitazza_session', token, { ...cookieOptions(), maxAge: sessionAge });
  return { ...profile, isOnline: true };
}

export async function logout(req: Request, res: Response) {
  const token = sessionToken(req);
  if (token) await query('DELETE FROM staff_sessions WHERE token_hash=$1', [digest(token)]);
  res.clearCookie('vitazza_session', cookieOptions());
}

export { passwordHash };
