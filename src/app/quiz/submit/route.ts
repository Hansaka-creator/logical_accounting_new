import { after, NextResponse } from 'next/server';
import { processBatch } from '@/lib/marking';
import { getUser } from '@/lib/session';
import { submitDaily } from '@/lib/daily';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

function page(status: number, title: string, message: string, href: string, linkText: string) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef4ff;font-family:system-ui,Segoe UI,Arial,sans-serif;color:#0f1f38}
.c{max-width:520px;margin:24px;padding:34px;text-align:center;background:#fff;border:1px solid #dbe5f5;border-radius:20px;box-shadow:0 20px 50px -20px rgba(30,90,158,.35)}
h2{margin:0 0 10px}p{color:#5b6b86;line-height:1.6}a{display:inline-block;margin-top:14px;padding:12px 22px;background:#1e5a9e;color:#fff;text-decoration:none;border-radius:12px;font-weight:700}</style></head>
<body><div class="c"><h2>${esc(title)}</h2><p>${esc(message)}</p><a href="${esc(href)}">${esc(linkText)}</a></div></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' } });
}

export async function POST(req: Request) {
  // Only accept forms sent from this website itself.
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (origin && host && new URL(origin).host !== host) {
    return page(403, 'Form expired', 'Your quiz form has expired. Return to the quiz page and try again.', '/quiz', 'Back to the quiz');
  }

  const user = await getUser();
  if (!user) return NextResponse.redirect(new URL('/login', req.url), 303);

  const form = await req.formData();
  const quizId = Number(form.get('quiz_id')) || 0;
  const raw = String(form.get('quiz_date') ?? '');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Colombo' }).slice(0, 10);
  if (quizId <= 0) return page(400, 'Invalid submission', 'Invalid quiz submission.', '/dashboard', 'Back to Dashboard');

  const result = await submitDaily(user.id, quizId, date, form, Math.floor(Date.now() / 1000));
  if (!result.ok) return page(result.status, result.title, result.message, result.linkHref, result.linkText);

  // Start marking the written answers right away (the every-minute job is the safety net).
  if ((process.env.GEMINI_API_KEY ?? '').trim()) {
    after(async () => {
      try { await processBatch(2, 45); } catch (e) { console.error('Marking after submit failed', e); }
    });
  }
  return NextResponse.redirect(new URL(`/result?quiz=${quizId}&date=${date}`, req.url), 303);
}
