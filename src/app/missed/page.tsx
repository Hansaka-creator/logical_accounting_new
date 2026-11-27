import type { Metadata } from 'next';
import Link from 'next/link';
import { requestAttemptAction } from '@/app/missed-actions';
import AppHeader from '@/components/AppHeader';
import MissedForm from '@/components/MissedForm';
import { missedList } from '@/lib/missed';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Missed Quizzes' };
export const dynamic = 'force-dynamic';

export default async function MissedPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const filter = sp.filter === 'requested' ? 'requested' : 'all';
  const m = await missedList(user.id);
  const rows = filter === 'requested' ? m.requested : m.all;

  let flash: { text: string; type: 'ok' | 'error' } | null = null;
  if (sp.m === 'sent') {
    const n = Number(sp.n) || 1; const s = Number(sp.s) || 0;
    flash = { type: 'ok', text: (n === 1 && s === 0 ? 'Request sent. Your teacher will review it.' : `${n} request${n === 1 ? '' : 's'} sent. Your teacher will review ${n === 1 ? 'it' : 'them'}.`) + (s ? ` ${s} skipped (already pending or granted).` : '') };
  } else if (sp.m === 'dup') flash = { type: 'error', text: sp.mode === 'single' ? 'This quiz is already pending or granted.' : 'Nothing new to request. The quizzes are already pending or granted.' };
  else if (sp.m === 'none') flash = { type: 'error', text: 'Select at least one quiz to request.' };

  return (
    <div className="shell">
      <AppHeader active="/missed" />
      <section className="glass page-card">
        <div className="page-head">
          <div>
            <div className="eyebrow">DAILY QUIZ</div>
            <h1>Missed Quizzes</h1>
            <p className="muted">Quizzes from earlier days that you haven&apos;t attempted. Ask your teacher to open one for you.</p>
          </div>
          <div className="tabs">
            <Link href="/missed" className={filter === 'all' ? 'on' : ''}>All missed ({m.all.length})</Link>
            <Link href="/missed?filter=requested" className={filter === 'requested' ? 'on' : ''}>Requested ({m.requested.length})</Link>
          </div>
        </div>
        {m.activeGrants > 0 && (
          <div className="msg ok" role="status">You have {m.activeGrants} quiz{m.activeGrants === 1 ? '' : 'zes'} opened by your teacher. <Link href="/granted">Open them →</Link></div>
        )}
        {flash && <div className={`msg ${flash.type === 'ok' ? 'ok' : 'error'}`} role="status">{flash.text}</div>}
        <MissedForm rows={rows} action={requestAttemptAction} filter={filter} />
      </section>
    </div>
  );
}
