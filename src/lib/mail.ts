import nodemailer from 'nodemailer';
import { exec } from './db';

type MailInput = { to: string; name?: string; subject: string; html: string; event?: string };
type MailResult = { ok: boolean; error?: string };

async function logMail(to: string, subject: string, event: string, status: string, error?: string) {
  try {
    await exec(
      'INSERT INTO mail_log(recipient,subject,event_type,status,error_message) VALUES(?,?,?,?,?)',
      [to, subject, event, status, error ?? null],
    );
  } catch {
    // logging must never break the flow (same as the old site)
  }
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function wrap(subject: string, body: string) {
  const site = (process.env.SITE_URL || '').replace(/\/$/, '');
  const reply = process.env.MAIL_REPLY_TO || '';
  return `<!doctype html><html><body style="margin:0;background:#eef3fb;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#172033">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #dbe5f5">
<div style="background:#1e5a9e;color:#fff;padding:18px 24px;font-size:20px;font-weight:700">Logical <span style="color:#9cc4ff">Accounting</span></div>
<div style="padding:24px;line-height:1.6">${body}</div>
<div style="padding:14px 24px;background:#f6f9fe;color:#667085;font-size:12px">
${esc(subject)}${site ? ` &middot; <a href="${site}" style="color:#1e5a9e">${esc(site.replace(/^https?:\/\//, ''))}</a>` : ''}${reply ? `<br>Questions? Reply to this email or write to ${esc(reply)}` : ''}
</div></div></body></html>`;
}

export async function sendMail({ to, name = '', subject, html, event = 'general' }: MailInput): Promise<MailResult> {
  // Safety switch: the test site never sends email unless you turn this on on purpose.
  if (process.env.MAIL_ENABLED !== 'true') {
    await logMail(to, subject, event, 'skipped', 'Email is switched off on this site (MAIL_ENABLED is not true)');
    return { ok: false, error: 'Email is switched off on this site' };
  }
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM_EMAIL, MAIL_FROM_NAME, MAIL_REPLY_TO } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_FROM_EMAIL) {
    await logMail(to, subject, event, 'failed', 'SMTP settings are missing');
    return { ok: false, error: 'SMTP settings are missing' };
  }
  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 465),
      secure: process.env.SMTP_SECURE !== 'false',
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    await transporter.sendMail({
      from: { name: MAIL_FROM_NAME || 'Logical Accounting', address: MAIL_FROM_EMAIL },
      replyTo: MAIL_REPLY_TO || undefined,
      to: name ? { name, address: to } : to,
      subject,
      html: wrap(subject, html),
    });
    await logMail(to, subject, event, 'sent');
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Unknown mail error';
    await logMail(to, subject, event, 'failed', msg);
    return { ok: false, error: msg };
  }
}

export function otpEmailHtml(otp: string) {
  return `<h2 style="margin:0 0 12px">Password Reset Request</h2>
<p>We received a request to reset your Logical Accounting account password.</p>
<p>Your verification code is:</p>
<div style="background:#edf3ff;border:1px solid #b9d1fb;border-radius:12px;padding:18px;text-align:center;color:#153e88;font-size:30px;font-weight:bold;letter-spacing:8px;margin:20px 0">${otp}</div>
<p>This code will expire in <strong>10 minutes</strong>.</p>
<p>If you did not request a password reset, you can safely ignore this email.</p>`;
}

export function welcomeEmailHtml(name: string) {
  const url = (process.env.SITE_URL || '').replace(/\/$/, '') + '/login';
  return `<h2 style="margin:0 0 12px">Welcome to Logical Accounting</h2>
<p>Hello ${esc(name)},</p>
<p>Your student account has been created. You can now log in, complete Daily Quizzes, download tutes and past papers, and track your progress.</p>
<p><a href="${url}" style="display:inline-block;padding:12px 18px;background:#1e5a9e;color:#fff;text-decoration:none;border-radius:8px;font-weight:700">Log in to your account</a></p>`;
}
