// Tests the written-answer marking queue with a pretend Gemini.  Run: npm run test:marking
import assert from 'node:assert/strict';
import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { rows, exec } from '../src/lib/db';
import { startSession, submitDaily, today } from '../src/lib/daily';
import { processBatch, providerParse, validateReviews, type Grader, type Item } from '../src/lib/marking';

async function main() {
  const raw = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, multipleStatements: true });
  await raw.query("DELETE FROM la_daily_mark_jobs; DELETE FROM quiz_attempt_answers WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mk%@test.lk')); DELETE FROM attempts WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mk%@test.lk'); DELETE FROM la_daily_quiz_sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mk%@test.lk'); DELETE FROM la_question_snapshots WHERE snapshot_key LIKE 'daily_run:%'; DELETE FROM users WHERE email LIKE 'mk%@test.lk'");
  await raw.query(fs.readFileSync(new URL('./seed-sample-quiz.sql', import.meta.url), 'utf8'));
  const [[quiz]] = (await raw.query("SELECT id FROM quizzes WHERE title='Sample Mixed Quiz (test)' ORDER BY id DESC LIMIT 1")) as unknown as [[{ id: number }]];
  const date = today();

  async function attempt(n: number) {
    await raw.query("INSERT INTO users(name,email,phone,school,password,role) VALUES(?,?,?,?,'x','student')", [`MK ${n}`, `mk${n}@test.lk`, `0770000${n}00`, 'S']);
    const [[u]] = (await raw.query('SELECT id FROM users WHERE email=?', [`mk${n}@test.lk`])) as unknown as [[{ id: number }]];
    const qs = await rows<{ id: number; daily_type: string }>('SELECT id, daily_type FROM questions WHERE quiz_id=? ORDER BY id', [quiz.id]);
    await startSession(u.id, quiz.id, date, 15);
    const f = new FormData();
    f.set(`q${qs[0].id}`, 'a'); f.set(`q${qs[1].id}`, '180000'); f.set(`q${qs[2].id}`, 'cost less residual value');
    f.set(`q${qs[3].id}[0]`, '20000'); f.set(`q${qs[3].id}[1]`, 'gross profit margin');
    const r = await submitDaily(u.id, quiz.id, date, f, Math.floor(Date.now() / 1000));
    assert.ok(r.ok, 'submit ok');
    return (r as { attemptId: number }).attemptId;
  }
  const state = async (id: number) => {
    const [a] = await rows<{ earned_marks: string; possible_marks: string; grading_status: string }>('SELECT * FROM attempts WHERE id=?', [id]);
    const ans = await rows<{ grading_status: string; marks_awarded: string | null; is_correct: number; graded_by: string; part_grades: string }>('SELECT * FROM quiz_attempt_answers WHERE attempt_id=? ORDER BY question_id', [id]);
    const [job] = await rows<{ status: string; last_error: string | null }>('SELECT * FROM la_daily_mark_jobs WHERE attempt_id=?', [id]);
    return { a, ans, job };
  };

  // 1) pretend Gemini is confident -> final marks
  const ok: Grader = async (items: Item[]) => ({ status: 'success', reviews: Object.fromEntries(items.map((i) => [i.q.id, { id: i.q.id, score: i.q.marks, confidence: 96, decision: 'auto', feedback: 'Good answer.' }])) });
  const a1 = await attempt(1);
  assert.deepEqual(await processBatch(5, 20, ok), { done: 1, idle: 1 });
  let s = await state(a1);
  assert.equal(s.a.grading_status, 'final'); assert.equal(Number(s.a.earned_marks), 7); assert.equal(s.job.status, 'done');
  assert.deepEqual(s.ans.map((x) => x.grading_status), ['final', 'final', 'final', 'final']);
  assert.equal(s.ans[2].graded_by, 'ai'); assert.equal(s.ans[2].is_correct, 1);
  const parts = JSON.parse(s.ans[3].part_grades); assert.equal(parts[1].marks, 1); assert.equal(parts[1].by, 'ai');
  console.log('  PASS confident AI marks become final (7 / 7)');

  // 2) low confidence -> teacher review, no final mark
  const low: Grader = async (items) => ({ status: 'success', reviews: Object.fromEntries(items.map((i) => [i.q.id, { id: i.q.id, score: i.q.marks, confidence: 70, decision: 'review', feedback: 'Unsure.' }])) });
  const a2 = await attempt(2); await processBatch(5, 20, low); s = await state(a2);
  assert.equal(s.a.grading_status, 'pending'); assert.equal(Number(s.a.earned_marks), 3); assert.equal(s.job.status, 'review');
  assert.deepEqual(s.ans.map((x) => x.grading_status), ['final', 'final', 'review', 'review']); assert.equal(s.ans[2].marks_awarded, null);
  console.log('  PASS low confidence goes to teacher review (still 3 / 7)');

  // 3) Gemini down -> answers kept for manual marking
  const down: Grader = async () => ({ status: 'provider_failed', reviews: {} });
  const a3 = await attempt(3); await processBatch(5, 20, down); s = await state(a3);
  assert.equal(s.job.status, 'review'); assert.match(s.job.last_error ?? '', /API unavailable/); assert.equal(s.ans[2].grading_status, 'review');
  console.log('  PASS provider failure keeps answers for manual marking');

  // 4) bad / cheating replies are ignored: score above max, then wrong ids
  const cheat: Grader = async (items) => ({ status: 'success', reviews: Object.fromEntries(items.map((i) => [i.q.id, { id: i.q.id, score: i.q.marks + 5, confidence: 99, decision: 'auto', feedback: 'x' }])) });
  const a4 = await attempt(4); await processBatch(5, 20, cheat); s = await state(a4);
  assert.equal(s.ans[2].grading_status, 'review'); assert.equal(s.ans[2].marks_awarded, null); assert.equal(Number(s.a.earned_marks), 3);
  console.log('  PASS impossible AI marks (above the maximum) are rejected');

  // 5) a job already being worked on is not taken twice
  const a5 = await attempt(5);
  await exec("UPDATE la_daily_mark_jobs SET status='processing', lease_token='other', lease_until=? WHERE attempt_id=?", ['2999-01-01 00:00:00', a5]);
  const idle = await processBatch(3, 10, ok); assert.ok(!idle.done, 'leased job is skipped');
  await exec("UPDATE la_daily_mark_jobs SET lease_until='2000-01-01 00:00:00' WHERE attempt_id=?", [a5]);
  assert.equal((await processBatch(3, 10, ok)).done, 1);
  console.log('  PASS a job being marked is not taken twice; a stuck one is retried');

  // 6) reading the real Gemini response format
  const items: Item[] = [{ q: { id: 1, question_text: 'q', group_text: '', model_answer: 'm', marking_scheme: 's', marks: 2 }, given: 'a' }];
  const reply = JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'thinking' }, { text: JSON.stringify({ reviews: [{ id: 1, score: 1.5, confidence: 92, decision: 'auto', feedback: 'fine' }] }) }] } }] });
  const parsed = providerParse(reply, items); assert.equal(parsed[1].score, 1.5);
  assert.throws(() => providerParse(JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS' }] }), items));
  assert.throws(() => providerParse(reply.replace('"id\\":1', '"id\\":9'), items));
  const v = validateReviews(parsed, { 1: { answer_id: 1, part: null, max: 2 } }); assert.equal(v[1].final, true);
  const lowc = validateReviews({ 1: { ...parsed[1], confidence: 89 } }, { 1: { answer_id: 1, part: null, max: 2 } }); assert.equal(lowc[1].final, false);
  console.log('  PASS Gemini reply is read strictly; confidence below 90 is never auto-final');

  await raw.query("DELETE FROM la_daily_mark_jobs; DELETE FROM quiz_attempt_answers WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mk%@test.lk')); DELETE FROM attempts WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mk%@test.lk'); DELETE FROM la_daily_quiz_sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'mk%@test.lk'); DELETE FROM la_question_snapshots WHERE snapshot_key LIKE 'daily_run:%' OR snapshot_key LIKE 'daily_attempt:%'; DELETE FROM users WHERE email LIKE 'mk%@test.lk'; DELETE FROM questions WHERE quiz_id IN (SELECT id FROM quizzes WHERE title='Sample Mixed Quiz (test)'); DELETE FROM quizzes WHERE title='Sample Mixed Quiz (test)'");
  console.log('MARKING TESTS PASSED');
  process.exit(0);
}
main().catch((e) => { console.error('TEST FAILED:', e); process.exit(1); });
