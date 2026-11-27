import type { Metadata } from 'next';
import Link from 'next/link';
import AppHeader from '@/components/AppHeader';
import { dqNumber } from '@/lib/daily-core';
import { historyList, missedList } from '@/lib/missed';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Quiz History' };
export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  const user = await requireUser();
  const [rows, missed] = await Promise.all([historyList(user.id), missedList(user.id)]);
  const finals = rows.filter((r) => r.percent !== null);
  const avg = finals.length ? Math.round(finals.reduce((s, r) => s + (r.percent as number), 0) / finals.length) : null;
  const best = finals.length ? Math.max(...finals.map((r) => r.percent as number)) : null;

  return (
    <div className="shell">
      <AppHeader active="/history" />
      <section className="grid3">
        <div className="glass stat"><small>Quizzes attempted</small><strong>{rows.length}</strong></div>
        <div className="glass stat"><small>Average score</small><strong>{avg != null ? `${avg}%` : '—'}</strong></div>
        <div className="glass stat"><small>Best score</small><strong>{best != null ? `${best}%` : '—'}</strong></div>
      </section>
      {missed.all.length > 0 && (
        <div className="msg error" role="status">You have {missed.all.length} missed quiz{missed.all.length === 1 ? '' : 'zes'}. <Link href="/missed">Review missed quizzes →</Link></div>
      )}
      <section className="glass page-card" style={{ marginTop: 16 }}>
        <div className="page-head"><div><div className="eyebrow">DAILY QUIZ</div><h1>Quiz History</h1></div></div>
        {rows.length === 0 ? (
          <div className="empty-list"><strong>No attempts yet</strong><p>Your quiz results will be listed here.</p></div>
        ) : (
          <ul className="rows">
            {rows.map((r) => (
              <li key={r.attemptId}>
                <div className="row-main">
                  <span className="num">Quiz {String(r.number).padStart(2, '0')}</span>
                  <span className="title">{r.title}</span>
                  <span className="muted">{r.date}</span>
                </div>
                <div className="row-end">
                  <span className="muted">{dqNumber(r.score)} / {dqNumber(r.total)}</span>
                  <Link className="chip" href={`/result?quiz=${r.quizId}&date=${r.date}`}>{r.percent != null ? `${r.percent}%` : 'Marking…'}</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
