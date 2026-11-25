import { redirect } from 'next/navigation';
import { getUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function Home() {
  redirect((await getUser()) ? '/dashboard' : '/login');
}
