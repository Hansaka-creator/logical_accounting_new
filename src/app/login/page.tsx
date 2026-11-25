import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { LoginForm } from '@/components/forms';
import { getUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Log in' };
export const dynamic = 'force-dynamic';

const NOTICES: Record<string, string> = {
  registered: 'Registration completed successfully. Please log in to continue.',
  reset: 'Password updated successfully! Please login with your new password.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  if (await getUser()) redirect('/dashboard');
  const { notice } = await searchParams;
  return (
    <AuthShell>
      <LoginForm notice={notice ? NOTICES[notice] : undefined} />
    </AuthShell>
  );
}
