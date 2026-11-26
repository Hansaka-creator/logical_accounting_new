import assert from 'node:assert/strict';
import { dqGrade, dqNumeric, dqReadAnswer, dqParts, type QuestionRow } from '../src/lib/daily-core';
import { cleanHtml, formatQuestionHtml, plainText } from '../src/lib/rich';

// numeric parsing (same rules as the old site)
assert.equal(dqNumeric('25,000.50'), 25000.5);
assert.equal(dqNumeric(' 25000 '), 25000);
assert.equal(dqNumeric('\u221225'), -25);
assert.equal(dqNumeric('25,00'), null);
assert.equal(dqNumeric('abc'), null);
assert.equal(dqNumeric('1e5'), null);

const mcq: QuestionRow = { id: 1, option_a: 'Going concern', option_b: 'Prudence', correct_answer: 'a', daily_type: 'mcq', daily_marks: '1.00' };
assert.equal(dqGrade(mcq, 'a').marks, 1);
assert.equal(dqGrade(mcq, 'b').marks, 0);
assert.equal(dqGrade(mcq, '').by, 'unanswered');
// correct answer saved as the option's text instead of a letter
assert.equal(dqGrade({ ...mcq, correct_answer: 'prudence' }, 'b').marks, 1);

const num: QuestionRow = { id: 2, daily_type: 'numeric', daily_marks: '2.00', daily_model_answer: '180000', daily_tolerance: '1.00' };
assert.equal(dqGrade(num, '180,000').marks, 2);
assert.equal(dqGrade(num, '180001').marks, 2);
assert.equal(dqGrade(num, '180002').marks, 0);
assert.equal(dqGrade(num, 'x').marks, 0);

const txt: QuestionRow = { id: 3, daily_type: 'short_text', daily_marks: '2.00', daily_model_answer: 'x', daily_marking_scheme: 'y' };
const g = dqGrade(txt, 'some answer');
assert.equal(g.status, 'queued'); assert.equal(g.marks, null);
assert.equal(dqGrade(txt, '').status, 'final');

const parts = JSON.stringify([
  { label: 'p1', type: 'numeric', model_answer: '20000', marking_scheme: '', marks: 1, tolerance: 0 },
  { label: 'p2', type: 'short_text', model_answer: 'Gross profit margin', marking_scheme: 's', marks: 1, tolerance: 0 },
]);
const st: QuestionRow = { id: 4, daily_type: 'structured', daily_marks: '2.00', daily_parts: parts };
assert.equal(dqParts(st).length, 2);
const g1 = dqGrade(st, JSON.stringify(['20000', 'margin']));
assert.equal(g1.status, 'queued'); assert.equal(g1.marks, null);
assert.equal((g1.parts[0] as { marks: number }).marks, 1);
const g2 = dqGrade(st, JSON.stringify(['5', '']));
assert.equal(g2.status, 'final'); assert.equal(g2.marks, 0);

// reading answers out of a posted form
const f = new FormData();
f.set('q1', ' A '); f.set('q4[0]', '20000'); f.set('q4[1]', ' margin ');
assert.equal(dqReadAnswer(mcq, f), 'a');
assert.equal(dqReadAnswer(st, f), JSON.stringify(['20000', 'margin']));

// rich text is cleaned
assert.ok(!cleanHtml('<p onclick="x()">Hi<script>alert(1)</script></p>').includes('script'));
assert.ok(!cleanHtml('<p onclick="x()">Hi</p>').includes('onclick'));
assert.equal(plainText('<!--LA-RICH-1--><p>A</p><p>B</p>'), 'A\nB');
assert.ok(formatQuestionHtml('Intro:\n- one\n- two').includes('<li>one</li>'));
assert.ok(formatQuestionHtml('<b>x</b>').includes('&lt;b&gt;'));

console.log('DAILY CORE TESTS PASSED');
