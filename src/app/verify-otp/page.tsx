import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AuthShell from '@/components/AuthShell';
import { OtpForm } from '@/components/forms';
import { getFlow } from '@/lib/session';

export const metadata: Metadata = { title: 'Verify code' };
export const dynamic = 'force-dynamic';

function mask(email: string) {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(name.length - 2, 1))}@${domain}`;
}

export default async function VerifyPage() {
  const flow = await getFlow();
  if (!flow?.email) redirect('/forgot-password');
  return <AuthShell><OtpForm email={mask(flow.email)} /></AuthShell>;
}
