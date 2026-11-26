'use server';

import { redirect } from 'next/navigation';
import { requestMissedAttempt } from '@/lib/daily';
import { requireUser } from '@/lib/session';

export async function requestMissedQuizAction(form: FormData) {
  const user = await requireUser();
  const quizId = Number(form.get('quiz_id')) || 0;
  const date = String(form.get('quiz_date') ?? '');
  const result = await requestMissedAttempt(user.id, quizId, date);
  const message = result === 'requested' ? 'Your request was sent to your teacher.'
    : result === 'pending' ? 'You already have a request waiting for review.'
    : result === 'granted' ? 'This quiz is already approved. You can start it below.'
    : result === 'attempted' ? 'This quiz has already been submitted.'
    : 'That missed quiz could not be requested.';
  redirect(`/missed-quizzes?notice=${encodeURIComponent(message)}`);
}
