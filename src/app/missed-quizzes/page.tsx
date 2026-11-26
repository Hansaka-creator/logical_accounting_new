import type { Metadata } from 'next';
import Link from 'next/link';
import { missedQuizzes } from '@/lib/daily';
import { requireUser } from '@/lib/session';
import { requestMissedQuizAction } from './actions';

export const metadata: Metadata = { title: 'Missed Quizzes' };
export const dynamic = 'force-dynamic';

export default async function MissedQuizzesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const [items, sp] = await Promise.all([missedQuizzes(user.id), searchParams]);
  return (
    <main className="shell">
      <div className="page-heading">
        <div><div className="eyebrow">DAILY QUIZZES</div><h1>Missed quizzes</h1>
          <p>Request access to a missed quiz. If your teacher approves it, you can take it at your own pace until you submit.</p>
        </div>
        <Link className="btn ghost" href="/dashboard">Dashboard</Link>
      </div>
      {sp.notice ? <div className="glass notice-card" role="status">{sp.notice}</div> : null}
      {items.length === 0 ? <section className="glass empty-list"><h2>You&apos;re all caught up</h2><p>There are no missed daily quizzes waiting for you.</p></section> : (
        <div className="request-list">
          {items.map((q) => (
            <article className="glass request-card" key={`${q.quizId}-${q.quizDate}`}>
              <div className="request-info">
                <span className="chip">Quiz {String(q.number).padStart(2, '0')}</span>
                <h2>{q.title}</h2>
                <p>{q.quizDate} · {q.questionCount} questions</p>
                {q.requestStatus === 'pending' ? <p className="request-status pending">Request sent{q.requestedAt ? ` · ${q.requestedAt}` : ''}</p> : null}
                {q.requestStatus === 'rejected' ? <p className="request-status rejected">Request declined{q.adminNote ? ` · ${q.adminNote}` : ''}</p> : null}
                {q.requestStatus === 'granted' ? <p className="request-status granted">Approved · access stays open until you submit{q.adminNote ? ` · ${q.adminNote}` : ''}</p> : null}
              </div>
              {q.requestStatus === 'granted' ? (
                <Link className="btn" href={`/quiz?quiz=${q.quizId}&date=${q.quizDate}`}>Start quiz →</Link>
              ) : q.requestStatus === 'pending' ? (
                <span className="chip">Waiting for approval</span>
              ) : (
                <form action={requestMissedQuizAction}>
                  <input type="hidden" name="quiz_id" value={q.quizId} />
                  <input type="hidden" name="quiz_date" value={q.quizDate} />
                  <button className="btn" type="submit">Request an attempt</button>
                </form>
              )}
            </article>
          ))}
        </div>
      )}
      <div className="page-footer-link"><Link href="/history">View quiz history →</Link></div>
    </main>
  );
}
