'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import type { FormState } from '@/lib/types';
import { checkLogin, checkOtp, issueOtp, registerStudent, setNewPassword } from '@/lib/auth-core';
import { otpEmailHtml, sendMail, welcomeEmailHtml } from '@/lib/mail';
import {
  clearFlow, clearLock, createSession, destroySession, getFlow, getLock, setFlow, setLock,
} from '@/lib/session';
import { validEmail } from '@/lib/validation';

const text = (f: FormData, k: string) => String(f.get(k) ?? '');

/* ---------- LOG IN ---------- */
export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim().toLowerCase();
  const password = text(form, 'password');
  const values = { email };

  if (!email || !password) return { error: 'Please enter your email and password.', values };

  const lock = await getLock();
  if (lock && lock.count >= 5 && Date.now() - lock.at < 10 * 60_000) {
    const mins = Math.max(1, Math.ceil((10 * 60_000 - (Date.now() - lock.at)) / 60_000));
    return { error: `Too many failed attempts. Please wait ${mins} minute${mins === 1 ? '' : 's'} and try again.`, values };
  }

  const user = await checkLogin(email, password);
  if (!user) {
    const count = lock && Date.now() - lock.at < 10 * 60_000 ? lock.count + 1 : 1;
    await setLock({ count, at: Date.now() });
    return { error: 'Invalid email or password.', values };
  }

  await clearLock();
  await createSession({ id: user.id, name: user.name, email: user.email, theme: user.theme });
  redirect('/dashboard');
}

/* ---------- CREATE ACCOUNT ---------- */
export async function registerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const values = {
    name: text(form, 'name').trim(),
    email: text(form, 'email').trim().toLowerCase(),
    phone: text(form, 'phone').trim(),
    school: text(form, 'school').trim(),
    nic: text(form, 'nic').trim().toUpperCase(),
    al_batch: text(form, 'al_batch'),
  };
  const result = await registerStudent({
    ...values,
    batch: Number(values.al_batch) || 0,
    password: text(form, 'password'),
    confirm: text(form, 'password_confirmation'),
  });
  if (!result.ok) return { error: result.error, values };

  // Welcome email is sent after the page has already moved on, so students never wait for it.
  after(async () => {
    try {
      await sendMail({ to: values.email, name: values.name, subject: 'Welcome to Logical Accounting', html: welcomeEmailHtml(values.name), event: 'welcome' });
    } catch (e) {
      console.error('Welcome email error', e);
    }
  });
  redirect('/login?notice=registered');
}

/* ---------- FORGOT PASSWORD: send the 6-digit code ---------- */
export async function forgotAction(_prev: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email').trim().toLowerCase();
  const values = { email };
  if (!email) return { error: 'Please enter your email address.', values };
  if (!validEmail(email)) return { error: 'Please enter a valid email address.', values };

  const r = await issueOtp(email);
  if (r.status === 'unknown') return { success: 'If an account exists with that email, an OTP has been sent.', values };
  if (r.status === 'cooldown') return { error: 'A code was just sent. Please wait a minute before asking for another one.', values };

  const mail = await sendMail({
    to: email, name: r.name, subject: 'Your Password Reset OTP - Logical Accounting', html: otpEmailHtml(r.otp), event: 'password_reset',
  });
  if (!mail.ok) return { error: 'We could not send the OTP email right now. Please try again later.', values };

  await setFlow({ email, failed: 0 });
  redirect('/verify-otp');
}

/* ---------- VERIFY THE CODE ---------- */
export async function verifyOtpAction(_prev: FormState, form: FormData): Promise<FormState> {
  const flow = await getFlow();
  if (!flow?.email) redirect('/forgot-password');

  const code = text(form, 'otp').trim();
  if (!/^\d{6}$/.test(code)) return { error: 'Please enter the 6-digit verification code.' };
  const failed = flow.failed ?? 0;
  if (failed >= 5) return { error: 'Too many incorrect attempts. Please request a new code.' };

  const r = await checkOtp(flow.email, code);
  if (r.ok) {
    await setFlow({ email: flow.email, failed: 0, verifiedUserId: r.userId });
    redirect('/reset-password');
  }
  if (r.reason === 'expired') return { error: 'This verification code has expired. Please request a new one.' };
  await setFlow({ email: flow.email, failed: failed + 1 });
  return { error: 'The verification code is incorrect. Please check your email and try again.' };
}

/* ---------- SET A NEW PASSWORD ---------- */
export async function resetPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const flow = await getFlow();
  if (!flow?.verifiedUserId) redirect('/forgot-password');

  const p1 = text(form, 'password');
  const p2 = text(form, 'confirm_password');
  if (p1.length < 6) return { error: 'Password must be at least 6 characters long.' };
  if (p1 !== p2) return { error: 'Passwords do not match. Please try again.' };

  await setNewPassword(flow.verifiedUserId, p1);
  await clearFlow();
  redirect('/login?notice=reset');
}

/* ---------- LOG OUT ---------- */
export async function logoutAction() {
  await destroySession();
  redirect('/login');
}
