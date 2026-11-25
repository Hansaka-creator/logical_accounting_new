import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { ResetForm } from '@/components/forms';
import { getFlow } from '@/lib/session';

export const metadata: Metadata = { title: 'New password' };
export const dynamic = 'force-dynamic';

export default async function ResetPage() {
  const flow = await getFlow();
  if (!flow?.verifiedUserId) redirect('/forgot-password');
  return <AuthShell><ResetForm /></AuthShell>;
}
