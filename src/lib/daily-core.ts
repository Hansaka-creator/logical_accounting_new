// The daily-quiz marking rules, copied from the old site (includes/daily_mixed/core.php).
// No database here, so it can be tested on its own.

export type DailyType = 'mcq' | 'numeric' | 'short_text' | 'structured';

export type QuestionRow = {
  id: number;
  question?: string | null;
  question_image?: string | null;
  option_a?: string | null; option_b?: string | null; option_c?: string | null; option_d?: string | null; option_e?: string | null;
  option_a_image?: string | null; option_b_image?: string | null; option_c_image?: string | null; option_d_image?: string | null; option_e_image?: string | null;
  correct_answer?: string | null;
  explanation?: string | null;
  scheduled_date?: string | null;
  daily_type?: string | null;
  daily_marks?: string | number | null;
  daily_model_answer?: string | null;
  daily_marking_scheme?: string | null;
  daily_tolerance?: string | number | null;
  daily_parts?: string | null;
  [k: string]: unknown;
};

export type Part = { label: string; type: 'numeric' | 'short_text'; model_answer: string; marking_scheme: string; marks: number; tolerance: number };

export type Grade = {
  marks: number | null;
  max: number;
  status: 'final' | 'queued';
  by: string;
  feedback: string;
  parts: unknown[];
};

export class AnswerError extends Error {}

const LETTERS = ['a', 'b', 'c', 'd', 'e'] as const;

export function dqType(q: QuestionRow): DailyType {
  const t = q.daily_type ?? '';
  return (['mcq', 'numeric', 'short_text', 'structured'] as const).includes(t as DailyType) ? (t as DailyType) : 'mcq';
}

export const dqMarks = (q: QuestionRow) => (q.daily_marks != null && q.daily_marks !== '' ? Number(q.daily_marks) : 1);

export function dqNumber(v: number | string): string {
  return Number(v).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function dqNumeric(input: string): number | null {
  const s = input.replace(/\u2212/g, '-').replace(/\u00A0/g, ' ').trim();
  if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+)|\d+)(?:\.\d+)?$/.test(s)) return null;
  const v = parseFloat(s.replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
}

export function dqParts(q: QuestionRow): Part[] {
  if (dqType(q) !== 'structured') return [];
  let parts: unknown;
  try { parts = JSON.parse(String(q.daily_parts ?? '')); } catch { parts = null; }
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > 12) throw new Error('Structured question parts need teacher attention.');
  return parts as Part[];
}

/** Reads one question's answer from the posted form, with the same length limits as the old site. */
export function dqReadAnswer(q: QuestionRow, form: FormData): string {
  const id = q.id;
  if (dqType(q) === 'structured') {
    const out: string[] = [];
    dqParts(q).forEach((_, i) => {
      const v = form.get(`q${id}[${i}]`);
      const s = v == null ? '' : String(v);
      if (s.length > 6000) throw new AnswerError('A part answer is too long.');
      out.push(s.trim());
    });
    return JSON.stringify(out);
  }
  const raw = form.get(`q${id}`);
  const value = raw == null ? '' : String(raw);
  if (value.length > 12000) throw new AnswerError('An answer is too long or invalid.');
  const t = value.trim();
  return dqType(q) === 'mcq' ? t.toLowerCase() : t;
}

export function dqLeaf(type: string, answer: string, expected: string, marks: number, tolerance: number) {
  if (answer === '') return { marks: 0 as number | null, status: 'final' as const, by: 'unanswered', feedback: 'Not answered.' };
  if (type === 'numeric') {
    const given = dqNumeric(answer);
    const target = dqNumeric(expected);
    if (target === null) throw new Error('The numeric model answer is invalid. Please ask your teacher to check the question.');
    const ok = given !== null && Math.abs(given - target) <= tolerance + 1e-9;
    return {
      marks: ok ? marks : 0, status: 'final' as const, by: 'numeric',
      feedback: ok ? 'Correct numerical answer.' : 'The value does not match the expected answer within the stated tolerance.',
    };
  }
  return { marks: null, status: 'queued' as const, by: 'pending', feedback: 'Written answer saved. Waiting for marking.' };
}

export function mcqKey(q: QuestionRow): string {
  let key = String(q.correct_answer ?? '').trim().toLowerCase();
  for (const l of LETTERS) {
    const opt = String(q[`option_${l}`] ?? '').trim();
    if (opt !== '' && opt.toLowerCase() === key) { key = l; break; }
  }
  return key;
}

export function dqGrade(q: QuestionRow, answer: string): Grade {
  const type = dqType(q);
  const max = dqMarks(q);
  if (type === 'mcq') {
    const ok = answer !== '' && (LETTERS as readonly string[]).includes(answer) && answer === mcqKey(q);
    return {
      marks: ok ? max : 0, max, status: 'final', by: answer === '' ? 'unanswered' : 'mcq',
      feedback: answer === '' ? 'Not answered.' : ok ? 'Correct option.' : 'Incorrect option.', parts: [],
    };
  }
  if (type !== 'structured') {
    return { ...dqLeaf(type, answer, String(q.daily_model_answer ?? ''), max, Number(q.daily_tolerance ?? 0)), max, parts: [] };
  }
  let values: unknown;
  try { values = JSON.parse(answer); } catch { values = []; }
  const arr = Array.isArray(values) ? values : [];
  const parts: unknown[] = [];
  let sum = 0;
  let queued = false;
  dqParts(q).forEach((p, i) => {
    const value = typeof arr[i] === 'string' ? (arr[i] as string) : '';
    const g = dqLeaf(p.type, value, p.model_answer, Number(p.marks), Number(p.tolerance));
    parts.push({ ...g, label: p.label, answer: value, max: Number(p.marks), type: p.type });
    sum += Number(g.marks ?? 0);
    queued = queued || g.status !== 'final';
  });
  const anyAnswer = arr.some((v) => typeof v === 'string' && v.trim() !== '');
  return {
    marks: queued ? null : Math.round(sum * 100) / 100, max, status: queued ? 'queued' : 'final',
    by: anyAnswer ? 'mixed' : 'unanswered',
    feedback: queued ? 'Some written parts are waiting for marking.' : 'All parts marked.', parts,
  };
}

export const isFullMarks = (g: Grade) => g.status === 'final' && Math.abs(Number(g.marks) - g.max) < 0.000001;

/** What the student sees as "Your answer" / "Correct answer". */
export function dqAnswerText(q: QuestionRow, answer: string): string {
  const type = dqType(q);
  if (type === 'mcq') return answer !== '' ? String(q[`option_${answer.toLowerCase()}`] ?? answer) : 'Not answered';
  if (type !== 'structured') return answer !== '' ? answer : 'Not answered';
  let values: unknown;
  try { values = JSON.parse(answer); } catch { values = []; }
  const arr = Array.isArray(values) ? values : [];
  return dqParts(q).map((p, i) => `${i + 1}. ${p.label}\n${typeof arr[i] === 'string' && arr[i] !== '' ? arr[i] : 'Not answered'}`).join('\n\n');
}

export function dqModelText(q: QuestionRow): string {
  const type = dqType(q);
  if (type === 'mcq') {
    const key = String(q.correct_answer ?? '').trim().toLowerCase();
    return String(q[`option_${key}`] ?? q.correct_answer ?? '');
  }
  if (type !== 'structured') return String(q.daily_model_answer ?? '');
  return dqParts(q).map((p, i) => `${i + 1}. ${p.label}\n${p.model_answer}`).join('\n\n');
}
