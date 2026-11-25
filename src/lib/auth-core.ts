// All the account rules live here (no cookies, no redirects) so they can be tested on their own.
import bcrypt from 'bcryptjs';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { rows, exec, pool } from './db';
import { colomboStamp, parseColombo } from './time';
import { AL_BATCHES, normalizePhone, validEmail, validNic, validSlPhone } from './validation';

export type StudentRow = {
  id: number; name: string; email: string; phone: string | null; password: string;
  role: string; theme: string; otp_code: string | null; otp_expires: string | null;
};

// PHP writes $2y$ hashes, bcryptjs understands $2b$ — they are the same algorithm.
const fromPhpHash = (h: string) => h.replace(/^\$2y\$/, '$2b$');
const toPhpHash = (h: string) => h.replace(/^\$2b\$/, '$2y$');

export async function hashPassword(plain: string) {
  return toPhpHash(await bcrypt.hash(plain, 10));
}

/* ---------------- LOGIN ---------------- */
export async function checkLogin(email: string, password: string) {
  const [u] = await rows<StudentRow>("SELECT * FROM users WHERE email = ? AND role = 'student' LIMIT 1", [email]);
  if (u && (await bcrypt.compare(password, fromPhpHash(u.password)))) return u;
  return null;
}

/* ---------------- REGISTER ---------------- */
export type RegisterInput = {
  name: string; email: string; phone: string; school: string; nic: string; batch: number;
  password: string; confirm: string;
};

export async function registerStudent(i: RegisterInput): Promise<{ ok: true; userId: number } | { ok: false; error: string }> {
  const phone = normalizePhone(i.phone);
  if (!validNic(i.nic) || !AL_BATCHES.includes(i.batch)) return { ok: false, error: 'Enter a valid NIC and choose your A/L batch.' };
  if (!i.name || !i.email || !i.phone.trim() || !i.school || !i.password || !i.confirm)
    return { ok: false, error: 'Please complete all required fields.' };
  if (!validEmail(i.email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (!validSlPhone(phone))
    return { ok: false, error: 'Please enter a valid Sri Lankan mobile number (e.g. 0771234567 or +94771234567).' };
  if (i.password.length < 6) return { ok: false, error: 'Password must contain at least 6 characters.' };
  if (i.password !== i.confirm) return { ok: false, error: 'Password and confirm password do not match.' };

  const [existing] = await rows<{ email: string; phone: string | null }>(
    'SELECT email, phone FROM users WHERE email = ? OR phone = ? LIMIT 1', [i.email, phone]);
  if (existing) {
    const emailExists = existing.email.trim().toLowerCase() === i.email;
    const phoneExists = existing.phone === phone;
    if (emailExists && phoneExists) return { ok: false, error: 'An account already exists with this email address and phone number. Please log in instead.' };
    if (emailExists) return { ok: false, error: 'This email address is already registered. Please log in instead.' };
    if (phoneExists) return { ok: false, error: 'This phone number is already registered. Please use another number or log in to your account.' };
    return { ok: false, error: 'An account already exists with these details. Please log in instead.' };
  }

  const hashed = await hashPassword(i.password);
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    const [res] = await conn.query<import('mysql2').ResultSetHeader>(
      "INSERT INTO users (name, email, phone, school, location, password, role) VALUES (?, ?, ?, ?, ?, ?, 'student')",
      [i.name, i.email, phone, i.school, 'Sri Lanka', hashed]);
    const userId = res.insertId;
    await conn.query('INSERT INTO la_student_details(user_id,nic,al_batch) VALUES(?,?,?)', [userId, i.nic, i.batch]);
    await conn.commit();
    return { ok: true, userId };
  } catch (e) {
    await conn.rollback().catch(() => {});
    const err = e as { errno?: number; message?: string };
    if (err.errno === 1062) {
      const m = (err.message || '').toLowerCase();
      if (m.includes('email')) return { ok: false, error: 'This email address is already registered. Please log in instead.' };
      if (m.includes('phone')) return { ok: false, error: 'This phone number is already registered. Please use another number or log in to your account.' };
      return { ok: false, error: 'An account already exists with these details. Please log in instead.' };
    }
    throw e;
  } finally {
    conn.release();
  }
}

/* ---------------- FORGOT PASSWORD / OTP ---------------- */
export const OTP_MINUTES = 10;

export async function issueOtp(email: string):
  Promise<{ status: 'unknown' } | { status: 'cooldown' } | { status: 'issued'; otp: string; name: string; userId: number }> {
  const [u] = await rows<StudentRow>("SELECT id, name, otp_expires FROM users WHERE email = ? AND role = 'student' LIMIT 1", [email]);
  if (!u) return { status: 'unknown' };
  // Small protection against someone repeatedly pressing "send": one code per minute.
  if (u.otp_expires) {
    const issuedAt = parseColombo(u.otp_expires).getTime() - OTP_MINUTES * 60_000;
    if (Date.now() - issuedAt < 60_000) return { status: 'cooldown' };
  }
  const otp = String(randomInt(100000, 1000000));
  const expires = colomboStamp(new Date(Date.now() + OTP_MINUTES * 60_000));
  await exec('UPDATE users SET otp_code = ?, otp_expires = ? WHERE id = ?', [otp, expires, u.id]);
  return { status: 'issued', otp, name: u.name, userId: u.id };
}

export async function checkOtp(email: string, code: string): Promise<{ ok: true; userId: number } | { ok: false; reason: 'incorrect' | 'expired' }> {
  const [u] = await rows<StudentRow>("SELECT id, otp_code, otp_expires FROM users WHERE email = ? AND role = 'student' LIMIT 1", [email]);
  const a = Buffer.from(String(u?.otp_code ?? ''));
  const b = Buffer.from(code);
  if (u && a.length === b.length && a.length > 0 && timingSafeEqual(a, b)) {
    if (u.otp_expires && parseColombo(u.otp_expires).getTime() >= Date.now()) return { ok: true, userId: u.id };
    return { ok: false, reason: 'expired' };
  }
  return { ok: false, reason: 'incorrect' };
}

export async function setNewPassword(userId: number, plain: string) {
  const hashed = await hashPassword(plain);
  await exec("UPDATE users SET password = ?, otp_code = NULL, otp_expires = NULL WHERE id = ? AND role = 'student'", [hashed, userId]);
}
