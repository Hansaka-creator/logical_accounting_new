// Missed quizzes, attempt requests, granted retakes and history (ported from missed_quizzes.php, request_attempt.php, granted_quizzes.php, history.php).
import { rows, exec, withTx, txRows } from './db';
import { sendMail } from './mail';
import { nowStr, today, type QuizRow } from './daily';

export type RequestStatus = 'none' | 'pending' | 'rejected' | 'expired';
export type MissedRow = { quizId: number; title: string; date: string; number: number; status: RequestStatus; requestedAt: string | null };
export type GrantRow = { requestId: number; quizId: number; title: string; date: string; number: number; grantUntil: string; respondedAt: string | null };

type ReqRow = { id: number; quiz_id: number; quiz_date: string; status: string; grant_until: string | null; requested_at: string | null; admin_note: string | null };

const dayOf = (v: string) => v.slice(0, 10);

async function publishedDates(): Promise<string[]> {
  const r = await rows<{ d: string }>(
    `SELECT DISTINCT DATE(COALESCE(qu.scheduled_date, q.publish_date)) AS d
     FROM questions qu JOIN quizzes q ON q.id = qu.quiz_id
     WHERE q.status = 'published' AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) IS NOT NULL ORDER BY d`);
  return r.map((x) => dayOf(x.d));
}
const numberFor = (dates: string[], date: string) => Math.max(1, dates.filter((d) => d <= date).length);

/** Past quizzes this student never attempted, minus the ones with an active grant. */
export async function missedList(uid: number) {
  const t = today();
  const now = nowStr();
  const [groups, attempts, requests, dates] = await Promise.all([
    rows<{ quiz_id: number; title: string; quiz_date: string }>(
      `SELECT q.id AS quiz_id, q.title, DATE(COALESCE(qu.scheduled_date, q.publish_date)) AS quiz_date
       FROM questions qu JOIN quizzes q ON q.id = qu.quiz_id
       WHERE q.status = 'published' AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) < ?
       GROUP BY q.id, q.title, DATE(COALESCE(qu.scheduled_date, q.publish_date))
       ORDER BY quiz_date DESC, q.id DESC`, [t]),
    rows<{ quiz_id: number; d: string }>('SELECT quiz_id, DATE(COALESCE(attempt_date, created_at)) AS d FROM attempts WHERE user_id = ?', [uid]),
    rows<ReqRow>('SELECT id, quiz_id, quiz_date, status, grant_until, requested_at, admin_note FROM quiz_attempt_requests WHERE user_id = ? ORDER BY id DESC', [uid]),
    publishedDates(),
  ]);
  const done = new Set(attempts.map((a) => `${a.quiz_id}|${dayOf(a.d)}`));
  const latest = new Map<string, ReqRow>();
  for (const r of requests) { const k = `${r.quiz_id}|${dayOf(r.quiz_date)}`; if (!latest.has(k)) latest.set(k, r); }

  const all: MissedRow[] = [];
  let activeGrants = 0;
  for (const g of groups) {
    const date = dayOf(g.quiz_date);
    const key = `${g.quiz_id}|${date}`;
    if (done.has(key)) continue;
    const r = latest.get(key);
    const grantActive = r?.status === 'granted' && !!r.grant_until && r.grant_until >= now;
    if (grantActive) { activeGrants++; continue; }
    let status: RequestStatus = 'none';
    if (r?.status === 'pending') status = 'pending';
    else if (r?.status === 'rejected') status = 'rejected';
    else if (r?.status === 'granted') status = 'expired';
    all.push({ quizId: g.quiz_id, title: g.title, date, number: numberFor(dates, date), status, requestedAt: r?.requested_at ?? null });
  }
  return { all, requested: all.filter((m) => m.status === 'pending'), activeGrants, requestable: all.filter((m) => m.status !== 'pending').length };
}

/** Quizzes the teacher opened for this student that are not finished yet. */
export async function grantedList(uid: number): Promise<GrantRow[]> {
  const [list, dates] = await Promise.all([
    rows<{ request_id: number; quiz_id: number; quiz_date: string; grant_until: string; responded_at: string | null; title: string }>(
      `SELECT r.id AS request_id, r.quiz_id, r.quiz_date, r.grant_until, r.responded_at, q.title
       FROM quiz_attempt_requests r JOIN quizzes q ON q.id = r.quiz_id
       WHERE r.user_id = ? AND r.status = 'granted' AND r.grant_until IS NOT NULL AND r.grant_until >= ?
         AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = r.user_id AND a.quiz_id = r.quiz_id
                         AND DATE(COALESCE(a.attempt_date, a.created_at)) = DATE(r.quiz_date))
         AND (r.admin_note IS NULL OR r.admin_note NOT LIKE 'Completed after grant%')
       ORDER BY r.quiz_date DESC, r.quiz_id DESC`, [uid, nowStr()]),
    publishedDates(),
  ]);
  return list.map((g) => ({ requestId: g.request_id, quizId: g.quiz_id, title: g.title, date: dayOf(g.quiz_date), number: numberFor(dates, dayOf(g.quiz_date)), grantUntil: g.grant_until, respondedAt: g.responded_at }));
}

/** The quiz row for a granted missed quiz (used when the student opens it). */
export async function grantedQuizFor(uid: number, quizId: number, date: string): Promise<QuizRow | null> {
  const [q] = await rows<QuizRow>(
    `SELECT q.* FROM quizzes q
     JOIN quiz_attempt_requests r ON r.quiz_id = q.id AND r.user_id = ? AND r.quiz_date = ? AND r.status = 'granted' AND r.grant_until >= ?
     WHERE q.id = ? AND q.status = 'published' LIMIT 1`, [uid, date, nowStr(), quizId]);
  return q ?? null;
}

/* ---------------- requests ---------------- */

export async function isMissedForUser(uid: number, quizId: number, date: string): Promise<boolean> {
  if (quizId <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today()) return false;
  const [q] = await rows(
    `SELECT q.id FROM quizzes q JOIN questions qu ON qu.quiz_id = q.id
     WHERE q.id = ? AND q.status = 'published' AND DATE(COALESCE(qu.scheduled_date, q.publish_date)) = ? LIMIT 1`, [quizId, date]);
  if (!q) return false;
  const [done] = await rows('SELECT id FROM attempts WHERE user_id = ? AND quiz_id = ? AND DATE(COALESCE(attempt_date, created_at)) = DATE(?) LIMIT 1', [uid, quizId, date]);
  return !done;
}

/** Creates a pending request unless one is already pending or a grant is still active. */
export async function createPendingRequest(uid: number, quizId: number, date: string): Promise<boolean> {
  return withTx(async (conn) => {
    const [existing] = await txRows<{ status: string; grant_until: string | null }>(
      conn, 'SELECT id, status, grant_until FROM quiz_attempt_requests WHERE user_id = ? AND quiz_id = ? AND quiz_date = ? ORDER BY id DESC LIMIT 1', [uid, quizId, date]);
    if (existing) {
      if (existing.status === 'pending') return false;
      if (existing.status === 'granted' && existing.grant_until && existing.grant_until >= nowStr()) return false;
    }
    await conn.query('DELETE FROM quiz_attempt_requests WHERE user_id = ? AND quiz_id = ? AND quiz_date = ?', [uid, quizId, date]);
    await conn.query("INSERT INTO quiz_attempt_requests (user_id, quiz_id, quiz_date, status, requested_at) VALUES (?, ?, ?, 'pending', ?)", [uid, quizId, date, nowStr()]);
    return true;
  });
}

export async function requestAttempts(uid: number, studentName: string, studentEmail: string, mode: 'selected' | 'all' | 'single', pairs: string[]) {
  let targets: { quizId: number; date: string }[] = [];
  if (mode === 'all') {
    targets = (await missedList(uid)).all.filter((m) => m.status !== 'pending').map((m) => ({ quizId: m.quizId, date: m.date }));
  } else {
    for (const p of pairs) {
      const [id, date] = String(p).split('|');
      if (id && date) targets.push({ quizId: Number(id), date: date.trim() });
    }
  }
  const seen = new Set<string>();
  let created = 0; let skipped = 0;
  const mailItems: { title: string; date: string; number: number }[] = [];
  const dates = await publishedDates();
  for (const t of targets) {
    const key = `${t.quizId}|${t.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!(await isMissedForUser(uid, t.quizId, t.date))) { skipped++; continue; }
    if (await createPendingRequest(uid, t.quizId, t.date)) {
      created++;
      const [q] = await rows<{ title: string }>('SELECT title FROM quizzes WHERE id = ? LIMIT 1', [t.quizId]);
      mailItems.push({ title: q?.title ?? 'Daily Quiz', date: t.date, number: numberFor(dates, t.date) });
    } else skipped++;
  }
  if (created > 0) {
    try { await notifyAdmin(studentName, studentEmail, mailItems); } catch (e) { console.error('notifyAdminAttemptRequests', e); }
  }
  return { created, skipped };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

async function notifyAdmin(student: string, email: string, items: { title: string; date: string; number: number }[]) {
  const to = (process.env.ADMIN_EMAIL ?? '').trim();
  if (!to || !items.length) return;
  const site = (process.env.SITE_URL ?? '').replace(/\/$/, '');
  const n = items.length;
  const subject = n > 1 ? `Bulk missed-quiz request (${n} quizzes) - ${student}` : `Missed quiz attempt request - ${student}`;
  const lines = items.map((i) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #e8eef0">Quiz ${String(i.number).padStart(2, '0')}</td><td style="padding:8px 10px;border-bottom:1px solid #e8eef0">${esc(i.title)}</td><td style="padding:8px 10px;border-bottom:1px solid #e8eef0">${esc(i.date)}</td></tr>`).join('');
  await sendMail({
    to, name: 'Logical Accounting Admin', subject, event: 'attempt_request',
    html: `<h2 style="margin:0 0 12px">Missed quiz request</h2><p><strong>${esc(student)}</strong> (${esc(email)}) asked for ${n > 1 ? `${n} missed quizzes` : 'a missed quiz'}:</p><table style="border-collapse:collapse;width:100%">${lines}</table>${site ? `<p><a href="${site}/admin/quiz_grants">Review requests</a></p>` : ''}`,
  });
}

/* ---------------- history ---------------- */

export type HistoryRow = { attemptId: number; quizId: number; date: string; title: string; number: number; score: number; total: number; percent: number | null; pending: boolean };

export async function historyList(uid: number): Promise<HistoryRow[]> {
  const [list, allDates] = await Promise.all([
    rows<{ id: number; quiz_id: number; score: string; total: string; grading_status: string | null; quiz_date: string; title: string }>(
      `SELECT a.id, a.quiz_id, COALESCE(a.earned_marks, a.score) AS score, COALESCE(a.possible_marks, a.total) AS total, a.grading_status,
              DATE(COALESCE(a.attempt_date, a.created_at)) AS quiz_date, q.title
       FROM attempts a JOIN quizzes q ON q.id = a.quiz_id WHERE a.user_id = ? ORDER BY a.created_at DESC, a.id DESC`, [uid]),
    rows<{ d: string }>(
      `SELECT DISTINCT DATE(COALESCE(qd.scheduled_date, q2.publish_date)) AS d FROM questions qd INNER JOIN quizzes q2 ON q2.id = qd.quiz_id
       WHERE DATE(COALESCE(qd.scheduled_date, q2.publish_date)) IS NOT NULL ORDER BY d`),
  ]);
  const dates = allDates.map((x) => dayOf(x.d));
  return list.map((r) => {
    const pending = (r.grading_status ?? 'final') !== 'final';
    const total = Number(r.total);
    return {
      attemptId: r.id, quizId: r.quiz_id, date: dayOf(r.quiz_date), title: r.title, number: Math.max(1, dates.filter((d) => d <= dayOf(r.quiz_date)).length),
      score: Number(r.score), total, pending, percent: pending ? null : total > 0 ? Math.round((Number(r.score) / total) * 100) : 0,
    };
  });
}
