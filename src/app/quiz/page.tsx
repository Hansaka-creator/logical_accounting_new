import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import QuizTimer from '@/components/QuizTimer';
import { assetUrl } from '@/lib/assets';
import { dqMarks, dqNumber, dqParts, dqType, type QuestionRow } from '@/lib/daily-core';
import {
  attemptCount, dailyQuestions, findOpenQuiz, freshGrant, publishedQuiz, questionsForDate, quizNumber,
  startSession, storedSession, today,
} from '@/lib/daily';
import { grantedQuizFor } from '@/lib/missed';
import { displayText, formatQuestionHtml } from '@/lib/rich';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Daily Quiz' };
export const dynamic = 'force-dynamic';

const pad = (n: number) => String(n).padStart(2, '0');
const TYPE_LABEL: Record<string, string> = { mcq: 'Multiple choice', numeric: 'Numerical answer', short_text: 'Written answer', structured: 'Structured question' };

function Card({ icon, title, children }: { icon?: string; title: string; children: ReactNode }) {
  return (
    <div className="glass quiz-empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <div className="eyebrow">DAILY QUIZ</div>
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export default async function QuizPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const t = today();
  const quizId = Number(sp.quiz) || 0;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? '') ? (sp.date as string) : t;
  const wantsStart = sp.start !== undefined;

  // A past date is a "missed quiz" that the teacher has opened for this student (no time limit).
  const isMissed = date < t;
  if (isMissed && quizId <= 0) redirect('/granted');

  const nowUnix = Math.floor(Date.now() / 1000);
  const existingRun = quizId > 0 ? await storedSession(user.id, quizId, date) : null;
  const resuming = !!existingRun && Math.floor(new Date(existingRun.expires_at.replace(' ', 'T') + '+05:30').getTime() / 1000) > nowUnix;
  const quiz = resuming ? await publishedQuiz(quizId) : isMissed ? await grantedQuizFor(user.id, quizId, date) : await findOpenQuiz(user.id, quizId, date);

  const shell = (node: ReactNode) => <main className="shell narrow">{node}</main>;

  if (!quiz) {
    return shell(
      <Card icon="✦" title="No Quiz Available">
        <p>{isMissed ? 'This quiz is not open for you. Ask your teacher to open it from the Missed Quizzes page.' : "There isn't an active Daily Quiz available for you right now. New quizzes will appear here when they are published."}</p>
        <Link className="btn" href={isMissed ? '/missed' : '/dashboard'}>{isMissed ? 'Missed Quizzes →' : 'Back to Dashboard →'}</Link>
      </Card>,
    );
  }

  const number = await quizNumber(date);
  const done = await attemptCount(user.id, quiz.id, date);
  if (done >= 1) {
    return shell(
      <Card icon="✓" title={`Quiz ${pad(number)} Completed`}>
        <p>You have already completed this quiz. Your first attempt result is saved. A new attempt will become available when a new quiz is published.</p>
        <Link className="btn" href={`/result?quiz=${quiz.id}&date=${date}`}>View My Result →</Link>
      </Card>,
    );
  }

  const current = await questionsForDate(quiz.id, date);
  if (current.length === 0) {
    return shell(
      <Card icon="⏳" title="Questions Coming Soon">
        <p>The questions for today&apos;s quiz have not been released yet. Please check back at the scheduled release time.</p>
        <Link className="btn" href="/dashboard">Back to Dashboard →</Link>
      </Card>,
    );
  }

  const run = await storedSession(user.id, quiz.id, date);
  if (run) {
    const ended = Math.floor(new Date(run.expires_at.replace(' ', 'T') + '+05:30').getTime() / 1000) <= nowUnix;
    const started = Math.floor(new Date(run.started_at.replace(' ', 'T') + '+05:30').getTime() / 1000);
    if (ended && !(await freshGrant(user.id, quiz.id, date, started))) {
      return shell(
        <Card title="Quiz Time Ended">
          <p>Your time for this quiz is over.</p>
          <Link className="btn" href="/dashboard">Back to Dashboard →</Link>
        </Card>,
      );
    }
  }

  const timeLimit = Math.max(1, Number(quiz.time_limit ?? 15));

  if (!wantsStart) {
    return shell(
      <Card icon="📝" title={`Quiz ${pad(number)}`}>
        <p><strong>One attempt per student</strong> is allowed for this quiz.</p>
        {isMissed
          ? <p>This quiz from <strong>{date}</strong> has <strong>{current.length} questions</strong>. Your teacher opened it for you, so there is <strong>no time limit</strong>. Your answers are sent when you press Submit.</p>
          : <p>This quiz contains <strong>{current.length} questions</strong> and has a time limit of <strong>{timeLimit} minutes</strong>.</p>}
        <Link className="btn" href={`/quiz?quiz=${quiz.id}&date=${date}&start=1`}>Start Quiz →</Link>
      </Card>,
    );
  }

  const questions = await dailyQuestions(user.id, quiz.id, date, current, true);
  const deadline = await startSession(user.id, quiz.id, date, timeLimit, isMissed);
  const secondsLeft = Math.max(0, deadline - Math.floor(Date.now() / 1000));

  return (
    <main className="shell narrow">
      <section className="glass quiz-top">
        <div>
          <div className="eyebrow">DAILY QUIZ</div>
          <h1>Quiz {pad(number)}</h1>
          <p>{questions.length} questions • One attempt • {isMissed ? `Missed quiz (${date}) • No time limit` : `Time limit ${timeLimit} minutes`}</p>
        </div>
        <div className="timer-box">
          {isMissed ? <><small>NO TIME LIMIT</small><strong className="timer">∞</strong></> : <><small>TIME REMAINING</small><QuizTimer seconds={secondsLeft} formId="quizForm" /></>}
        </div>
      </section>

      <form method="post" action="/quiz/submit" id="quizForm" className="quiz-form">
        <input type="hidden" name="quiz_id" value={quiz.id} />
        <input type="hidden" name="quiz_date" value={date} />
        {questions.map((x, i) => (
          <QuestionCard key={x.id} x={x} index={i} />
        ))}
        <div className="quiz-submit">
          <button type="submit" className="btn">Submit My Answers →</button>
        </div>
      </form>
    </main>
  );
}

function QuestionCard({ x, index }: { x: QuestionRow; index: number }) {
  const type = dqType(x);
  const id = x.id;
  const img = assetUrl(x.question_image);
  const marks = dqMarks(x);
  let parts: ReturnType<typeof dqParts> = [];
  try { parts = dqParts(x); } catch { /* teacher needs to fix this question */ }

  return (
    <div className="glass question-card">
      <div className="question-number">{pad(index + 1)}</div>
      {x.question ? <div className="question-stem" dangerouslySetInnerHTML={{ __html: formatQuestionHtml(x.question) }} /> : null}
      {img ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="question-image" src={img} alt="Question" /> : null}

      <div className="dqm-answer">
        <p className="dqm-meta">{TYPE_LABEL[type]} · {dqNumber(marks)} {marks === 1 ? 'mark' : 'marks'}</p>

        {type === 'structured' && parts.map((p, i) => (
          <div className="dqm-part" key={i}>
            <label htmlFor={`dqm-${id}-${i}`}>{i + 1}. {p.label} <span>({dqNumber(p.marks)} {Number(p.marks) === 1 ? 'mark' : 'marks'})</span></label>
            {p.type === 'numeric'
              ? <input id={`dqm-${id}-${i}`} type="text" inputMode="decimal" name={`q${id}[${i}]`} maxLength={120} autoComplete="off" placeholder="Enter a value" />
              : <textarea id={`dqm-${id}-${i}`} name={`q${id}[${i}]`} maxLength={6000} rows={4} placeholder="Write your answer in Sinhala, English or Singlish" />}
          </div>
        ))}

        {type === 'numeric' && (
          <>
            <label className="dqm-label" htmlFor={`dqm-${id}`}>Your answer</label>
            <input id={`dqm-${id}`} type="text" inputMode="decimal" name={`q${id}`} maxLength={120} autoComplete="off" placeholder="Enter a value, e.g. 25000 or 25,000.50" />
          </>
        )}

        {type === 'short_text' && (
          <>
            <label className="dqm-label" htmlFor={`dqm-${id}`}>Your answer</label>
            <textarea id={`dqm-${id}`} name={`q${id}`} rows={5} maxLength={12000} placeholder="Write your answer in Sinhala, English or Singlish" />
            <p className="dqm-help">Written answers are marked after you submit.</p>
          </>
        )}

        {type === 'mcq' && (
          <div className="options-grid">
            {(['a', 'b', 'c', 'd', 'e'] as const).map((o) => {
              const text = x[`option_${o}`];
              const image = assetUrl(x[`option_${o}_image`] as string | null);
              if (!text && !image) return null;
              return (
                <label className="option-label" key={o}>
                  <input required type="radio" name={`q${id}`} value={o} />
                  <span className="option-letter">{o.toUpperCase()}</span>
                  <span className="option-content">
                    {text ? <span dangerouslySetInnerHTML={{ __html: displayText(text) }} /> : null}
                    {image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={image} alt={`Option ${o.toUpperCase()}`} /> : null}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
