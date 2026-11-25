import type { Metadata } from 'next';
import { logoutAction } from '@/app/actions';
import Wordmark from '@/components/Wordmark';
import { rows } from '@/lib/db';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const user = await requireUser();
  const [detailRows, countRows] = await Promise.all([
    rows<{ al_batch: number | null }>('SELECT al_batch FROM la_student_details WHERE user_id = ? LIMIT 1', [user.id]),
    rows<{ n: number; best: number | null }>(
      'SELECT COUNT(*) AS n, MAX(CASE WHEN total > 0 THEN ROUND(score * 100 / total) END) AS best FROM attempts WHERE user_id = ?', [user.id]),
  ]);
  const details = detailRows[0];
  const counts = countRows[0];
  const first = user.name.trim().split(/\s+/)[0];

  return (
    <div className="shell">
      <header className="glass topbar">
        <Wordmark />
        <form action={logoutAction}><button className="btn ghost" type="submit">Log out</button></form>
      </header>

      <section className="glass hero">
        <h1>Hello, {first} 👋</h1>
        <p>You&apos;re logged in to the new Logical Accounting site (test version).</p>
      </section>

      <section className="grid3">
        <div className="glass stat"><small>Quizzes attempted</small><strong>{counts?.n ?? 0}</strong></div>
        <div className="glass stat"><small>Best quiz score</small><strong>{counts?.best != null ? `${counts.best}%` : '—'}</strong></div>
        <div className="glass stat"><small>A/L batch</small><strong>{details?.al_batch ?? '—'}</strong></div>
      </section>

      <section className="glass next">
        <h2>Coming next in the new site</h2>
        <ul>
          <li><span>Daily Quiz</span><span className="chip">Part 2</span></li>
          <li><span>Past Papers &amp; results</span><span className="chip">Part 3</span></li>
          <li><span>Tutes &amp; resources</span><span className="chip">Part 3</span></li>
          <li><span>Progress report</span><span className="chip">Part 4</span></li>
        </ul>
      </section>
    </div>
  );
}
