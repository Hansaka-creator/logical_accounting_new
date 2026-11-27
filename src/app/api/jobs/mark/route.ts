import { timingSafeEqual } from 'node:crypto';
import { processBatch } from '@/lib/marking';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? '';
  if (secret.length < 16) return false;
  const url = new URL(req.url);
  const given = (req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? url.searchParams.get('key') ?? '').trim();
  const a = Buffer.from(given); const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called every minute by cron-job.org (or Vercel Cron): marks any waiting written answers. */
async function run(req: Request) {
  if ((process.env.CRON_SECRET ?? '').length < 16) return Response.json({ ok: false, error: 'CRON_SECRET is not set (16+ characters).' }, { status: 503 });
  if (!authorised(req)) return Response.json({ ok: false, error: 'Unauthorised' }, { status: 401 });
  const results = await processBatch(5, 50);
  return Response.json({ ok: true, results });
}

export const GET = run;
export const POST = run;
