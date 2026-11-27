'use server';

import { redirect } from 'next/navigation';
import { requestAttempts } from '@/lib/missed';
import { requireUser } from '@/lib/session';

export async function requestAttemptAction(form: FormData) {
  const user = await requireUser();
  const single = String(form.get('single') ?? '');
  const mode = single ? 'single' : String(form.get('mode') ?? 'selected') === 'all' ? 'all' : 'selected';
  const pairs = single ? [single] : form.getAll('pair').map(String);
  if (mode === 'selected' && pairs.length === 0) redirect('/missed?m=none');

  const r = await requestAttempts(user.id, user.name, user.email, mode, pairs);
  if (r.created > 0) redirect(`/missed?filter=requested&m=sent&n=${r.created}&s=${r.skipped}`);
  redirect(`/missed?m=dup&mode=${mode}`);
}
