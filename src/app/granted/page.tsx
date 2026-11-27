import type { Metadata } from 'next';
import Link from 'next/link';
import AppHeader from '@/components/AppHeader';
import { grantedList } from '@/lib/missed';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Granted Quizzes' };
export const dynamic = 'force-dynamic';

export default async function GrantedPage() {
  const user = await requireUser();
  const grants = await grantedList(user.id);
  return (
    <div className="shell">
      <AppHeader active="/granted" />
      <section className="glass page-card">
        <div className="page-head">
          <div>
            <div className="eyebrow">DAILY QUIZ</div>
            <h1>Granted Quizzes</h1>
            <p className="muted">Quizzes your teacher has opened for you. There is no time limit — take it when you are ready and press Submit to finish.</p>
          </div>
        </div>
        {grants.length === 0 ? (
          <div className="empty-list">
            <strong>No granted quizzes</strong>
            <p>When your teacher approves a missed quiz, it will appear here. You can request one from <Link href="/missed">Missed Quizzes</Link>.</p>
          </div>
        ) : (
          <ul className="rows">
            {grants.map((g) => (
              <li key={g.requestId}>
                <div className="row-main">
                  <span className="num">Quiz {String(g.number).padStart(2, '0')}</span>
                  <span className="title">{g.title}</span>
                  <span className="muted">{g.date}</span>
                </div>
                <div className="row-end">
                  <Link className="btn small" href={`/quiz?quiz=${g.quizId}&date=${g.date}`}>Start →</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
