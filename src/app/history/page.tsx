import type { Metadata } from 'next';
import Link from 'next/link';
import { attemptHistory } from '@/lib/daily';
import { dqNumber } from '@/lib/daily-core';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Quiz History' };
export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  const user = await requireUser();
  const attempts = await attemptHistory(user.id);
  return (
    <main className="shell">
      <div className="page-heading">
        <div><div className="eyebrow">YOUR PROGRESS</div><h1>Quiz history</h1><p>Your submitted daily quizzes and their latest marking status.</p></div>
        <Link className="btn ghost" href="/dashboard">Dashboard</Link>
      </div>
      {attempts.length === 0 ? <section className="glass empty-list"><h2>No submitted quizzes yet</h2><p>Your results will appear here after you finish a daily quiz.</p></section> : (
        <section className="glass next history-list">
          <ul>
            {attempts.map((a) => (
              <li key={a.attemptId}>
                <span><strong>{a.title}</strong><small className="muted"> · {a.date}</small></span>
                <Link className="chip" href={`/result?quiz=${a.quizId}&date=${a.date}`}>
                  {a.percent == null ? (a.gradingStatus === 'review' || a.gradingStatus === 'failed' ? 'Teacher review' : 'Marking…') : `${dqNumber(a.score)} / ${dqNumber(a.total)} · ${a.percent}%`}
                </Link>
              </li>
            ))}
          </ul>
          {attempts.length === 100 ? <p className="muted history-limit">Showing the latest 100 attempts.</p> : null}
        </section>
      )}
      <div className="page-footer-link"><Link href="/missed-quizzes">Check missed quizzes →</Link></div>
    </main>
  );
}
