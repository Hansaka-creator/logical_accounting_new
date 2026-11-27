import type { Metadata } from 'next';
import Link from 'next/link';
import AppHeader from '@/components/AppHeader';
import { dashboardSummary } from '@/lib/daily';
import { missedList } from '@/lib/missed';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');

export default async function Dashboard() {
  const user = await requireUser();
  const [d, missed] = await Promise.all([dashboardSummary(user.id), missedList(user.id)]);
  const first = user.name.trim().split(/\s+/)[0];

  return (
    <div className="shell">
      <AppHeader active="/dashboard" />

      <section className="glass hero">
        <h1>Hello, {first} 👋</h1>
        <p>Welcome back to Logical Accounting. This is the new site (test version).</p>
      </section>

      {missed.activeGrants > 0 && (
        <div className="msg ok" role="status" style={{ marginBottom: 16 }}>
          Your teacher opened {missed.activeGrants} quiz{missed.activeGrants === 1 ? '' : 'zes'} for you. <Link href="/granted">Open {missed.activeGrants === 1 ? 'it' : 'them'} →</Link>
        </div>
      )}

      <section className="glass today">
        <div>
          <div className="eyebrow">TODAY&apos;S QUIZ</div>
          {d.state === 'none' && (<><h2>No quiz available right now</h2><p>New quizzes will appear here when they are published.</p></>)}
          {d.state !== 'none' && (
            <>
              <h2>Quiz {pad(d.number)}{d.title ? ` · ${d.title}` : ''}</h2>
              <p>{d.questionCount} questions · {d.timeLimit} minutes · one attempt</p>
            </>
          )}
        </div>
        {d.state === 'available' && <Link className="btn" href={`/quiz?quiz=${d.quizId}`}>Start Quiz →</Link>}
        {d.state === 'inprogress' && <Link className="btn" href={`/quiz?quiz=${d.quizId}&start=1`}>Continue Quiz →</Link>}
        {d.state === 'done' && <Link className="btn ghost" href={`/result?quiz=${d.quizId}`}>View My Result →</Link>}
      </section>

      <section className="grid3">
        <div className="glass stat"><small>Quizzes attempted</small><strong>{d.attempts}</strong></div>
        <div className="glass stat"><small>Average score</small><strong>{d.average != null ? `${d.average}%` : '—'}</strong></div>
        <div className="glass stat"><small>Best score</small><strong>{d.best != null ? `${d.best}%` : '—'}</strong></div>
        <Link className="glass stat statlink" href="/missed"><small>Missed quizzes</small><strong>{missed.all.length}</strong></Link>
      </section>

      <section className="glass next">
        <h2>Recent results</h2>
        {d.recent.length === 0 ? <p className="muted">No quizzes attempted yet.</p> : (
          <ul>
            {d.recent.map((r) => (
              <li key={`${r.quizId}-${r.date}`}>
                <span>{r.title} <small className="muted">· {r.date}</small></span>
                <Link className="chip" href={`/result?quiz=${r.quizId}&date=${r.date}`}>{r.percent != null ? `${r.percent}%` : 'Marking…'}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="glass next">
        <h2>Coming next in the new site</h2>
        <ul>
          <li><span>Past papers, lesson practice &amp; resources</span><span className="chip">Part 3</span></li>
          <li><span>Mistakes practice, revision &amp; progress reports</span><span className="chip">Part 4</span></li>
        </ul>
      </section>
    </div>
  );
}
