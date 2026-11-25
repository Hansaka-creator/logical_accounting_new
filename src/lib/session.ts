import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export type SessionUser = { id: number; name: string; email: string; theme: string };
export type Flow = { email?: string; failed?: number; verifiedUserId?: number };
export type Lock = { count: number; at: number };

const SESSION_SECONDS = 60 * 60 * 24 * 7;
const FLOW_SECONDS = 60 * 30;
const LOCK_SECONDS = 60 * 10;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET is missing or too short (use 32+ characters).');
  return new TextEncoder().encode(s);
}

const base = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};

async function put(name: string, payload: Record<string, unknown>, seconds: number) {
  const token = await new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${seconds}s`).sign(secret());
  (await cookies()).set(name, token, { ...base, maxAge: seconds });
}

async function get<T>(name: string): Promise<T | null> {
  const v = (await cookies()).get(name)?.value;
  if (!v) return null;
  try {
    const { payload } = await jwtVerify(v, secret());
    return payload as unknown as T;
  } catch {
    return null;
  }
}

async function drop(name: string) {
  (await cookies()).delete(name);
}

/* logged-in student */
export const createSession = (u: SessionUser) => put('la_session', { ...u }, SESSION_SECONDS);
export const destroySession = () => drop('la_session');
export const getUser = () => get<SessionUser>('la_session');
export async function requireUser(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect('/login');
  return u;
}

/* password-reset steps (email -> code -> new password) */
export const getFlow = () => get<Flow>('la_flow');
export const setFlow = (f: Flow) => put('la_flow', { ...f }, FLOW_SECONDS);
export const clearFlow = () => drop('la_flow');

/* wrong-password counter (5 wrong tries = wait 10 minutes) */
export const getLock = () => get<Lock>('la_lock');
export const setLock = (l: Lock) => put('la_lock', { ...l }, LOCK_SECONDS);
export const clearLock = () => drop('la_lock');
