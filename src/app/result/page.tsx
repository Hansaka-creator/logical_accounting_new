import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AppHeader from '@/components/AppHeader';
import { dqNumber } from '@/lib/daily-core';
import { getResult } from '@/lib/daily';
import { formatQuestionHtml } from '@/lib/rich';
import { plainText } from '@/lib/rich';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Quiz Result' };
export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');

export default async function ResultPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const quizId = Number(sp.quiz) || 0;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? '') ? (sp.date as string) : null;
  if (quizId <= 0) redirect('/dashboard');
  const r = await getResult(user.id, quizId, date);
  if (!r) redirect('/dashboard');

  return (
    <main className="shell narrow">
      <AppHeader />
      <div className="glass result-card">
        <div className="result-ring" style={{ ['--pct' as string]: r.pending ? 0 : r.percent }}>
          <div>
            <strong>{r.pending ? '—' : `${r.percent}%`}</strong>
            <span>Score</span>
          </div>
        </div>
        <div className="eyebrow">QUIZ {pad(r.number)} COMPLETED</div>
        <h1>{r.title}</h1>
        <div className="result-heading">{r.heading}</div>
        <p className="result-description">{r.description}</p>

        <div className="result-stats">
          <div className="result-stat"><span>Marks earned</span><strong>{dqNumber(r.score)}</strong></div>
          <div className="result-stat"><span>Maximum marks</span><strong>{dqNumber(r.total)}</strong></div>
          <div className="result-stat"><span>Attempt</span><strong>#{r.attemptNo}</strong></div>
        </div>
        <p className="result-description">
          {r.pending ? 'Marking in progress. Confirmed marks so far:' : 'You earned'}{' '}
          <strong>{dqNumber(r.score)} / {dqNumber(r.total)}</strong> marks across {r.questionCount} questions.
          {r.pending ? ' This is not a final score.' : ''}
        </p>

        {r.details.length > 0 && (
          <div className="answer-review">
            <h2>Question Review</h2>
            {r.details.map((d) => (
              <div className={`answer-row ${d.cls}`} key={d.id}>
                <div className="answer-question">
                  <strong>Question {d.index}</strong>
                  <div className="q-body" dangerouslySetInnerHTML={{ __html: formatQuestionHtml(d.question) }} />
                </div>
                <div className={`answer-status ${d.cls}`}>
                  <span>{d.badge}</span>
                  <small>
                    <b>Your answer:</b> <span className="pre">{d.studentText}</span>
                    <br />
                    <b>Correct answer:</b> <span className="pre">{plainText(d.correctText)}</span>
                  </small>
                </div>
                {d.parts.length > 0 && (
                  <ul className="part-list">
                    {d.parts.map((p, i) => (
                      <li key={i}>
                        <span>{i + 1}. {p.label}</span>
                        <em>{p.status === 'final' || p.marks != null ? `${dqNumber(p.marks ?? 0)} / ${dqNumber(p.max)}` : 'Waiting for marking'}</em>
                      </li>
                    ))}
                  </ul>
                )}
                {d.feedback ? <p className="dqm-help pre">{d.feedback}</p> : null}
                {d.explanation.trim() !== '' && (
                  <div className="answer-explanation">
                    <strong className="expl-label">Explanation</strong>
                    <div dangerouslySetInnerHTML={{ __html: formatQuestionHtml(d.explanation) }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="result-actions">
          <Link className="btn ghost" href="/dashboard">Dashboard</Link>
        </div>
        <div className="result-note">Your result has been saved to your learning progress.</div>
      </div>
    </main>
  );
}
