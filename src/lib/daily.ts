// Daily quiz database logic (ported from quiz.php, submit_quiz.php, result.php and daily_quiz_window.php).
import { rows, exec, withTx, txRows, type Tx } from './db';
import { colomboStamp, parseColombo } from './time';
import {
  AnswerError, dqAnswerText, dqGrade, dqMarks, dqModelText, dqNumber, dqReadAnswer, dqType, isFullMarks,
  type Grade, type QuestionRow,
} from './daily-core';

export const SUBMISSION_GRACE_SECONDS = 10;

export const today = () => colomboStamp().slice(0, 10);
export const nowStr = () => colomboStamp();
const unix = (stamp: string) => Math.floor(parseColombo(stamp).getTime() / 1000);

export type QuizRow = {
  id: number; title: string; publish_date: string; expires_at: string; time_limit: number | null; status: string;
};

/* ---------------- which quiz can this student open? ---------------- */

/** Published quiz with questions for `date`, open right now (or extended for this student). */
export async function findOpenQuiz(uid: number, quizId: number, date: string): Promise<QuizRow | null> {
  const [q] = await rows<QuizRow>(
    `SELECT q.* FROM quizzes q
     LEFT JOIN quiz_access qa ON qa.quiz_id = q.id AND qa.user_id = ?
     WHERE q.status = 'published'
       AND (? = 0 OR q.id = ?)
       AND EXISTS (SELECT 1 FROM questions qu WHERE qu.quiz_id = q.id AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) = ?)
       AND DATE(q.publish_date) <= ?
       AND (
         CAST(? AS DATETIME) <= LEAST(q.expires_at, CAST(CONCAT(?, ' 23:59:59') AS DATETIME))
         OR qa.available_until >= CAST(? AS DATETIME)
         OR EXISTS (
           SELECT 1 FROM quiz_attempt_requests r
           WHERE r.quiz_id = q.id AND r.user_id = ? AND DATE(r.quiz_date) = DATE(?) AND r.status = 'granted'
             AND NOT EXISTS (
               SELECT 1 FROM attempts a WHERE a.user_id = r.user_id AND a.quiz_id = r.quiz_id
                 AND DATE(COALESCE(a.attempt_date, a.created_at)) = DATE(r.quiz_date)
             )
         )
       )
     ORDER BY q.id DESC LIMIT 1`,
    [uid, quizId, quizId, date, today(), nowStr(), date, nowStr(), uid, date],
  );
  return q ?? null;
}

/** A missed quiz grant remains valid until the student submits an attempt. */
export async function hasUntimedGrant(uid: number, quizId: number, date: string): Promise<boolean> {
  if (date >= today()) return false;
  const [r] = await rows<{ id: number }>(
    `SELECT r.id FROM quiz_attempt_requests r
     WHERE r.user_id = ? AND r.quiz_id = ? AND DATE(r.quiz_date) = DATE(?) AND r.status = 'granted'
       AND NOT EXISTS (
         SELECT 1 FROM attempts a WHERE a.user_id = r.user_id AND a.quiz_id = r.quiz_id
           AND DATE(COALESCE(a.attempt_date, a.created_at)) = DATE(r.quiz_date)
       )
     ORDER BY r.id DESC LIMIT 1`, [uid, quizId, date]);
  return !!r;
}

export async function publishedQuiz(quizId: number): Promise<QuizRow | null> {
  const [q] = await rows<QuizRow>("SELECT * FROM quizzes WHERE id = ? AND status = 'published'", [quizId]);
  return q ?? null;
}

/* ---------------- questions & snapshots ---------------- */

export async function questionsForDate(quizId: number, date: string): Promise<QuestionRow[]> {
  return rows<QuestionRow>(
    `SELECT questions.* FROM questions JOIN quizzes quiz ON quiz.id = questions.quiz_id
     WHERE questions.quiz_id = ?
       AND ((questions.scheduled_date IS NULL AND DATE(quiz.publish_date) = ?) OR DATE(questions.scheduled_date) = ?)
     ORDER BY questions.id ASC`,
    [quizId, date, date],
  );
}

export async function snapshotGet(key: string): Promise<QuestionRow[] | null> {
  const [r] = await rows<{ payload: string }>('SELECT payload FROM la_question_snapshots WHERE snapshot_key = ?', [key]);
  return r ? (JSON.parse(r.payload) as QuestionRow[]) : null;
}

async function snapshotPut(conn: Tx, key: string, data: QuestionRow[]) {
  await conn.query('INSERT IGNORE INTO la_question_snapshots (snapshot_key, payload) VALUES (?, ?)', [key, JSON.stringify(data)]);
}

/** The student's own copy of today's questions, frozen when they start (so later edits can't change a running quiz). */
export async function dailyQuestions(uid: number, quizId: number, date: string, fallback: QuestionRow[], start = false): Promise<QuestionRow[]> {
  const key = `daily_run:${uid}:${quizId}:${date}`;
  const existing = await snapshotGet(key);
  if (existing !== null || !start) return existing ?? fallback;
  return withTx(async (conn) => {
    const [lock] = await txRows<{ publish_date: string }>(conn, 'SELECT publish_date FROM quizzes WHERE id = ? FOR UPDATE', [quizId]);
    const publishDate = String(lock?.publish_date ?? '').slice(0, 10);
    const all = await txRows<QuestionRow>(conn, 'SELECT * FROM questions WHERE quiz_id = ? ORDER BY id', [quizId]);
    const mine = all.filter((r) => String(r.scheduled_date ?? publishDate).slice(0, 10) === date);
    await snapshotPut(conn, key, mine);
    const [saved] = await txRows<{ payload: string }>(conn, 'SELECT payload FROM la_question_snapshots WHERE snapshot_key = ?', [key]);
    return saved ? (JSON.parse(saved.payload) as QuestionRow[]) : mine;
  });
}

export async function attemptCount(uid: number, quizId: number, date: string): Promise<number> {
  const [r] = await rows<{ n: number }>(
    'SELECT COUNT(id) AS n FROM attempts WHERE user_id = ? AND quiz_id = ? AND DATE(COALESCE(attempt_date, created_at)) = ?',
    [uid, quizId, date],
  );
  return Number(r?.n ?? 0);
}

export async function quizNumber(date: string): Promise<number> {
  const [r] = await rows<{ n: number }>(
    `SELECT COUNT(DISTINCT DATE(COALESCE(qu.scheduled_date, q.publish_date))) AS n
     FROM questions qu INNER JOIN quizzes q ON q.id = qu.quiz_id
     WHERE DATE(COALESCE(qu.scheduled_date, q.publish_date)) IS NOT NULL
       AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) <= ?`,
    [date],
  );
  return Math.max(1, Number(r?.n ?? 0));
}

/* ---------------- student history & missed quizzes ---------------- */

export type AttemptHistoryRow = {
  attemptId: number; quizId: number; date: string; title: string; score: number; total: number;
  percent: number | null; gradingStatus: string;
};

export async function attemptHistory(uid: number): Promise<AttemptHistoryRow[]> {
  const data = await rows<{
    id: number; quiz_id: number; date: string; title: string; earned_marks: string | null; possible_marks: string | null;
    score: number; total: number; grading_status: string | null;
  }>(
    `SELECT a.id, a.quiz_id, COALESCE(a.attempt_date, DATE(a.created_at)) AS date, q.title,
            a.earned_marks, a.possible_marks, a.score, a.total, a.grading_status
     FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
     WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 100`, [uid]);
  return data.map((a) => {
    const score = Number(a.earned_marks ?? a.score);
    const total = Number(a.possible_marks ?? a.total);
    const status = String(a.grading_status ?? 'final');
    return { attemptId: a.id, quizId: a.quiz_id, date: String(a.date).slice(0, 10), title: a.title, score, total,
      percent: status === 'final' && total > 0 ? Math.round(score * 100 / total) : null, gradingStatus: status };
  });
}

export type MissedQuizRow = {
  quizId: number; quizDate: string; title: string; questionCount: number; number: number;
  requestStatus: 'pending' | 'granted' | 'rejected' | null; requestedAt: string | null; adminNote: string | null;
};

export async function missedQuizzes(uid: number): Promise<MissedQuizRow[]> {
  const data = await rows<{
    quiz_id: number; quiz_date: string; title: string; question_count: number; quiz_number: number;
    request_status: string | null; requested_at: string | null; admin_note: string | null;
  }>(
    `SELECT q.id AS quiz_id, DATE(COALESCE(qu.scheduled_date, q.publish_date)) AS quiz_date, q.title,
            COUNT(*) AS question_count,
            (SELECT COUNT(DISTINCT DATE(COALESCE(q2.scheduled_date, q2.publish_date)))
             FROM questions q2 JOIN quizzes qx ON qx.id = q2.quiz_id
             WHERE qx.status = 'published'
               AND DATE(COALESCE(q2.scheduled_date, qx.publish_date)) <= DATE(COALESCE(qu.scheduled_date, q.publish_date))) AS quiz_number,
            r.status AS request_status, r.requested_at, r.admin_note
     FROM questions qu JOIN quizzes q ON q.id = qu.quiz_id
     LEFT JOIN quiz_attempt_requests r ON r.id = (
       SELECT MAX(r2.id) FROM quiz_attempt_requests r2
       WHERE r2.user_id = ? AND r2.quiz_id = q.id
         AND DATE(r2.quiz_date) = DATE(COALESCE(qu.scheduled_date, q.publish_date))
     )
     WHERE q.status = 'published'
       AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) < ?
       AND NOT EXISTS (
         SELECT 1 FROM attempts a WHERE a.user_id = ? AND a.quiz_id = q.id
           AND DATE(COALESCE(a.attempt_date, a.created_at)) = DATE(COALESCE(qu.scheduled_date, q.publish_date))
       )
     GROUP BY q.id, q.title, DATE(COALESCE(qu.scheduled_date, q.publish_date)), r.status, r.requested_at, r.admin_note
     ORDER BY quiz_date DESC, q.id DESC LIMIT 100`, [uid, today(), uid]);
  return data.map((r) => ({ quizId: r.quiz_id, quizDate: String(r.quiz_date).slice(0, 10), title: r.title,
    questionCount: Number(r.question_count), number: Number(r.quiz_number),
    requestStatus: (r.request_status === 'pending' || r.request_status === 'granted' || r.request_status === 'rejected') ? r.request_status : null,
    requestedAt: r.requested_at, adminNote: r.admin_note }));
}

export async function requestMissedAttempt(uid: number, quizId: number, date: string): Promise<'requested' | 'pending' | 'granted' | 'attempted' | 'invalid'> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today() || quizId <= 0) return 'invalid';
  return withTx(async (conn) => {
    const locked = await txRows<{ id: number }>(conn, 'SELECT id FROM users WHERE id = ? FOR UPDATE', [uid]);
    if (!locked.length) return 'invalid';
    const questions = await txRows<{ id: number }>(conn,
      `SELECT qu.id FROM questions qu JOIN quizzes q ON q.id = qu.quiz_id
       WHERE q.id = ? AND q.status = 'published' AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) = ? LIMIT 1`, [quizId, date]);
    if (!questions.length) return 'invalid';
    const attempted = await txRows<{ id: number }>(conn,
      'SELECT id FROM attempts WHERE user_id = ? AND quiz_id = ? AND DATE(COALESCE(attempt_date, created_at)) = ? LIMIT 1', [uid, quizId, date]);
    if (attempted.length) return 'attempted';
    const prior = await txRows<{ status: string }>(conn,
      'SELECT status FROM quiz_attempt_requests WHERE user_id = ? AND quiz_id = ? AND DATE(quiz_date) = ? ORDER BY id DESC LIMIT 1', [uid, quizId, date]);
    if (prior[0]?.status === 'pending') return 'pending';
    if (prior[0]?.status === 'granted') return 'granted';
    await conn.query('DELETE FROM quiz_attempt_requests WHERE user_id = ? AND quiz_id = ? AND DATE(quiz_date) = ?', [uid, quizId, date]);
    await conn.query(
      "INSERT INTO quiz_attempt_requests (user_id, quiz_id, quiz_date, status, requested_at) VALUES (?, ?, ?, 'pending', ?)",
      [uid, quizId, date, nowStr()]);
    return 'requested';
  });
}

/* ---------------- the saved timer ---------------- */

export async function storedSession(uid: number, quizId: number, date: string) {
  const [r] = await rows<{ started_at: string; expires_at: string }>(
    'SELECT started_at, expires_at FROM la_daily_quiz_sessions WHERE user_id = ? AND quiz_id = ? AND quiz_date = ?',
    [uid, quizId, date],
  );
  return r ?? null;
}

/** A newer approval after the last run started means the student may start again. */
export async function freshGrant(uid: number, quizId: number, date: string, startedAtUnix: number): Promise<boolean> {
  const [g] = await rows<{ responded_at: string | null }>(
    `SELECT responded_at FROM quiz_attempt_requests
     WHERE user_id = ? AND quiz_id = ? AND quiz_date = ? AND status = 'granted' AND grant_until >= ?
     ORDER BY responded_at DESC LIMIT 1`,
    [uid, quizId, date, nowStr()],
  );
  return !!g?.responded_at && unix(g.responded_at) > startedAtUnix;
}

/** Starts (or resumes) the student's clock. Refreshing or switching device cannot reset it. Returns the deadline (unix seconds). */
export async function startSession(uid: number, quizId: number, date: string, minutes: number): Promise<number> {
  return withTx(async (conn) => {
    const lock = await txRows<{ id: number }>(conn, 'SELECT id FROM users WHERE id = ? FOR UPDATE', [uid]);
    if (!lock.length) throw new Error('Account unavailable.');
    const [row] = await txRows<{ started_at: string; expires_at: string }>(
      conn, 'SELECT started_at, expires_at FROM la_daily_quiz_sessions WHERE user_id = ? AND quiz_id = ? AND quiz_date = ?', [uid, quizId, date]);
    const now = Math.floor(Date.now() / 1000);
    let reset = false;
    if (row && unix(row.expires_at) < now) reset = await freshGrant(uid, quizId, date, unix(row.started_at));
    if (!row || reset) {
      const deadline = now + Math.max(1, minutes) * 60;
      await conn.query(
        `INSERT INTO la_daily_quiz_sessions (user_id, quiz_id, quiz_date, started_at, expires_at) VALUES (?,?,?,?,?)
         ON DUPLICATE KEY UPDATE started_at = VALUES(started_at), expires_at = VALUES(expires_at)`,
        [uid, quizId, date, colomboStamp(new Date(now * 1000)), colomboStamp(new Date(deadline * 1000))],
      );
      return deadline;
    }
    return unix(row.expires_at);
  });
}

/* ---------------- submitting ---------------- */

export type SubmitFail = { ok: false; status: number; title: string; message: string; linkHref: string; linkText: string };
export type SubmitOk = { ok: true; attemptId: number };

const fail = (status: number, title: string, message: string, linkHref = '/dashboard', linkText = 'Back to Dashboard'): SubmitFail =>
  ({ ok: false, status, title, message, linkHref, linkText });

export async function recalculateAttempt(conn: Tx, attemptId: number) {
  const [r] = await txRows<{ earned: string; possible: string; pending: string; review: string; failed: string; correct: string }>(
    conn,
     `SELECT COALESCE(SUM(marks_awarded),0) AS earned, COALESCE(SUM(max_marks),0) AS possible,
            COALESCE(SUM(grading_status <> 'final'),0) AS pending,
            COALESCE(SUM(grading_status = 'review'),0) AS review,
            COALESCE(SUM(grading_status = 'failed'),0) AS failed,
            COALESCE(SUM(is_correct),0) AS correct
     FROM quiz_attempt_answers WHERE attempt_id = ?`, [attemptId]);
  const status = Number(r.pending) === 0 ? 'final' : Number(r.review) > 0 ? 'review' : Number(r.failed) > 0 ? 'failed' : 'pending';
  await conn.query('UPDATE attempts SET earned_marks = ?, possible_marks = ?, grading_status = ?, score = ? WHERE id = ?',
    [r.earned, r.possible, status, Number(r.correct), attemptId]);
}

export async function submitDaily(uid: number, quizId: number, date: string, form: FormData, receivedAtUnix: number): Promise<SubmitOk | SubmitFail> {
  const run = await storedSession(uid, quizId, date);
  const hasTimedSession = !!run && receivedAtUnix <= unix(run.expires_at) + SUBMISSION_GRACE_SECONDS;
  const untimedGrant = await hasUntimedGrant(uid, quizId, date);
  const quiz = hasTimedSession || untimedGrant ? await publishedQuiz(quizId) : null;
  if (!quiz) {
    return fail(409, 'Quiz No Longer Available', 'This quiz is no longer available for your account. Your answers were not submitted.');
  }
  if ((await attemptCount(uid, quizId, date)) >= 1) {
    return fail(409, 'Attempt Limit Reached', 'You have already used all one attempt for this quiz.', `/result?quiz=${quizId}&date=${date}`, 'View My Result');
  }

  const fallback = await questionsForDate(quizId, date);
  const questions = await dailyQuestions(uid, quizId, date, fallback, false);

  const graded: { q: QuestionRow; answer: string; grade: Grade }[] = [];
  try {
    for (const q of questions) {
      const answer = dqReadAnswer(q, form);
      graded.push({ q, answer, grade: dqGrade(q, answer) });
    }
  } catch (e) {
    const msg = e instanceof AnswerError ? e.message : 'The quiz could not be prepared for marking. Please contact your teacher.';
    return fail(422, 'Could not submit', msg, `/quiz?quiz=${quizId}&date=${date}&start=1`, 'Back to the quiz');
  }
  if (graded.length === 0) {
    return fail(409, 'No Questions Found', `This quiz does not contain any questions for date: ${date}`);
  }

  const total = graded.length;
  const score = graded.filter((g) => isFullMarks(g.grade)).length;

  try {
    const attemptId = await withTx(async (conn) => {
      const lock = await txRows<{ id: number }>(conn, 'SELECT id FROM users WHERE id = ? FOR UPDATE', [uid]);
      if (!lock.length) throw new DuplicateError('Account unavailable.');
      const again = await txRows(conn, 'SELECT id FROM attempts WHERE user_id = ? AND quiz_id = ? AND DATE(COALESCE(attempt_date, created_at)) = ? LIMIT 1', [uid, quizId, date]);
      if (again.length) throw new DuplicateError('This quiz has already been submitted. Open your results to view it.');
      const [ins] = await conn.query<import('mysql2').ResultSetHeader>(
        'INSERT INTO attempts (user_id, quiz_id, attempt_date, score, total) VALUES (?, ?, ?, ?, ?)', [uid, quizId, date, score, total]);
      const id = ins.insertId;
      await snapshotPut(conn, `daily_attempt:${id}`, questions);
      for (const g of graded) {
        const full = isFullMarks(g.grade);
        await conn.query(
          `INSERT INTO quiz_attempt_answers (attempt_id, question_id, student_answer, is_correct, marks_awarded, max_marks, grading_status, graded_by, grading_feedback, part_grades)
           VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [id, g.q.id, g.answer !== '' ? g.answer : null, full ? 1 : 0, g.grade.marks, g.grade.max, g.grade.status, g.grade.by, g.grade.feedback, JSON.stringify(g.grade.parts)]);
      }
      await recalculateAttempt(conn, id);
      const [queued] = await txRows<{ n: number }>(conn, "SELECT COUNT(*) AS n FROM quiz_attempt_answers WHERE attempt_id = ? AND grading_status = 'queued'", [id]);
      if (Number(queued.n) > 0) {
        await conn.query("INSERT INTO la_daily_mark_jobs (attempt_id, status, available_at) VALUES (?, 'pending', ?)", [id, nowStr()]);
      }
      return id;
    });

    // The submitted attempt itself consumes the grant; keep the row for its audit history.
    try {
      const note = `Completed after grant on ${nowStr().slice(0, 16)}`;
      await exec(
        `UPDATE quiz_attempt_requests SET admin_note = ?
         WHERE user_id = ? AND quiz_id = ? AND DATE(quiz_date) = DATE(?) AND status = 'granted'`,
        [note, uid, quizId, date]);
    } catch (e) {
      console.error('Grant close after submit failed', e);
    }
    return { ok: true, attemptId };
  } catch (e) {
    if (e instanceof DuplicateError) return fail(409, 'Already submitted', e.message, `/result?quiz=${quizId}&date=${date}`, 'View My Result');
    console.error('Daily submission failed', e);
    return fail(503, 'Could not save', 'Your submission could not be saved. Use your browser Back button to return to your answers and try again.', `/quiz?quiz=${quizId}&date=${date}&start=1`, 'Back to the quiz');
  }
}

class DuplicateError extends Error {}

/* ---------------- results ---------------- */

export type ResultDetail = {
  index: number; id: number; question: string; explanation: string; type: string;
  studentText: string; correctText: string; status: string; badge: string; cls: 'pending' | 'correct' | 'partial' | 'wrong';
  feedback: string; aiDecision: string | null; aiConfidence: number | null;
  parts: { label: string; answer: string; marks: number | null; max: number; status: string; feedback: string; aiDecision: string | null; aiConfidence: number | null }[];
};

export type ResultData = {
  attemptId: number; title: string; date: string; number: number; percent: number; score: number; total: number;
  questionCount: number; pending: boolean; attemptNo: number; heading: string; description: string; details: ResultDetail[];
};

export async function getResult(uid: number, quizId: number, date: string | null): Promise<ResultData | null> {
  const [a] = await rows<{
    id: number; title: string; attempt_date: string | null; created_at: string; score: number; total: number;
    earned_marks: string | null; possible_marks: string | null; grading_status: string | null;
  }>(
    `SELECT a.*, q.title FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
     WHERE a.user_id = ? AND a.quiz_id = ? AND (? IS NULL OR COALESCE(a.attempt_date, DATE(a.created_at)) = ?)
     ORDER BY a.id DESC LIMIT 1`,
    [uid, quizId, date, date],
  );
  if (!a) return null;
  const day = (a.attempt_date ?? a.created_at).slice(0, 10);
  const total = Number(a.possible_marks ?? a.total);
  const score = Number(a.earned_marks ?? a.score);
  const pending = (a.grading_status ?? 'final') !== 'final';
  const percent = total > 0 ? Math.round((score / total) * 100) : 0;

  const answers = await rows<{
    question_id: number; student_answer: string | null; is_correct: number; marks_awarded: string | null; max_marks: string;
    grading_status: string; grading_feedback: string | null; part_grades: string | null; ai_decision: string | null; ai_confidence: string | number | null;
  }>('SELECT * FROM quiz_attempt_answers WHERE attempt_id = ? ORDER BY question_id ASC', [a.id]);

  const snap = await snapshotGet(`daily_attempt:${a.id}`);
  let byId = new Map<number, QuestionRow>((snap ?? []).map((q) => [Number(q.id), q]));
  if (answers.some((r) => !byId.has(Number(r.question_id)))) {
    const live = await rows<QuestionRow>('SELECT * FROM questions WHERE id IN (?)', [answers.map((r) => r.question_id)]);
    byId = new Map([...live.map((q) => [Number(q.id), q] as [number, QuestionRow]), ...byId]);
  }

  const details: ResultDetail[] = answers.map((r, i) => {
    const q = byId.get(Number(r.question_id)) ?? ({ id: r.question_id } as QuestionRow);
    const given = r.student_answer ?? '';
    const full = r.grading_status === 'final';
    const awarded = r.marks_awarded != null ? Number(r.marks_awarded) : null;
    let parts: ResultDetail['parts'] = [];
    try {
      const raw = JSON.parse(r.part_grades ?? '[]');
      if (Array.isArray(raw)) parts = raw.map((p) => ({ label: String(p.label ?? ''), answer: String(p.answer ?? ''), marks: p.marks != null ? Number(p.marks) : null, max: Number(p.max ?? 0), status: String(p.status ?? ''), feedback: String(p.feedback ?? ''), aiDecision: p.ai_decision == null ? null : String(p.ai_decision), aiConfidence: p.ai_confidence == null ? null : Number(p.ai_confidence) }));
    } catch { /* ignore */ }
    let studentText = given || 'Not answered';
    let correctText = '';
    try { studentText = dqAnswerText(q, given); correctText = dqModelText(q); } catch { /* broken structured question: show raw */ }
    const badge = r.ai_decision === 'review' ? 'Needs teacher review'
      : r.ai_decision === 'failed' ? 'Awaiting teacher review'
      : !full ? 'Waiting for marking'
      : awarded != null ? `${dqNumber(awarded)} / ${dqNumber(r.max_marks)} marks`
      : r.is_correct === 1 ? 'Correct' : 'Wrong';
    const cls = !full ? 'pending' : r.is_correct === 1 ? 'correct' : (awarded ?? 0) > 0 ? 'partial' : 'wrong';
    return {
      index: i + 1, id: Number(r.question_id), question: String(q.question ?? ''), explanation: String(q.explanation ?? ''), type: dqType(q),
      studentText, correctText, status: r.grading_status, badge, cls, feedback: r.grading_feedback ?? '', parts,
      aiDecision: r.ai_decision ?? null, aiConfidence: r.ai_confidence == null ? null : Number(r.ai_confidence),
    };
  });

  let heading = 'Keep Going!';
  let description = 'Every attempt is a learning opportunity. Review the answers and try again.';
  if (percent >= 80) { heading = 'Excellent Work!'; description = 'Great job! You have shown a strong understanding of the lesson.'; }
  else if (percent >= 60) { heading = 'Good Job!'; description = 'Well done! Keep practising and you can improve even further.'; }
  else if (percent >= 40) { heading = 'Keep Practising'; description = 'You are making progress. Review the lesson and try again.'; }
  if (pending) {
    heading = 'Your answers are saved';
    description = 'Written answers are being marked or awaiting teacher review. Your final score will appear here after marking is complete. Refresh this page later to see it.';
  }

  const [n] = await rows<{ n: number }>(
    'SELECT COUNT(id) AS n FROM attempts WHERE user_id = ? AND quiz_id = ? AND COALESCE(attempt_date, DATE(created_at)) = ?', [uid, quizId, day]);

  return {
    attemptId: a.id, title: a.title, date: day, number: await quizNumber(day), percent, score, total,
    questionCount: Number(a.total), pending, attemptNo: Number(n?.n ?? 1), heading, description, details,
  };
}

export { dqMarks };

/* ---------------- dashboard summary ---------------- */

export type DashboardSummary = {
  state: 'none' | 'available' | 'inprogress' | 'done'; quizId: number | null; title: string | null; number: number;
  questionCount: number; timeLimit: number; expiresAt: string | null;
  attempts: number; average: number | null; best: number | null;
  recent: { quizId: number; date: string; title: string; percent: number | null }[];
};

export async function dashboardSummary(uid: number): Promise<DashboardSummary> {
  const t = today();
  const open = await findOpenQuiz(uid, 0, t);
  let state: DashboardSummary['state'] = 'none';
  let questionCount = 0;
  if (open) {
    questionCount = (await questionsForDate(open.id, t)).length;
    const done = await attemptCount(uid, open.id, t);
    const run = await storedSession(uid, open.id, t);
    state = done > 0 ? 'done' : run && unix(run.expires_at) > Math.floor(Date.now() / 1000) ? 'inprogress' : 'available';
  }
  const recentRows = await rows<{
    quiz_id: number; d: string; title: string; earned_marks: string | null; possible_marks: string | null; score: number; total: number; grading_status: string | null;
  }>(
    `SELECT a.quiz_id, COALESCE(a.attempt_date, DATE(a.created_at)) AS d, q.title, a.earned_marks, a.possible_marks, a.score, a.total, a.grading_status
     FROM attempts a JOIN quizzes q ON q.id = a.quiz_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 50`, [uid]);
  const pct = (r: (typeof recentRows)[number]) => {
    if ((r.grading_status ?? 'final') !== 'final') return null;
    const tot = Number(r.possible_marks ?? r.total);
    return tot > 0 ? Math.round((Number(r.earned_marks ?? r.score) / tot) * 100) : 0;
  };
  const percents = recentRows.map(pct).filter((x): x is number => x !== null);
  return {
    state, quizId: open?.id ?? null, title: open?.title ?? null, number: await quizNumber(t), questionCount,
    timeLimit: Math.max(1, Number(open?.time_limit ?? 15)), expiresAt: open?.expires_at ?? null,
    attempts: recentRows.length,
    average: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : null,
    best: percents.length ? Math.max(...percents) : null,
    recent: recentRows.slice(0, 5).map((r) => ({ quizId: r.quiz_id, date: r.d, title: r.title, percent: pct(r) })),
  };
}
