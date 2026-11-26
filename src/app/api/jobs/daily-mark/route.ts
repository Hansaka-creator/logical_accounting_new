import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { processDailyMarkJobs } from '@/lib/daily-marking';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function authorized(req: Request) {
  const expected = process.env.MARK_JOB_SECRET;
  const provided = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store' } });
  try {
    const result = await processDailyMarkJobs(1);
    return NextResponse.json({ ok: true, ...result }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('Scheduled daily marking failed', error);
    return NextResponse.json({ ok: false, error: 'Marking job could not run.' }, { status: 500, headers: { 'cache-control': 'no-store' } });
  }
}

export const POST = run;
export const GET = run;
