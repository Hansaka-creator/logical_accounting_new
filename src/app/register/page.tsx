import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { RegisterForm } from '@/components/forms';
import { getUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Create Account' };
export const dynamic = 'force-dynamic';

export default async function RegisterPage() {
  if (await getUser()) redirect('/dashboard');
  return <AuthShell><RegisterForm /></AuthShell>;
}
